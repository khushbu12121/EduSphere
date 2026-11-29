// Synthetic demo data only. Seeds an empty database and is a no-op afterwards.
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';
import { hashPassword } from '../lib/security.ts';
import { openDb } from './open.ts';
import { one, type Db } from './types.ts';
import { migrate } from './migrate.ts';
import * as authoring from '../services/authoring.ts';
import * as learning from '../services/learning.ts';
import * as assessments from '../services/assessments.ts';
import * as assignments from '../services/assignments.ts';
import type { QuestionInput } from '../services/assessments.ts';
import type { User } from '../services/access.ts';

export const DEMO_PASSWORD = 'Demo@12345';

const q = (key: string, prompt: string, options: string[], correct: string[], points = 1): QuestionInput => ({
  key, prompt, type: correct.length > 1 ? 'multiple' : 'single', points, correct,
  options: options.map((text, i) => ({ id: 'abcdefgh'[i], text })),
});

export async function seed(db: Db): Promise<boolean> {
  if (await one(db, 'SELECT 1 FROM users LIMIT 1')) return false;
  const hash = hashPassword(DEMO_PASSWORD);
  const person = async (name: string, handle: string, role: User['role']) =>
    (await one<User>(db, 'INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,$4) RETURNING id, name, email, role', [name, `${handle}@edusphere.test`, hash, role]))!;

  const admin = await person('Ada Admin', 'admin', 'admin');
  const instructor = await person('Ishaan Instructor', 'instructor', 'instructor');
  const author = await person('Anika Author', 'author', 'author');
  const assessor = await person('Arjun Assessor', 'assessor', 'assessor');
  const learner = await person('Lina Learner', 'learner', 'learner');
  const others: User[] = [];
  for (const [i, name] of ['Sample Student One', 'Sample Student Two', 'Sample Student Three', 'Sample Student Four'].entries()) others.push(await person(name, `student${i + 1}`, 'learner'));

  const make = async (title: string, category: string, level: string, description: string, priceCents: number, topics: [string, [string, 'video' | 'article', number][]][]) => {
    const course = await authoring.createCourse(db, instructor, { title, category, level, description, priceCents, sequential: true });
    const topicIds: number[] = [];
    const lessonIds: number[] = [];
    for (const [topicTitle, lessons] of topics) {
      const topic = (await authoring.addTopic(db, instructor, course.id, topicTitle))!;
      topicIds.push(topic.id);
      for (const [lessonTitle, type, durationMin] of lessons) {
        const lesson = (await authoring.addLesson(db, instructor, topic.id, {
          title: lessonTitle, type, durationMin, isRequired: true, videoRef: type === 'video' ? `demo-${course.id}-${lessonIds.length + 1}` : null,
          content: `${lessonTitle}\n\nSynthetic lesson notes for "${title}". Read the key ideas, try the example in your own words, then mark the lesson complete.`,
        }))!;
        lessonIds.push(lesson.id);
      }
    }
    await authoring.setCourseStatus(db, instructor, course.id, 'published');
    await authoring.addCollaborator(db, instructor, course.id, author.email, 'author');
    await authoring.addCollaborator(db, instructor, course.id, assessor.email, 'assessor');
    return { id: course.id as number, topicIds, lessonIds };
  };

  const web = await make('Full-Stack Web Foundations', 'Web Development', 'beginner', 'Build and ship a small web application, from HTTP basics to a REST API.', 0, [
    ['How the web works', [['Requests and responses', 'video', 6], ['Status codes in practice', 'article', 5]]],
    ['Designing REST APIs', [['Resources and routes', 'video', 8], ['Validating input', 'article', 7]]],
  ]);
  const sql = await make('PostgreSQL for Developers', 'Databases', 'intermediate', 'Schemas, constraints, transactions and indexes for reliable applications.', 0, [
    ['Modelling data', [['Keys and constraints', 'video', 9], ['Normalisation', 'article', 6]]],
    ['Concurrency', [['Transactions and locks', 'video', 10]]],
  ]);
  const adv = await make('Advanced API Reliability', 'Web Development', 'advanced', 'Idempotency, retries and observability. Requires the web foundations course.', 0, [
    ['Reliability patterns', [['Idempotency keys', 'article', 8], ['Timeouts and retries', 'video', 9]]],
  ]);
  await db.query('INSERT INTO course_prerequisites (course_id, prerequisite_id) VALUES ($1,$2)', [adv.id, web.id]);
  await make('Data Storytelling (Paid)', 'Data', 'beginner', 'Turn numbers into decisions. A paid course for the payment sandbox.', 49900, [
    ['Foundations', [['Choosing a chart', 'video', 7], ['Writing the takeaway', 'article', 5]]],
  ]);

  const inDays = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
  const quiz = await authoring.createAssessment(db, instructor, web.id, {
    title: 'Web foundations quiz', topicId: web.topicIds[0], maxAttempts: 3, passPercent: 60, timeLimitMin: 15, dueAt: inDays(30), isRequired: true,
    questions: [
      q('q1', 'Which status code means a resource was created?', ['200', '201', '204'], ['b']),
      q('q2', 'Which HTTP methods are defined as idempotent?', ['GET', 'POST', 'PUT'], ['a', 'c'], 2),
      q('q3', 'Where must business rules be enforced?', ['Only in the browser', 'On the server', 'In CSS'], ['b']),
    ],
  });
  const project = await authoring.createAssignment(db, instructor, web.id, {
    title: 'Design a to-do REST API', instructions: 'List your resources, routes, status codes and validation rules. Explain one trade-off.',
    dueAt: inDays(21), allowLate: false, passPercent: 50, isRequired: true,
    rubric: [{ label: 'API design', maxPoints: 10 }, { label: 'Validation and errors', maxPoints: 6 }, { label: 'Explanation', maxPoints: 4 }],
  });
  await authoring.createAssessment(db, instructor, sql.id, {
    title: 'Constraints check', maxAttempts: 2, passPercent: 70, isRequired: true,
    questions: [q('c1', 'Which constraint prevents duplicate values?', ['CHECK', 'UNIQUE', 'DEFAULT'], ['b']), q('c2', 'What does ROLLBACK do?', ['Discards the transaction', 'Saves it'], ['a'])],
  });

  // Learner activity, all created through the same services the API uses.
  await learning.enroll(db, learner, web.id);
  await learning.saveProgress(db, learner, web.lessonIds[0], { positionSeconds: 360, completed: true });
  await learning.enroll(db, learner, sql.id);

  const finish = async (user: User, lessons: number, answers: Record<string, string[]>) => {
    await learning.enroll(db, user, web.id);
    for (const lessonId of web.lessonIds.slice(0, lessons)) await learning.saveProgress(db, user, lessonId, { positionSeconds: 60, completed: true });
    if (lessons < 2) return;
    const attempt = await assessments.startAttempt(db, user, quiz.id);
    await assessments.submitAttempt(db, user, attempt.id, answers);
  };
  const right = { q1: ['b'], q2: ['a', 'c'], q3: ['b'] };
  await finish(others[0], 4, right);
  const done = await assignments.submitAssignment(db, others[0], project.id, { body: 'Resources: tasks. Routes: GET, POST, PATCH, DELETE /tasks.' }, 'seed-submission-1');
  const rubric = await db.query('SELECT id, max_points FROM rubric_criteria WHERE assignment_id=$1 ORDER BY position', [project.id]);
  await assignments.gradeSubmission(db, assessor, done.id, { scores: rubric.map((c) => ({ criterionId: c.id, points: c.max_points - 1 })), feedback: 'Strong design. Document error bodies too.', action: 'grade', expectedVersion: 0 });
  await finish(others[1], 3, { q1: ['a'], q2: ['a'], q3: ['b'] });
  await assignments.submitAssignment(db, others[1], project.id, { body: 'Draft: POST /createTask and GET /getTasks. Errors return 200 with a message.' }, 'seed-submission-2');
  await finish(others[2], 1, {});
  await learning.enroll(db, others[3], web.id);
  await db.query("UPDATE enrollments SET enrolled_at = now() - interval '20 days' WHERE user_id = $1", [others[3].id]);
  await db.query("UPDATE learning_events SET created_at = now() - interval '20 days' WHERE user_id = $1", [others[3].id]);
  void admin;
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (config.production && process.env.ALLOW_DEMO_SEED !== 'true') throw new Error('Refusing to seed demo accounts in production');
  const db = await openDb(config.databaseUrl);
  await migrate(db);
  console.log((await seed(db)) ? `Seeded demo data. Password for all demo accounts: ${DEMO_PASSWORD}` : 'Database already has data; nothing to seed.');
  await db.close();
}
