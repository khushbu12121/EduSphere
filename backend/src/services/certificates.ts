// Certificates are derived from server-side records only. No client input influences eligibility.
import { notFound, conflict } from '../lib/errors.ts';
import { randomToken } from '../lib/security.ts';
import { certificateEligible, type Eligibility } from '../domain/rules.ts';
import { one, type Db, type Queryable } from '../db/types.ts';
import { audit, notify } from './events.ts';
import { requireEnrollment } from './access.ts';

export async function eligibility(q: Queryable, userId: number, courseId: number, enrollmentId: number): Promise<Eligibility> {
  const row = (await one(q, `
    SELECT
      (SELECT count(*) FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE t.course_id = $1 AND l.is_required)::int AS lt,
      (SELECT count(*) FROM lessons l JOIN topics t ON t.id = l.topic_id JOIN lesson_progress p ON p.lesson_id = l.id
        WHERE t.course_id = $1 AND l.is_required AND p.enrollment_id = $3 AND p.completed_at IS NOT NULL)::int AS ld,
      (SELECT count(*) FROM assessments WHERE course_id = $1 AND is_required)::int AS qt,
      (SELECT count(*) FROM assessments a WHERE a.course_id = $1 AND a.is_required
        AND EXISTS (SELECT 1 FROM attempts x WHERE x.assessment_id = a.id AND x.user_id = $2 AND x.passed))::int AS qd,
      (SELECT count(*) FROM assignments WHERE course_id = $1 AND is_required)::int AS at,
      (SELECT count(*) FROM assignments a WHERE a.course_id = $1 AND a.is_required AND EXISTS (
        SELECT 1 FROM submissions s JOIN grades g ON g.submission_id = s.id
        WHERE s.assignment_id = a.id AND s.user_id = $2 AND s.status = 'graded' AND g.score * 100 >= a.pass_percent * g.max_score
          AND s.revision = (SELECT max(revision) FROM submissions WHERE assignment_id = a.id AND user_id = $2)))::int AS ad`,
    [courseId, userId, enrollmentId]))!;
  return {
    lessons: { total: row.lt, done: row.ld },
    assessments: { total: row.qt, done: row.qd },
    assignments: { total: row.at, done: row.ad },
  };
}

/**
 * Recomputes completion and issues or reinstates the certificate. Idempotent. Call inside a transaction.
 * Revocation happens only with allowRevoke (re-grading and explicit reconcile), so that ordinary learner
 * activity can never take away a certificate, for example after new required work is added to a course.
 */
export async function syncCompletion(q: Queryable, userId: number, courseId: number, options: { allowRevoke?: boolean } = {}) {
  const enrollment = await one(q, 'SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2 FOR UPDATE', [userId, courseId]);
  if (!enrollment) return null;
  const status = await eligibility(q, userId, courseId, enrollment.id);
  const eligible = certificateEligible(status);
  const cert = await one(q, 'SELECT * FROM certificates WHERE enrollment_id = $1', [enrollment.id]);

  if (eligible) {
    await q.query("UPDATE enrollments SET status = 'completed', completed_at = COALESCE(completed_at, now()) WHERE id = $1", [enrollment.id]);
    if (!cert) {
      const info = (await one(q, 'SELECT u.name, c.title FROM users u, courses c WHERE u.id = $1 AND c.id = $2', [userId, courseId]))!;
      const serial = `EDU-${randomToken(9).toUpperCase()}`;
      const created = (await one(q, 'INSERT INTO certificates (enrollment_id, serial, learner_name, course_title) VALUES ($1,$2,$3,$4) RETURNING *',
        [enrollment.id, serial, info.name, info.title]))!;
      await audit(q, null, 'certificate.issued', 'certificate', created.id, { serial });
      await notify(q, userId, `cert:${enrollment.id}`, 'Certificate earned', `You completed ${info.title}.`, '/certificates');
    } else if (cert.revoked_at) {
      await q.query('UPDATE certificates SET revoked_at = NULL, revoke_reason = NULL WHERE id = $1', [cert.id]);
      await audit(q, null, 'certificate.reinstated', 'certificate', cert.id);
    }
  } else if (options.allowRevoke) {
    await q.query("UPDATE enrollments SET status = 'active', completed_at = NULL WHERE id = $1 AND status = 'completed'", [enrollment.id]);
    if (cert && !cert.revoked_at) {
      await q.query("UPDATE certificates SET revoked_at = now(), revoke_reason = 'Completion requirements no longer met' WHERE id = $1", [cert.id]);
      await audit(q, null, 'certificate.revoked', 'certificate', cert.id);
      await notify(q, userId, `cert-revoked:${cert.id}:${Date.now()}`, 'Certificate revoked', 'Completion requirements are no longer met.', '/certificates');
    }
  }
  return { eligible, status };
}

export async function claimCertificate(db: Db, userId: number, courseId: number) {
  const result = await db.tx(async (q) => {
    await requireEnrollment(q, userId, courseId);
    return syncCompletion(q, userId, courseId);
  });
  if (!result!.eligible) throw conflict('NOT_ELIGIBLE', 'Certificate requirements are not complete');
  return one(db, `SELECT c.* FROM certificates c JOIN enrollments e ON e.id = c.enrollment_id WHERE e.user_id = $1 AND e.course_id = $2`, [userId, courseId]);
}

export const myCertificates = (db: Db, userId: number) =>
  db.query(`SELECT c.*, e.course_id FROM certificates c JOIN enrollments e ON e.id = c.enrollment_id WHERE e.user_id = $1 ORDER BY c.issued_at DESC`, [userId]);

export async function verifyCertificate(db: Db, serial: string) {
  const c = await one(db, 'SELECT serial, learner_name, course_title, issued_at, revoked_at FROM certificates WHERE serial = $1', [serial]);
  if (!c) throw notFound('Certificate');
  return { ...c, valid: !c.revoked_at };
}
