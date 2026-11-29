// Dashboards, learning analytics and administration.
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { hashPassword } from '../lib/security.ts';
import { one, type Db } from '../db/types.ts';
import { requireDuty, type Role, type User } from './access.ts';
import { callAnalytics } from './analyticsClient.ts';
import { audit } from './events.ts';

export async function courseAnalytics(db: Db, user: User, courseId: number, requestId: string) {
  await requireDuty(db, user, courseId, 'grade'); // learner names: owners and assessors only
  // One set-based query (no N+1). The analytics service receives ids, not names or emails.
  const rows = await db.query(`
    WITH required AS (SELECT l.id FROM lessons l JOIN topics t ON t.id=l.topic_id WHERE t.course_id=$1 AND l.is_required)
    SELECT e.user_id, u.name, e.status,
      (SELECT count(*) FROM required)::int AS total_lessons,
      (SELECT count(*) FROM lesson_progress p WHERE p.enrollment_id=e.id AND p.completed_at IS NOT NULL AND p.lesson_id IN (SELECT id FROM required))::int AS completed_lessons,
      (SELECT round(avg(best))::int FROM (SELECT max(x.percent) AS best FROM attempts x JOIN assessments a ON a.id=x.assessment_id
         WHERE a.course_id=$1 AND x.user_id=e.user_id AND x.percent IS NOT NULL GROUP BY a.id) s) AS average_score,
      floor(extract(epoch FROM now() - COALESCE((SELECT max(created_at) FROM learning_events v WHERE v.course_id=$1 AND v.user_id=e.user_id), e.enrolled_at)) / 86400)::int AS days_inactive
    FROM enrollments e JOIN users u ON u.id=e.user_id WHERE e.course_id=$1 ORDER BY u.name, u.id`, [courseId]);
  const payload = {
    learners: rows.map((r) => ({
      learner_id: r.user_id, completed: r.status === 'completed', completed_lessons: r.completed_lessons,
      total_lessons: r.total_lessons, average_score: r.average_score, days_inactive: r.days_inactive,
    })),
  };
  const report = await callAnalytics<any>('/v1/analytics/cohort', payload, requestId);
  const names = new Map(rows.map((r) => [r.user_id, r.name]));
  if (!report) {
    return { available: false, summary: { learners: rows.length, completed: rows.filter((r) => r.status === 'completed').length }, learners: [] };
  }
  return { available: true, summary: report.summary, rules: report.rules, learners: report.learners.map((l: any) => ({ ...l, name: names.get(l.learner_id) })) };
}

export async function dashboard(db: Db, user: User) {
  if (user.role === 'learner') {
    const stats = (await one(db, `SELECT
      (SELECT count(*) FROM enrollments WHERE user_id=$1)::int AS enrolled,
      (SELECT count(*) FROM enrollments WHERE user_id=$1 AND status='completed')::int AS completed,
      (SELECT count(*) FROM certificates c JOIN enrollments e ON e.id=c.enrollment_id WHERE e.user_id=$1 AND c.revoked_at IS NULL)::int AS certificates,
      (SELECT round(avg(percent))::int FROM attempts WHERE user_id=$1 AND percent IS NOT NULL) AS average_score`, [user.id]))!;
    const deadlines = await db.query(`
      SELECT a.title, a.due_at, '/assignments/' || a.id AS link FROM assignments a JOIN enrollments e ON e.course_id=a.course_id WHERE e.user_id=$1 AND a.due_at > now()
      UNION ALL SELECT a.title, a.due_at, '/assessments/' || a.id FROM assessments a JOIN enrollments e ON e.course_id=a.course_id WHERE e.user_id=$1 AND a.due_at > now()
      ORDER BY due_at LIMIT 5`, [user.id]);
    return { stats, deadlines };
  }
  const scope = `($2 = 'admin' OR (c.instructor_id = $1 AND $2 = 'instructor') OR EXISTS (SELECT 1 FROM course_collaborators cc WHERE cc.course_id=c.id AND cc.user_id=$1))`;
  const stats = (await one(db, `WITH mine AS (SELECT c.* FROM courses c WHERE ${scope})
    SELECT (SELECT count(*) FROM mine)::int AS courses,
      (SELECT count(*) FROM enrollments WHERE course_id IN (SELECT id FROM mine))::int AS enrollments,
      (SELECT count(*) FROM enrollments WHERE status='completed' AND course_id IN (SELECT id FROM mine))::int AS completions,
      (SELECT count(*) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.status='submitted' AND a.course_id IN (SELECT id FROM mine))::int AS pending_grading`,
    [user.id, user.role]))!;
  const courses = await db.query(`SELECT c.id, c.title, c.status, count(e.id)::int AS learners, count(e.id) FILTER (WHERE e.status='completed')::int AS completed
    FROM courses c LEFT JOIN enrollments e ON e.course_id=c.id WHERE ${scope} GROUP BY c.id ORDER BY learners DESC, c.title LIMIT 8`, [user.id, user.role]);
  if (user.role !== 'admin') return { stats, courses };
  const roles = await db.query('SELECT role, count(*)::int AS count FROM users GROUP BY role ORDER BY role');
  return { stats, courses, roles };
}

export const listUsers = async (db: Db, search: string, page: number) => {
  const rows = await db.query(`SELECT id, name, email, role, is_active, created_at, count(*) OVER ()::int AS total FROM users
    WHERE name ILIKE $1 OR email ILIKE $1 ORDER BY id LIMIT 20 OFFSET $2`, [`%${search.replace(/[\\%_]/g, '\\$&')}%`, (page - 1) * 20]);
  return { items: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0, page, pageSize: 20 };
};

export async function createUser(db: Db, admin: User, input: { name: string; email: string; password: string; role: Role }) {
  return db.tx(async (q) => {
    const row = await one(q, `INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,$4) ON CONFLICT (lower(email)) DO NOTHING RETURNING id, name, email, role`,
      [input.name, input.email.toLowerCase(), hashPassword(input.password), input.role]);
    if (!row) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
    await audit(q, admin.id, 'user.created', 'user', row.id, { role: input.role });
    return row;
  });
}

export async function updateUser(db: Db, admin: User, userId: number, input: { role: Role; isActive: boolean }) {
  if (userId === admin.id) throw badRequest('You cannot change your own role or status');
  return db.tx(async (q) => {
    const row = await one(q, 'UPDATE users SET role=$2, is_active=$3 WHERE id=$1 RETURNING id, name, email, role, is_active', [userId, input.role, input.isActive]);
    if (!row) throw notFound('User');
    await q.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
    await audit(q, admin.id, 'user.updated', 'user', userId, input);
    return row;
  });
}

export async function operations(db: Db) {
  const [auditRows, jobs, emails] = await Promise.all([
    db.query('SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.created_at, u.name AS actor FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 50'),
    db.query("SELECT status, count(*)::int AS count FROM outbox_jobs GROUP BY status"),
    db.query('SELECT to_email, subject, sent_at FROM sandbox_emails ORDER BY id DESC LIMIT 10'),
  ]);
  const failed = await db.query("SELECT id, type, attempts, last_error FROM outbox_jobs WHERE status='failed' ORDER BY id LIMIT 50");
  return { audit: auditRows, jobs, failed, emails };
}

export async function retryJob(db: Db, admin: User, id: number) {
  return db.tx(async (q) => {
    const row = await one(q, "UPDATE outbox_jobs SET status='pending', attempts=0, run_after=now() WHERE id=$1 AND status='failed' RETURNING id", [id]);
    if (!row) throw notFound('Failed job');
    await audit(q, admin.id, 'job.retried', 'outbox_job', id);
    return row;
  });
}
