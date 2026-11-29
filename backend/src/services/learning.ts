// Catalog, enrolment, lesson player and progress.
import { conflict, forbidden, notFound, AppError } from '../lib/errors.ts';
import { progressPercent, unlockedLessonIds, type LessonState } from '../domain/rules.ts';
import { one, type Db, type Queryable, type Row } from '../db/types.ts';
import { getCourse, requireEnrollment, staffDuties, type User } from './access.ts';
import { learningEvent, notify } from './events.ts';
import { eligibility, syncCompletion } from './certificates.ts';
import { playbackUrl, fileUrl } from './integrations.ts';

export async function catalog(db: Db, user: User, f: { search?: string; category?: string; level?: string; page: number; pageSize: number }) {
  const params: unknown[] = [user.id];
  const where = ["c.status = 'published'"];
  const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (f.search) add('(c.title ILIKE ? OR c.description ILIKE ?)', `%${f.search.replace(/[\\%_]/g, '\\$&')}%`);
  if (f.category) add('c.category = ?', f.category);
  if (f.level) add('c.level = ?', f.level);
  const filter = where.join(' AND ');
  const rows = await db.query(`
    SELECT c.id, c.title, c.description, c.category, c.level, c.price_cents, u.name AS instructor,
      (SELECT count(*) FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE t.course_id = c.id)::int AS lesson_count,
      (SELECT count(*) FROM enrollments e WHERE e.course_id = c.id)::int AS learner_count,
      EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = $1) AS enrolled,
      count(*) OVER ()::int AS total
    FROM courses c JOIN users u ON u.id = c.instructor_id
    WHERE ${filter} ORDER BY c.title, c.id LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, params);
  const categories = await db.query("SELECT DISTINCT category FROM courses WHERE status = 'published' ORDER BY category");
  return {
    items: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0, page: f.page, pageSize: f.pageSize,
    categories: categories.map((c) => c.category),
  };
}

export async function orderedLessons(q: Queryable, courseId: number, enrollmentId: number | null) {
  const rows = await q.query(`
    SELECT l.id, l.topic_id, l.title, l.type, l.duration_min, l.is_required, t.title AS topic_title,
      p.completed_at, COALESCE(p.position_seconds, 0) AS position_seconds
    FROM lessons l JOIN topics t ON t.id = l.topic_id
    LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.enrollment_id = $2
    WHERE t.course_id = $1 ORDER BY t.position, l.position`, [courseId, enrollmentId]);
  return rows.map((r): Row & LessonState => ({ ...r, id: r.id as number, isRequired: r.is_required as boolean, completed: r.completed_at !== null }));
}

export async function courseDetail(db: Db, user: User, courseId: number) {
  const course = await getCourse(db, courseId);
  const staff = (await staffDuties(db, user, course)).has('view');
  const enrollment = await one(db, 'SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2', [user.id, courseId]);
  if (course.status !== 'published' && !staff && !enrollment) throw notFound('Course');
  const lessons = await orderedLessons(db, courseId, enrollment?.id ?? null);
  const open = enrollment ? unlockedLessonIds(lessons, course.sequential) : new Set<number>();
  const topics = await db.query('SELECT id, title, position FROM topics WHERE course_id = $1 ORDER BY position', [courseId]);
  const instructor = await one(db, 'SELECT name FROM users WHERE id = $1', [course.instructor_id]);
  const prerequisites = await db.query(`
    SELECT c.id, c.title, EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = $2 AND e.status = 'completed') AS met
    FROM course_prerequisites p JOIN courses c ON c.id = p.prerequisite_id WHERE p.course_id = $1`, [courseId, user.id]);
  const assessments = await db.query(`
    SELECT a.id, a.title, a.max_attempts, a.pass_percent, a.time_limit_min, a.due_at, a.is_required,
      (SELECT count(*) FROM attempts x WHERE x.assessment_id = a.id AND x.user_id = $2)::int AS attempts_used,
      (SELECT max(percent) FROM attempts x WHERE x.assessment_id = a.id AND x.user_id = $2) AS best_percent
    FROM assessments a WHERE a.course_id = $1 AND a.current_version_id IS NOT NULL ORDER BY a.id`, [courseId, user.id]);
  const assignments = await db.query(`
    SELECT a.id, a.title, a.due_at, a.is_required,
      (SELECT s.status FROM submissions s WHERE s.assignment_id = a.id AND s.user_id = $2 ORDER BY revision DESC LIMIT 1) AS my_status
    FROM assignments a WHERE a.course_id = $1 ORDER BY a.id`, [courseId, user.id]);
  return {
    ...course, instructor: instructor!.name, staff, prerequisites, assessments, assignments,
    enrollment: enrollment ? {
      status: enrollment.status, progress: progressPercent(lessons),
      requirements: await eligibility(db, user.id, courseId, enrollment.id),
    } : null,
    topics: topics.map((t) => ({
      ...t,
      lessons: lessons.filter((l) => l.topic_id === t.id).map((l) => ({
        id: l.id, title: l.title, type: l.type, duration_min: l.duration_min, is_required: l.isRequired,
        completed: l.completed, locked: !open.has(l.id),
      })),
    })),
  };
}

/** Idempotent: repeating the request returns the existing enrolment. */
export async function enroll(db: Db, user: User, courseId: number) {
  return db.tx(async (q) => {
    const course = await getCourse(q, courseId);
    if (course.status !== 'published') throw notFound('Course');
    const existing = await one(q, 'SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2', [user.id, courseId]);
    if (existing) return { ...existing, created: false };
    const missing = await q.query(`
      SELECT c.title FROM course_prerequisites p JOIN courses c ON c.id = p.prerequisite_id
      WHERE p.course_id = $1 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = p.prerequisite_id AND e.user_id = $2 AND e.status = 'completed')`,
      [courseId, user.id]);
    if (missing.length) throw conflict('PREREQUISITE_INCOMPLETE', `Complete first: ${missing.map((m) => m.title).join(', ')}`);
    if (course.price_cents > 0 && !(await one(q, "SELECT 1 FROM payments WHERE user_id = $1 AND course_id = $2 AND status = 'paid'", [user.id, courseId]))) {
      throw new AppError(402, 'PAYMENT_REQUIRED', 'This course requires payment');
    }
    return insertEnrollment(q, user.id, courseId, course.title);
  });
}

export async function insertEnrollment(q: Queryable, userId: number, courseId: number, title: string) {
  const row = await one(q, 'INSERT INTO enrollments (user_id, course_id) VALUES ($1,$2) ON CONFLICT (user_id, course_id) DO NOTHING RETURNING *', [userId, courseId]);
  if (!row) return { ...(await one(q, 'SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2', [userId, courseId]))!, created: false };
  await learningEvent(q, userId, courseId, 'enrolled');
  await notify(q, userId, `enrolled:${row.id}`, 'Enrolment confirmed', `You are enrolled in ${title}.`, `/courses/${courseId}`);
  return { ...row, created: true };
}

/** Loads a lesson only if the caller may open it: staff, or an enrolled learner who has unlocked it. */
export async function accessibleLesson(q: Queryable, user: User, lessonId: number, lock = false) {
  const lesson = await one(q, 'SELECT l.*, t.course_id FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE l.id = $1', [lessonId]);
  if (!lesson) throw notFound('Lesson');
  const course = await getCourse(q, lesson.course_id);
  const enrollment = await one(q, `SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2${lock ? ' FOR UPDATE' : ''}`, [user.id, course.id]);
  if (enrollment) {
    const lessons = await orderedLessons(q, course.id, enrollment.id);
    if (!unlockedLessonIds(lessons, course.sequential).has(lessonId)) {
      throw new AppError(403, 'LESSON_LOCKED', 'Complete the earlier required lessons first');
    }
  } else if (!(await staffDuties(q, user, course)).has('view')) {
    throw forbidden('Enrol in this course first');
  }
  return { lesson, course, enrollment };
}

export async function lessonDetail(db: Db, user: User, lessonId: number) {
  const { lesson, enrollment } = await accessibleLesson(db, user, lessonId);
  const progress = enrollment && (await one(db, 'SELECT position_seconds, completed_at FROM lesson_progress WHERE enrollment_id = $1 AND lesson_id = $2', [enrollment.id, lessonId]));
  return {
    id: lesson.id, course_id: lesson.course_id, title: lesson.title, type: lesson.type, content: lesson.content,
    duration_min: lesson.duration_min, position_seconds: progress?.position_seconds ?? 0, completed: Boolean(progress?.completed_at),
    video_url: lesson.video_ref ? playbackUrl(user.id, lesson.id) : null,
    file_url: lesson.file_id ? fileUrl(lesson.file_id, user.id) : null,
  };
}

/** Upsert keeps retries safe. Completion is sticky and the saved position never moves backwards. */
export async function saveProgress(db: Db, user: User, lessonId: number, input: { positionSeconds: number; completed: boolean }) {
  return db.tx(async (q) => {
    const { lesson, course } = await accessibleLesson(q, user, lessonId);
    const enrollment = await requireEnrollment(q, user.id, course.id, true);
    const before = await one(q, 'SELECT completed_at FROM lesson_progress WHERE enrollment_id = $1 AND lesson_id = $2', [enrollment.id, lessonId]);
    const position = Math.min(input.positionSeconds, lesson.duration_min * 60);
    await q.query(`
      INSERT INTO lesson_progress (enrollment_id, lesson_id, position_seconds, completed_at)
      VALUES ($1,$2,$3, CASE WHEN $4::boolean THEN now() END)
      ON CONFLICT (enrollment_id, lesson_id) DO UPDATE SET
        position_seconds = GREATEST(lesson_progress.position_seconds, EXCLUDED.position_seconds),
        completed_at = COALESCE(lesson_progress.completed_at, EXCLUDED.completed_at), updated_at = now()`,
      [enrollment.id, lessonId, position, input.completed]);
    if (input.completed && !before?.completed_at) await learningEvent(q, user.id, course.id, 'lesson_completed');
    await syncCompletion(q, user.id, course.id);
    return { progress: progressPercent(await orderedLessons(q, course.id, enrollment.id)) };
  });
}

export async function myEnrollments(db: Db, userId: number) {
  const rows = await db.query(`
    SELECT e.course_id, e.status, c.title, c.category,
      (SELECT count(*) FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE t.course_id = c.id AND l.is_required)::int AS total,
      (SELECT count(*) FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.enrollment_id = e.id AND l.is_required AND p.completed_at IS NOT NULL)::int AS done
    FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = $1 ORDER BY e.enrolled_at DESC, e.id DESC`, [userId]);
  return rows.map((r) => ({ ...r, progress: r.total ? Math.floor((r.done / r.total) * 100) : 0 }));
}
