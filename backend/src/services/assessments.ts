// Assessments: versioned content, eligibility, attempt limits, grading and re-evaluation.
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { attemptBlocker, gradeMcq } from '../domain/rules.ts';
import { config } from '../config.ts';
import { one, type Db, type Queryable, type Row } from '../db/types.ts';
import { getCourse, requireDuty, requireEnrollment, staffDuties, type User } from './access.ts';
import { audit, courseChange, learningEvent, notify } from './events.ts';
import { syncCompletion } from './certificates.ts';

export interface QuestionInput {
  key: string; prompt: string; type: 'single' | 'multiple';
  options: { id: string; text: string }[]; correct: string[]; points: number;
}

export function validateQuestions(questions: QuestionInput[]) {
  const keys = new Set<string>();
  for (const q of questions) {
    if (keys.has(q.key)) throw badRequest(`Duplicate question key "${q.key}"`);
    keys.add(q.key);
    const ids = new Set(q.options.map((o) => o.id));
    if (ids.size !== q.options.length) throw badRequest(`Question "${q.key}" has duplicate option ids`);
    if (new Set(q.correct).size !== q.correct.length || !q.correct.every((c) => ids.has(c))) throw badRequest(`Question "${q.key}" has an invalid answer key`);
    if (q.type === 'single' && q.correct.length !== 1) throw badRequest(`Question "${q.key}" needs exactly one correct option`);
  }
}

export async function insertVersion(q: Queryable, assessmentId: number, userId: number, questions: QuestionInput[]) {
  validateQuestions(questions);
  await q.query('SELECT id FROM assessments WHERE id = $1 FOR UPDATE', [assessmentId]);
  const version = (await one(q, `INSERT INTO assessment_versions (assessment_id, version, created_by)
    VALUES ($1, (SELECT COALESCE(max(version), 0) + 1 FROM assessment_versions WHERE assessment_id = $1), $2) RETURNING *`, [assessmentId, userId]))!;
  for (const [i, item] of questions.entries()) {
    await q.query(`INSERT INTO questions (version_id, question_key, position, prompt, type, options, correct, points)
      VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`,
      [version.id, item.key, i + 1, item.prompt, item.type, JSON.stringify(item.options), JSON.stringify(item.correct), item.points]);
  }
  await q.query('UPDATE assessments SET current_version_id = $1 WHERE id = $2', [version.id, assessmentId]);
  return version;
}

async function getAssessment(q: Queryable, id: number) {
  const a = await one(q, 'SELECT * FROM assessments WHERE id = $1', [id]);
  if (!a) throw notFound('Assessment');
  return a;
}

export async function publishVersion(db: Db, user: User, assessmentId: number, questions: QuestionInput[]) {
  return db.tx(async (q) => {
    const a = await getAssessment(q, assessmentId);
    await requireDuty(q, user, a.course_id, 'author');
    const version = await insertVersion(q, assessmentId, user.id, questions);
    await courseChange(q, a.course_id, user.id, 'assessment.version_published', { assessmentId, version: version.version });
    return version;
  });
}

const loadQuestions = (q: Queryable, versionId: number) =>
  q.query('SELECT question_key AS key, prompt, type, options, correct, points FROM questions WHERE version_id = $1 ORDER BY position', [versionId]);

/** Staff view, including the answer key. */
export async function assessmentForEditing(db: Db, user: User, id: number) {
  const a = await getAssessment(db, id);
  await requireDuty(db, user, a.course_id, 'author');
  return { ...a, questions: a.current_version_id ? await loadQuestions(db, a.current_version_id) : [] };
}

async function policyFor(q: Queryable, a: any, userId: number, enrollmentId: number) {
  const used = (await one(q, 'SELECT count(*)::int AS n FROM attempts WHERE assessment_id = $1 AND user_id = $2', [a.id, userId]))!.n;
  const pending = a.topic_id ? (await one(q, `SELECT count(*)::int AS n FROM lessons l WHERE l.topic_id = $1 AND l.is_required
    AND NOT EXISTS (SELECT 1 FROM lesson_progress p WHERE p.lesson_id = l.id AND p.enrollment_id = $2 AND p.completed_at IS NOT NULL)`,
    [a.topic_id, enrollmentId]))!.n : 0;
  return { maxAttempts: a.max_attempts, attemptsUsed: used, availableFrom: a.available_from, dueAt: a.due_at, prerequisitesMet: pending === 0 };
}

/** Learner overview. Never includes questions or the answer key. */
export async function assessmentOverview(db: Db, user: User, id: number) {
  const a = await getAssessment(db, id);
  const course = await getCourse(db, a.course_id);
  const enrollment = await one(db, 'SELECT id FROM enrollments WHERE user_id = $1 AND course_id = $2', [user.id, course.id]);
  if (!enrollment && !(await staffDuties(db, user, course)).has('view')) throw forbidden('Enrol in this course first');
  const attempts = await db.query('SELECT id, attempt_no, status, percent, passed, submitted_at FROM attempts WHERE assessment_id = $1 AND user_id = $2 ORDER BY attempt_no', [id, user.id]);
  const open = attempts.some((x) => x.status === 'in_progress');
  const blocker = enrollment && !open ? attemptBlocker(await policyFor(db, a, user.id, enrollment.id), new Date()) : null;
  const { current_version_id, ...info } = a;
  return { ...info, course_title: course.title, attempts, blocker, canStart: Boolean(enrollment) && (open || !blocker) };
}

async function attemptView(q: Queryable, attempt: any) {
  const questions = await loadQuestions(q, attempt.version_id);
  return {
    id: attempt.id, attempt_no: attempt.attempt_no, status: attempt.status, expires_at: attempt.expires_at,
    server_now: new Date(),
    questions: questions.map(({ correct, ...rest }) => rest),
  };
}

const isPastExpiry = (attempt: Row, now = Date.now()) =>
  attempt.expires_at !== null && now > attempt.expires_at.getTime() + config.submitGraceSeconds * 1000;

const expireAttempt = (q: Queryable, id: number) =>
  q.query("UPDATE attempts SET status = 'expired', submitted_at = now(), score = 0, percent = 0, passed = false WHERE id = $1", [id]);

/**
 * Starting is idempotent while an attempt is open. The enrolment row lock serialises concurrent starts,
 * and the unique indexes on attempts are the final guard against duplicates.
 */
export async function startAttempt(db: Db, user: User, assessmentId: number) {
  return db.tx(async (q) => {
    const a = await getAssessment(q, assessmentId);
    if (!a.current_version_id) throw conflict('NOT_PUBLISHED', 'This assessment has no questions yet');
    const enrollment = await requireEnrollment(q, user.id, a.course_id, true);
    const open = await one(q, "SELECT * FROM attempts WHERE assessment_id = $1 AND user_id = $2 AND status = 'in_progress'", [assessmentId, user.id]);
    if (open) {
      if (!isPastExpiry(open)) return attemptView(q, open);
      await expireAttempt(q, open.id);
    }
    const policy = await policyFor(q, a, user.id, enrollment.id);
    const blocker = attemptBlocker(policy, new Date());
    if (blocker) throw conflict(blocker.code, blocker.message);
    const limit = a.time_limit_min ? new Date(Date.now() + a.time_limit_min * 60000) : null;
    const expiresAt = limit && a.due_at ? new Date(Math.min(limit.getTime(), a.due_at.getTime())) : (limit ?? a.due_at);
    const attempt = (await one(q, 'INSERT INTO attempts (assessment_id, version_id, user_id, attempt_no, expires_at) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [assessmentId, a.current_version_id, user.id, policy.attemptsUsed + 1, expiresAt]))!;
    return attemptView(q, attempt);
  });
}

const result = (x: any) => ({ id: x.id, status: x.status, score: x.score, max_score: x.max_score, percent: x.percent, passed: x.passed });

/** The score is computed here from stored questions. A repeat submit returns the stored result unchanged. */
export async function submitAttempt(db: Db, user: User, attemptId: number, answers: Record<string, string[]>) {
  const outcome = await db.tx(async (q) => {
    const ref = await one(q, 'SELECT x.user_id, a.course_id FROM attempts x JOIN assessments a ON a.id = x.assessment_id WHERE x.id = $1', [attemptId]);
    if (!ref || ref.user_id !== user.id) throw notFound('Attempt');
    await requireEnrollment(q, user.id, ref.course_id, true); // same lock order as startAttempt
    const attempt = (await one(q, 'SELECT * FROM attempts WHERE id = $1 FOR UPDATE', [attemptId]))!;
    if (attempt.status === 'graded') return result(attempt);
    if (attempt.status === 'expired' || isPastExpiry(attempt)) {
      if (attempt.status !== 'expired') await expireAttempt(q, attemptId);
      return { expired: true as const };
    }
    const a = await getAssessment(q, attempt.assessment_id);
    const questions = await loadQuestions(q, attempt.version_id);
    const graded = gradeMcq(questions as any, answers, a.pass_percent);
    const saved = (await one(q, `UPDATE attempts SET status = 'graded', submitted_at = now(), answers = $2::jsonb, score = $3, max_score = $4, percent = $5, passed = $6
      WHERE id = $1 RETURNING *`, [attemptId, JSON.stringify(answers), graded.score, graded.maxScore, graded.percent, graded.passed]))!;
    await learningEvent(q, user.id, ref.course_id, 'assessment_submitted');
    await notify(q, user.id, `attempt:${attemptId}`, 'Assessment graded', `${a.title}: ${graded.percent}% (${graded.passed ? 'passed' : 'not passed'})`, `/assessments/${a.id}`);
    await syncCompletion(q, user.id, ref.course_id);
    return result(saved);
  });
  // Thrown after commit so that the expiry is persisted rather than rolled back.
  if ('expired' in outcome) throw new AppError(409, 'ATTEMPT_EXPIRED', 'Time is up. This attempt has expired.');
  return outcome;
}

/** Re-grades every graded attempt against the current version's answer key, matching on question key. */
export async function reevaluate(db: Db, user: User, assessmentId: number, reason: string) {
  return db.tx(async (q) => {
    const a = await getAssessment(q, assessmentId);
    await requireDuty(q, user, a.course_id, 'own');
    const key = await loadQuestions(q, a.current_version_id);
    const attempts = await q.query("SELECT * FROM attempts WHERE assessment_id = $1 AND status = 'graded' ORDER BY user_id, id FOR UPDATE", [assessmentId]);
    for (const attempt of attempts) {
      const original = await loadQuestions(q, attempt.version_id);
      const sameQuestions = original.length === key.length && original.every((o) => key.some((k) => k.key === o.key));
      if (!sameQuestions) throw conflict('INCOMPATIBLE_VERSION', 'Re-evaluation requires the new version to keep the same question keys');
    }
    let changed = 0;
    for (const attempt of attempts) {
      const graded = gradeMcq(key as any, attempt.answers ?? {}, a.pass_percent);
      if (graded.percent === attempt.percent && graded.passed === attempt.passed && graded.score === attempt.score) continue;
      changed++;
      await q.query('UPDATE attempts SET score = $2, max_score = $3, percent = $4, passed = $5 WHERE id = $1',
        [attempt.id, graded.score, graded.maxScore, graded.percent, graded.passed]);
      await audit(q, user.id, 'attempt.regraded', 'attempt', attempt.id, { reason, from: attempt.percent, to: graded.percent });
      await notify(q, attempt.user_id, `regrade:${attempt.id}:${a.current_version_id}`, 'Score updated', `${a.title} was re-evaluated: ${graded.percent}%.`, `/assessments/${a.id}`);
    }
    for (const userId of [...new Set(attempts.map((x) => x.user_id as number))]) await syncCompletion(q, userId, a.course_id, { allowRevoke: true });
    await courseChange(q, a.course_id, user.id, 'assessment.reevaluated', { assessmentId, reason, changed });
    return { examined: attempts.length, changed };
  });
}
