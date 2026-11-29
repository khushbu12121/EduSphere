// Resource-level authorization. Role checks alone are never sufficient.
import { forbidden, notFound } from '../lib/errors.ts';
import { one, type Queryable, type Row } from '../db/types.ts';

export type Role = 'learner' | 'instructor' | 'author' | 'assessor' | 'admin';
export interface User { id: number; role: Role; name: string; email: string }
export type Duty = 'view' | 'author' | 'grade' | 'own';

export async function getCourse(q: Queryable, courseId: number) {
  const course = await one(q, 'SELECT * FROM courses WHERE id = $1', [courseId]);
  if (!course) throw notFound('Course');
  return course;
}

export async function staffDuties(q: Queryable, user: User, course: Row): Promise<Set<Duty>> {
  if (user.role === 'admin' || (user.role === 'instructor' && course.instructor_id === user.id)) {
    return new Set<Duty>(['view', 'author', 'grade', 'own']);
  }
  const rows = await q.query('SELECT duty FROM course_collaborators WHERE course_id = $1 AND user_id = $2', [course.id, user.id]);
  const duties = new Set<Duty>();
  for (const { duty } of rows) {
    // A collaborator's duty only counts while their account role still matches it (or they are an instructor).
    if (user.role !== duty && user.role !== 'instructor') continue;
    duties.add('view');
    duties.add(duty === 'author' ? 'author' : 'grade');
  }
  return duties;
}

export async function requireDuty(q: Queryable, user: User, courseId: number, duty: Duty) {
  const course = await getCourse(q, courseId);
  if (!(await staffDuties(q, user, course)).has(duty)) throw forbidden();
  return course;
}

export async function requireEnrollment(q: Queryable, userId: number, courseId: number, lock = false) {
  const enrollment = await one(q, `SELECT * FROM enrollments WHERE user_id = $1 AND course_id = $2${lock ? ' FOR UPDATE' : ''}`, [userId, courseId]);
  if (!enrollment) throw forbidden('Enrol in this course first');
  return enrollment;
}
