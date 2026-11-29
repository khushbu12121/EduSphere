// Assignment submission (revisioned, idempotent) and rubric grading.
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { sha256 } from '../lib/security.ts';
import { one, type Db, type Queryable, type Row } from '../db/types.ts';
import { getCourse, requireDuty, requireEnrollment, staffDuties, type User } from './access.ts';
import { audit, learningEvent, notify } from './events.ts';
import { syncCompletion } from './certificates.ts';
import { fileUrl } from './integrations.ts';

async function getAssignment(q: Queryable, id: number) {
  const a = await one(q, 'SELECT * FROM assignments WHERE id = $1', [id]);
  if (!a) throw notFound('Assignment');
  return a;
}
const rubricFor = (q: Queryable, assignmentId: number) =>
  q.query('SELECT id, label, max_points FROM rubric_criteria WHERE assignment_id = $1 ORDER BY position', [assignmentId]);

export async function assignmentDetail(db: Db, user: User, id: number) {
  const a = await getAssignment(db, id);
  const course = await getCourse(db, a.course_id);
  const enrolled = await one(db, 'SELECT 1 FROM enrollments WHERE user_id = $1 AND course_id = $2', [user.id, course.id]);
  if (!enrolled && !(await staffDuties(db, user, course)).has('view')) throw forbidden('Enrol in this course first');
  const submissions = await db.query(`SELECT s.id, s.revision, s.body, s.status, s.is_late, s.submitted_at, s.file_id, g.score, g.max_score, g.feedback
    FROM submissions s LEFT JOIN grades g ON g.submission_id = s.id WHERE s.assignment_id = $1 AND s.user_id = $2 ORDER BY s.revision DESC`, [id, user.id]);
  return {
    ...a, course_title: course.title, rubric: await rubricFor(db, id),
    submissions: submissions.map((s) => ({ ...s, file_url: s.file_id ? fileUrl(s.file_id, user.id) : null })),
  };
}

export async function submitAssignment(db: Db, user: User, assignmentId: number, input: { body: string; fileId?: number | null }, idempotencyKey: string) {
  const requestHash = sha256(JSON.stringify([assignmentId, input.body, input.fileId ?? null]));
  return db.tx(async (q) => {
    const a = await getAssignment(q, assignmentId);
    await requireEnrollment(q, user.id, a.course_id, true);
    const replay = await one(q, 'SELECT * FROM submissions WHERE user_id = $1 AND idempotency_key = $2', [user.id, idempotencyKey]);
    if (replay) {
      if (replay.request_hash !== requestHash) throw conflict('IDEMPOTENCY_KEY_REUSED', 'This idempotency key was used for a different submission');
      return { ...replay, replayed: true } as Row;
    }
    const late = a.due_at !== null && Date.now() > a.due_at.getTime();
    if (late && !a.allow_late) throw conflict('DEADLINE_PASSED', 'The submission deadline has passed');
    if (input.fileId && !(await one(q, 'SELECT 1 FROM files WHERE id = $1 AND owner_id = $2', [input.fileId, user.id]))) throw forbidden('You can only attach your own files');
    const latest = await one(q, 'SELECT * FROM submissions WHERE assignment_id = $1 AND user_id = $2 ORDER BY revision DESC LIMIT 1', [assignmentId, user.id]);
    if (latest?.status === 'submitted') throw conflict('AWAITING_GRADE', 'Your previous submission is still awaiting grading');
    if (latest?.status === 'graded') throw conflict('ALREADY_GRADED', 'This assignment is graded. A resubmission must be requested by the grader.');
    const row = (await one(q, `INSERT INTO submissions (assignment_id, user_id, revision, body, file_id, is_late, idempotency_key, request_hash)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [assignmentId, user.id, (latest?.revision ?? 0) + 1, input.body, input.fileId ?? null, late, idempotencyKey, requestHash]))!;
    await learningEvent(q, user.id, a.course_id, 'assignment_submitted');
    return { ...row, replayed: false } as Row;
  });
}

export async function gradingQueue(db: Db, user: User, status: 'submitted' | 'graded' | 'returned') {
  const rows = await db.query(`
    SELECT s.id, s.revision, s.body, s.status, s.is_late, s.submitted_at, s.file_id, u.name AS learner,
      a.id AS assignment_id, a.title AS assignment, c.title AS course, g.score, g.max_score, g.feedback, COALESCE(g.version, 0) AS grade_version
    FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id
    JOIN users u ON u.id = s.user_id LEFT JOIN grades g ON g.submission_id = s.id
    WHERE s.status = $2 AND ($3 = 'admin' OR (c.instructor_id = $1 AND $3 = 'instructor')
      OR EXISTS (SELECT 1 FROM course_collaborators cc WHERE cc.course_id = c.id AND cc.user_id = $1 AND cc.duty = 'assessor' AND $3 IN ('assessor','instructor')))
    ORDER BY s.submitted_at, s.id LIMIT 100`, [user.id, status, user.role]);
  const criteria = await db.query('SELECT id, assignment_id, label, max_points FROM rubric_criteria WHERE assignment_id = ANY($1::int[]) ORDER BY position',
    [`{${[...new Set(rows.map((r) => r.assignment_id))].join(',')}}`]);
  return rows.map((r) => ({ ...r, rubric: criteria.filter((c) => c.assignment_id === r.assignment_id), file_url: r.file_id ? fileUrl(r.file_id, user.id) : null }));
}

export interface GradeInput {
  scores: { criterionId: number; points: number }[];
  feedback: string;
  action: 'grade' | 'return';
  /** Optimistic concurrency: the grade version the grader was looking at (0 if ungraded). */
  expectedVersion: number;
}

export async function gradeSubmission(db: Db, user: User, submissionId: number, input: GradeInput) {
  return db.tx(async (q) => {
    const ref = await one(q, 'SELECT s.user_id, s.assignment_id, a.course_id FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = $1', [submissionId]);
    if (!ref) throw notFound('Submission');
    await requireDuty(q, user, ref.course_id, 'grade');
    if (ref.user_id === user.id) throw forbidden('You cannot grade your own work');
    await q.query('SELECT id FROM enrollments WHERE user_id = $1 AND course_id = $2 FOR UPDATE', [ref.user_id, ref.course_id]);
    const latest = (await one(q, 'SELECT id FROM submissions WHERE assignment_id = $1 AND user_id = $2 ORDER BY revision DESC LIMIT 1', [ref.assignment_id, ref.user_id]))!;
    if (latest.id !== submissionId) throw conflict('SUPERSEDED', 'A newer revision of this submission exists');

    const rubric = await rubricFor(q, ref.assignment_id);
    const given = new Map(input.scores.map((s) => [s.criterionId, s.points]));
    if (given.size !== input.scores.length || given.size !== rubric.length) throw badRequest('Score every rubric criterion exactly once');
    for (const c of rubric) {
      const points = given.get(c.id);
      if (points === undefined || points > c.max_points) throw badRequest(`Invalid score for "${c.label}"`);
    }
    const score = rubric.reduce((sum, c) => sum + given.get(c.id)!, 0);
    const maxScore = rubric.reduce((sum, c) => sum + c.max_points, 0);

    const existing = await one(q, 'SELECT * FROM grades WHERE submission_id = $1', [submissionId]);
    if ((existing?.version ?? 0) !== input.expectedVersion) throw conflict('GRADE_CONFLICT', 'This grade was changed by someone else. Reload and try again.');
    const grade = (await one(q, `INSERT INTO grades (submission_id, grader_id, score, max_score, feedback) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (submission_id) DO UPDATE SET grader_id = EXCLUDED.grader_id, score = EXCLUDED.score, max_score = EXCLUDED.max_score,
        feedback = EXCLUDED.feedback, version = grades.version + 1, graded_at = now() RETURNING *`,
      [submissionId, user.id, score, maxScore, input.feedback]))!;
    await q.query('DELETE FROM rubric_scores WHERE grade_id = $1', [grade.id]);
    for (const [criterionId, points] of given) await q.query('INSERT INTO rubric_scores (grade_id, criterion_id, points) VALUES ($1,$2,$3)', [grade.id, criterionId, points]);
    const status = input.action === 'return' ? 'returned' : 'graded';
    await q.query('UPDATE submissions SET status = $2 WHERE id = $1', [submissionId, status]);
    await audit(q, user.id, existing ? 'grade.updated' : 'grade.created', 'submission', submissionId, { from: existing?.score ?? null, to: score, status });
    await notify(q, ref.user_id, `grade:${submissionId}:${grade.version}`, status === 'returned' ? 'Resubmission requested' : 'Assignment graded',
      `Score ${score}/${maxScore}. ${input.feedback}`.slice(0, 500), `/assignments/${ref.assignment_id}`);
    await syncCompletion(q, ref.user_id, ref.course_id, { allowRevoke: true });
    return { ...grade, status };
  });
}
