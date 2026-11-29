// Course authoring: course/topic/lesson hierarchy, assessments, assignments, collaborators and change history.
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { one, type Db, type Queryable } from '../db/types.ts';
import { requireDuty, staffDuties, type User } from './access.ts';
import { audit, courseChange, notify } from './events.ts';
import { insertVersion, type QuestionInput } from './assessments.ts';
import { syncCompletion } from './certificates.ts';

export const managedCourses = (db: Db, user: User) => db.query(`
  SELECT c.id, c.title, c.category, c.status, c.price_cents, c.version, u.name AS instructor,
    (SELECT count(*) FROM enrollments e WHERE e.course_id = c.id)::int AS learners,
    (SELECT count(*) FROM enrollments e WHERE e.course_id = c.id AND e.status = 'completed')::int AS completed
  FROM courses c JOIN users u ON u.id = c.instructor_id
  WHERE $2 = 'admin' OR (c.instructor_id = $1 AND $2 = 'instructor')
    OR EXISTS (SELECT 1 FROM course_collaborators cc WHERE cc.course_id = c.id AND cc.user_id = $1 AND (cc.duty = $2 OR $2 = 'instructor'))
  ORDER BY c.updated_at DESC, c.id`, [user.id, user.role]);

export interface CourseInput { title: string; description: string; category: string; level: string; priceCents: number; sequential: boolean }

export async function createCourse(db: Db, user: User, input: CourseInput) {
  return db.tx(async (q) => {
    const course = (await one(q, `INSERT INTO courses (title, description, category, level, price_cents, sequential, instructor_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [input.title, input.description, input.category, input.level, input.priceCents, input.sequential, user.id]))!;
    await courseChange(q, course.id, user.id, 'course.created', { title: input.title });
    return course;
  });
}

const touch = (q: Queryable, courseId: number) => q.query('UPDATE courses SET version = version + 1, updated_at = now() WHERE id = $1', [courseId]);

export async function updateCourse(db: Db, user: User, courseId: number, input: CourseInput & { expectedVersion: number }) {
  return db.tx(async (q) => {
    await requireDuty(q, user, courseId, 'author');
    const current = (await one(q, 'SELECT * FROM courses WHERE id = $1 FOR UPDATE', [courseId]))!;
    if (current.version !== input.expectedVersion) throw conflict('VERSION_CONFLICT', 'The course was edited by someone else. Reload and try again.');
    if (input.priceCents !== current.price_cents && !(await staffDuties(q, user, current as any)).has('own')) throw badRequest('Only the course owner can change the price');
    const course = await one(q, `UPDATE courses SET title=$2, description=$3, category=$4, level=$5, price_cents=$6, sequential=$7, version=version+1, updated_at=now()
      WHERE id=$1 RETURNING *`, [courseId, input.title, input.description, input.category, input.level, input.priceCents, input.sequential]);
    await courseChange(q, courseId, user.id, 'course.updated', { title: input.title });
    return course;
  });
}

export async function setCourseStatus(db: Db, user: User, courseId: number, status: 'draft' | 'published' | 'archived') {
  return db.tx(async (q) => {
    await requireDuty(q, user, courseId, 'own');
    if (status === 'published') {
      const lessons = await one(q, 'SELECT count(*)::int AS n FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE t.course_id = $1', [courseId]);
      if (!lessons!.n) throw conflict('COURSE_EMPTY', 'Add at least one lesson before publishing');
    }
    const course = await one(q, 'UPDATE courses SET status=$2, version=version+1, updated_at=now() WHERE id=$1 RETURNING *', [courseId, status]);
    await courseChange(q, courseId, user.id, `course.${status}`);
    return course;
  });
}

/** After requirements change, bring every enrolment of the course back in line. */
export async function resyncCourse(q: Queryable, courseId: number) {
  const enrollments = await q.query('SELECT user_id FROM enrollments WHERE course_id = $1 ORDER BY id', [courseId]);
  for (const e of enrollments) await syncCompletion(q, e.user_id, courseId, { allowRevoke: true });
  return enrollments.length;
}

/** Recovery tool for progress or certificate drift (see docs/INCIDENTS.md). */
export async function reconcileCourse(db: Db, user: User, courseId: number) {
  return db.tx(async (q) => {
    await requireDuty(q, user, courseId, 'own');
    const checked = await resyncCourse(q, courseId);
    await audit(q, user.id, 'course.reconciled', 'course', courseId, { checked });
    return { checked };
  });
}

/** Adding required work does not revoke past certificates on learner activity; only re-grading or reconcile can. */
async function authored<T>(db: Db, user: User, courseId: number, action: string, details: object, work: (q: Queryable) => Promise<T>) {
  return db.tx(async (q) => {
    await requireDuty(q, user, courseId, 'author');
    await q.query('SELECT id FROM courses WHERE id = $1 FOR UPDATE', [courseId]); // serialises position allocation
    const result = await work(q);
    await touch(q, courseId);
    await courseChange(q, courseId, user.id, action, details);
    return result;
  });
}

export const addTopic = (db: Db, user: User, courseId: number, title: string) =>
  authored(db, user, courseId, 'topic.added', { title }, async (q) =>
    one(q, 'INSERT INTO topics (course_id, title, position) VALUES ($1,$2,(SELECT COALESCE(max(position),0)+1 FROM topics WHERE course_id=$1)) RETURNING *', [courseId, title]));

async function topicCourse(q: Queryable, topicId: number): Promise<number> {
  const t = await one(q, 'SELECT course_id FROM topics WHERE id = $1', [topicId]);
  if (!t) throw notFound('Topic');
  return t.course_id;
}

export interface LessonInput { title: string; type: 'video' | 'article' | 'file'; content: string; durationMin: number; isRequired: boolean; videoRef?: string | null; fileId?: number | null }

export async function addLesson(db: Db, user: User, topicId: number, input: LessonInput) {
  if (input.type === 'video' && !input.videoRef) throw badRequest('A video lesson needs a video reference');
  if (input.type === 'file' && !input.fileId) throw badRequest('A file lesson needs an uploaded file');
  const courseId = await topicCourse(db, topicId);
  return authored(db, user, courseId, 'lesson.added', { title: input.title }, async (q) => {
    if (input.fileId && !(await one(q, 'SELECT 1 FROM files WHERE id=$1 AND owner_id=$2', [input.fileId, user.id]))) throw badRequest('Unknown file');
    return one(q, `INSERT INTO lessons (topic_id, title, position, type, content, duration_min, is_required, video_ref, file_id)
      VALUES ($1,$2,(SELECT COALESCE(max(position),0)+1 FROM lessons WHERE topic_id=$1),$3,$4,$5,$6,$7,$8) RETURNING *`,
      [topicId, input.title, input.type, input.content, input.durationMin, input.isRequired,
        input.type === 'video' ? input.videoRef : null, input.type === 'file' ? input.fileId : null]);
  });
}

export async function deleteLesson(db: Db, user: User, lessonId: number) {
  const row = await one(db, 'SELECT t.course_id, l.title FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE l.id = $1', [lessonId]);
  if (!row) throw notFound('Lesson');
  return authored(db, user, row.course_id, 'lesson.deleted', { title: row.title }, async (q) => {
    if (await one(q, 'SELECT 1 FROM lesson_progress WHERE lesson_id=$1 LIMIT 1', [lessonId])) throw conflict('HAS_PROGRESS', 'Learners already have progress on this lesson');
    await q.query('DELETE FROM lessons WHERE id = $1', [lessonId]);
    return { deleted: true };
  });
}

export interface AssessmentInput {
  title: string; topicId?: number | null; maxAttempts: number; passPercent: number; timeLimitMin?: number | null;
  availableFrom?: string | null; dueAt?: string | null; isRequired: boolean; questions: QuestionInput[];
}

export const createAssessment = (db: Db, user: User, courseId: number, input: AssessmentInput) =>
  authored(db, user, courseId, 'assessment.created', { title: input.title }, async (q) => {
    if (input.topicId && (await topicCourse(q, input.topicId)) !== courseId) throw badRequest('The topic belongs to another course');
    const a = (await one(q, `INSERT INTO assessments (course_id, topic_id, title, max_attempts, pass_percent, time_limit_min, available_from, due_at, is_required)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [courseId, input.topicId ?? null, input.title, input.maxAttempts, input.passPercent, input.timeLimitMin ?? null, input.availableFrom ?? null, input.dueAt ?? null, input.isRequired]))!;
    await insertVersion(q, a.id, user.id, input.questions);
    return a;
  });

export interface AssignmentInput { title: string; instructions: string; dueAt?: string | null; allowLate: boolean; passPercent: number; isRequired: boolean; rubric: { label: string; maxPoints: number }[] }

export const createAssignment = (db: Db, user: User, courseId: number, input: AssignmentInput) =>
  authored(db, user, courseId, 'assignment.created', { title: input.title }, async (q) => {
    const a = (await one(q, 'INSERT INTO assignments (course_id, title, instructions, due_at, allow_late, pass_percent, is_required) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [courseId, input.title, input.instructions, input.dueAt ?? null, input.allowLate, input.passPercent, input.isRequired]))!;
    for (const [i, c] of input.rubric.entries()) await q.query('INSERT INTO rubric_criteria (assignment_id, label, max_points, position) VALUES ($1,$2,$3,$4)', [a.id, c.label, c.maxPoints, i + 1]);
    return a;
  });

export async function addCollaborator(db: Db, user: User, courseId: number, email: string, duty: 'author' | 'assessor') {
  return db.tx(async (q) => {
    const course = await requireDuty(q, user, courseId, 'own');
    const target = await one(q, 'SELECT id, role FROM users WHERE lower(email) = lower($1) AND is_active', [email]);
    if (!target) throw notFound('User');
    if (target.role !== duty && target.role !== 'instructor') throw badRequest(`That account does not have the ${duty} role`);
    await q.query('INSERT INTO course_collaborators (course_id, user_id, duty) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [courseId, target.id, duty]);
    await courseChange(q, courseId, user.id, 'collaborator.added', { userId: target.id, duty });
    await notify(q, target.id, `collab:${courseId}:${target.id}:${duty}`, 'Added to a course', `You are now an ${duty} on ${course.title}.`, '/manage');
    return { added: true };
  });
}

export async function manageCourse(db: Db, user: User, courseId: number) {
  const course = await requireDuty(db, user, courseId, 'view');
  const duties = [...(await staffDuties(db, user, course as any))];
  const [topics, lessons, assessments, assignments, collaborators, history, prerequisites, courseOptions] = await Promise.all([
    db.query('SELECT * FROM topics WHERE course_id=$1 ORDER BY position', [courseId]),
    db.query('SELECT l.id, l.topic_id, l.title, l.type, l.content, l.duration_min, l.is_required FROM lessons l JOIN topics t ON t.id=l.topic_id WHERE t.course_id=$1 ORDER BY l.position', [courseId]),
    db.query('SELECT a.id, a.title, a.max_attempts, a.pass_percent, a.is_required, v.version FROM assessments a LEFT JOIN assessment_versions v ON v.id=a.current_version_id WHERE a.course_id=$1 ORDER BY a.id', [courseId]),
    db.query('SELECT id, title, pass_percent, is_required FROM assignments WHERE course_id=$1 ORDER BY id', [courseId]),
    db.query('SELECT u.name, u.email, cc.duty FROM course_collaborators cc JOIN users u ON u.id=cc.user_id WHERE cc.course_id=$1 ORDER BY u.name', [courseId]),
    db.query('SELECT h.id, h.action, h.details, h.created_at, u.name AS actor FROM course_changes h JOIN users u ON u.id=h.actor_id WHERE h.course_id=$1 ORDER BY h.id DESC LIMIT 30', [courseId]),
    db.query('SELECT prerequisite_id AS id FROM course_prerequisites WHERE course_id=$1 ORDER BY 1', [courseId]),
    db.query("SELECT id, title FROM courses WHERE status='published' AND id<>$1 ORDER BY title LIMIT 200", [courseId]),
  ]);
  return { course, duties, topics: topics.map((t) => ({ ...t, lessons: lessons.filter((l) => l.topic_id === t.id) })), assessments, assignments, collaborators, history, prerequisiteIds: prerequisites.map((p) => p.id), courseOptions };
}

export interface LessonUpdate { title: string; content: string; durationMin: number; isRequired: boolean }

export async function updateLesson(db: Db, user: User, lessonId: number, input: LessonUpdate) {
  const row = await one(db, 'SELECT t.course_id FROM lessons l JOIN topics t ON t.id = l.topic_id WHERE l.id = $1', [lessonId]);
  if (!row) throw notFound('Lesson');
  return authored(db, user, row.course_id, 'lesson.updated', { lessonId, title: input.title, isRequired: input.isRequired }, async (q) =>
    one(q, 'UPDATE lessons SET title=$2, content=$3, duration_min=$4, is_required=$5 WHERE id=$1 RETURNING *',
      [lessonId, input.title, input.content, input.durationMin, input.isRequired]));
}

/** Replaces a course's prerequisites. A transaction-wide lock stops two edits from forming a cycle together. */
export async function setPrerequisites(db: Db, user: User, courseId: number, prerequisiteIds: number[]) {
  return db.tx(async (q) => {
    await requireDuty(q, user, courseId, 'own');
    await q.query('SELECT pg_advisory_xact_lock(727275)');
    const unique = [...new Set(prerequisiteIds)];
    await q.query('DELETE FROM course_prerequisites WHERE course_id = $1', [courseId]);
    for (const prerequisiteId of unique) {
      if (prerequisiteId === courseId) throw badRequest('A course cannot require itself');
      if (!(await one(q, "SELECT 1 FROM courses WHERE id = $1 AND status = 'published'", [prerequisiteId]))) throw badRequest('Prerequisites must be published courses');
      const cycle = await one(q, `WITH RECURSIVE chain(id) AS (
          SELECT $1::int UNION SELECT p.prerequisite_id FROM course_prerequisites p JOIN chain c ON p.course_id = c.id)
        SELECT 1 FROM chain WHERE id = $2`, [prerequisiteId, courseId]);
      if (cycle) throw conflict('PREREQUISITE_CYCLE', 'This would create a circular prerequisite');
      await q.query('INSERT INTO course_prerequisites (course_id, prerequisite_id) VALUES ($1,$2)', [courseId, prerequisiteId]);
    }
    await touch(q, courseId);
    await courseChange(q, courseId, user.id, 'course.prerequisites_set', { prerequisiteIds: unique });
    return { prerequisiteIds: unique };
  });
}
