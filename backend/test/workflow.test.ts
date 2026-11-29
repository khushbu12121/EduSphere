// Learning workflow: authorization, progress, attempts, submissions, grading and certificates.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { client, freshDb, ids } from './helpers.ts';
import type { Db } from '../src/db/types.ts';

let db: Db;
let api: ReturnType<typeof client>;
let x: Awaited<ReturnType<typeof ids>>;
let learner: string, instructor: string, assessor: string, author: string, other: string;
const right = { q1: ['b'], q2: ['a', 'c'], q3: ['b'] };

before(async () => {
  db = await freshDb('edu_test_workflow');
  api = client(db);
  x = await ids(db);
  [learner, instructor, assessor, author, other] = await Promise.all(['learner', 'instructor', 'assessor', 'author', 'student4'].map(async (h) => (await api.login(h)).token));
});
after(() => db.close());

test('requests without a valid token are rejected', async () => {
  assert.equal((await api.call('GET', '/courses')).status, 401);
  assert.equal((await api.call('GET', '/courses', { token: 'a.b.c' })).status, 401);
});

test('role checks: a learner cannot create courses, grade, or use admin APIs', async () => {
  assert.equal((await api.call('POST', '/courses', { token: learner, body: {} })).status, 403);
  assert.equal((await api.call('GET', '/grading/submissions', { token: learner })).status, 403);
  assert.equal((await api.call('GET', '/admin/users', { token: instructor })).status, 403);
});

test('resource ownership: another instructor cannot manage the course', async () => {
  const admin = (await api.login('admin')).token;
  await api.call('POST', '/admin/users', { token: admin, body: { name: 'Second Instructor', email: 'second@edusphere.test', password: 'Demo@12345', role: 'instructor' } });
  const second = (await api.login('second')).token;
  assert.equal((await api.call('GET', `/manage/courses/${x.web}`, { token: second })).status, 403);
  assert.equal((await api.call('PUT', `/courses/${x.web}/status`, { token: second, body: { status: 'archived' } })).status, 403);
});

test('invalid input gets field-level errors without internals', async () => {
  const res = await api.call('POST', '/courses', { token: instructor, body: { title: 'x' } });
  assert.equal(res.status, 400);
  assert.equal(res.error.code, 'VALIDATION_ERROR');
  assert.ok(res.error.details.length > 1);
  assert.equal((await api.call('GET', '/courses/abc', { token: learner })).status, 400);
});

test('catalog is paginated and searchable', async () => {
  const res = await api.call('GET', '/courses?search=postgresql&pageSize=1', { token: learner });
  assert.equal(res.data.total, 1);
  assert.equal(res.data.items[0].title, 'PostgreSQL for Developers');
});

test('prerequisite bypass: enrolment is refused until the prerequisite is completed', async () => {
  const res = await api.call('POST', `/courses/${x.advanced}/enroll`, { token: learner });
  assert.equal(res.error.code, 'PREREQUISITE_INCOMPLETE');
});

test('concurrent duplicate enrolment creates one row', async () => {
  const sql = (await db.query<{ id: number }>("SELECT id FROM courses WHERE title='PostgreSQL for Developers'"))[0].id;
  const results = await Promise.all([1, 2, 3, 4].map(() => api.call('POST', `/courses/${sql}/enroll`, { token: other })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 201]);
});

test('a locked lesson cannot be opened or completed through the API', async () => {
  const view = await api.call('GET', `/lessons/${x.lessons[3]}`, { token: learner });
  assert.equal(view.error.code, 'LESSON_LOCKED');
  const save = await api.call('PUT', `/lessons/${x.lessons[3]}/progress`, { token: learner, body: { positionSeconds: 1, completed: true } });
  assert.equal(save.error.code, 'LESSON_LOCKED');
});

test('the quiz is blocked until its topic lessons are complete', async () => {
  const res = await api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner });
  assert.equal(res.error.code, 'PREREQUISITE_INCOMPLETE');
});

test('progress persists, is idempotent and never moves backwards', async () => {
  const path = `/lessons/${x.lessons[1]}/progress`;
  await api.call('PUT', path, { token: learner, body: { positionSeconds: 200, completed: true } });
  await api.call('PUT', path, { token: learner, body: { positionSeconds: 5, completed: false } });
  const lesson = await api.call('GET', `/lessons/${x.lessons[1]}`, { token: learner });
  assert.equal(lesson.data.position_seconds, 200);
  assert.equal(lesson.data.completed, true);
  assert.equal((await api.call('GET', `/courses/${x.web}`, { token: learner })).data.enrollment.progress, 50);
  for (const id of x.lessons.slice(2)) assert.equal((await api.call('PUT', `/lessons/${id}/progress`, { token: learner, body: { positionSeconds: 1, completed: true } })).status, 200);
});

test('the certificate cannot be claimed early', async () => {
  assert.equal((await api.call('POST', `/courses/${x.web}/certificate`, { token: learner })).error.code, 'NOT_ELIGIBLE');
});

test('concurrent starts share one attempt', async () => {
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner })));
  assert.equal(new Set(results.map((r) => r.data.id)).size, 1);
  assert.ok(!JSON.stringify(results[0].data).includes('"correct"'), 'answer key must never reach the learner');
});

test('score tampering is rejected and repeat submission does not re-grade', async () => {
  const attempt = (await api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner })).data;
  const tampered = await api.call('POST', `/attempts/${attempt.id}/submit`, { token: learner, body: { answers: {}, score: 100, passed: true } });
  assert.equal(tampered.status, 400);
  assert.equal((await api.call('POST', `/attempts/${attempt.id}/submit`, { token: other, body: { answers: right } })).status, 404);
  const first = await api.call('POST', `/attempts/${attempt.id}/submit`, { token: learner, body: { answers: { q1: ['a'] } } });
  const replay = await api.call('POST', `/attempts/${attempt.id}/submit`, { token: learner, body: { answers: right } });
  assert.equal(first.data.percent, 0);
  assert.deepEqual(replay.data, first.data);
});

test('an expired attempt is persisted as expired and still counts', async () => {
  const attempt = (await api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner })).data;
  await db.query("UPDATE attempts SET expires_at = now() - interval '1 minute' WHERE id=$1", [attempt.id]);
  const res = await api.call('POST', `/attempts/${attempt.id}/submit`, { token: learner, body: { answers: right } });
  assert.equal(res.error.code, 'ATTEMPT_EXPIRED');
  assert.equal((await db.query('SELECT status FROM attempts WHERE id=$1', [attempt.id]))[0].status, 'expired');
});

test('the attempt limit holds', async () => {
  const third = (await api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner })).data;
  assert.equal(third.attempt_no, 3);
  assert.equal((await api.call('POST', `/attempts/${third.id}/submit`, { token: learner, body: { answers: right } })).data.percent, 100);
  assert.equal((await api.call('POST', `/assessments/${x.quiz}/attempts`, { token: learner })).error.code, 'ATTEMPT_LIMIT_REACHED');
});

test('duplicate submissions: same key replays, reused key with new content conflicts', async () => {
  const path = `/assignments/${x.assignment}/submissions`;
  const send = (body: string, key: string) => api.call('POST', path, { token: learner, body: { body }, headers: { 'idempotency-key': key } });
  const both = await Promise.all([send('My API design', 'key-aaaaaaaa'), send('My API design', 'key-aaaaaaaa')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
  assert.equal(both[0].data.id, both[1].data.id);
  assert.equal((await send('Changed', 'key-aaaaaaaa')).error.code, 'IDEMPOTENCY_KEY_REUSED');
  assert.equal((await send('Another', 'key-bbbbbbbb')).error.code, 'AWAITING_GRADE');
  assert.equal((await api.call('POST', path, { token: learner, body: { body: 'x' } })).status, 400);
});

test('grading: authorization, validation, return, resubmission, conflicts and certificate issue', async () => {
  const queue = (await api.call('GET', '/grading/submissions', { token: assessor })).data;
  const item = queue.find((s: any) => s.learner === 'Lina Learner');
  const scores = (points: (max: number) => number) => item.rubric.map((c: any) => ({ criterionId: c.id, points: points(c.max_points) }));
  const grade = (token: string, id: number, body: object) => api.call('PUT', `/submissions/${id}/grade`, { token, body: { feedback: 'Feedback', action: 'grade', expectedVersion: 0, ...body } });
  assert.equal((await grade(author, item.id, { scores: scores((m) => m) })).status, 403);
  assert.equal((await grade(assessor, item.id, { scores: scores((m) => m + 1) })).status, 400);
  assert.equal((await grade(assessor, item.id, { scores: scores((m) => m).slice(1) })).status, 400);
  assert.equal((await grade(assessor, item.id, { scores: scores(() => 0), action: 'return' })).status, 200);

  const again = await api.call('POST', `/assignments/${x.assignment}/submissions`, { token: learner, body: { body: 'Revision 2' }, headers: { 'idempotency-key': 'key-cccccccc' } });
  assert.equal(again.data.revision, 2);
  assert.equal((await grade(assessor, item.id, { scores: scores((m) => m), expectedVersion: 1 })).error.code, 'SUPERSEDED');
  const race = await Promise.all([grade(assessor, again.data.id, { scores: scores((m) => m) }), grade(instructor, again.data.id, { scores: scores((m) => m) })]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);

  const certs = (await api.call('GET', '/certificates', { token: learner })).data;
  assert.equal(certs.length, 1);
  await api.call('POST', `/courses/${x.web}/certificate`, { token: learner });
  assert.equal((await api.call('GET', '/certificates', { token: learner })).data.length, 1, 'claiming again must not duplicate');
  assert.equal((await api.call('GET', `/certificates/verify/${certs[0].serial}`)).data.valid, true);
  assert.equal((await api.call('POST', `/courses/${x.advanced}/enroll`, { token: learner })).status, 201);
});

test('stale course edits are rejected', async () => {
  const course = (await api.call('GET', `/manage/courses/${x.web}`, { token: author })).data.course;
  const body = { title: course.title, description: 'Edited', category: course.category, level: course.level, priceCents: 0, sequential: true, expectedVersion: course.version };
  assert.equal((await api.call('PUT', `/courses/${x.web}`, { token: author, body })).status, 200);
  assert.equal((await api.call('PUT', `/courses/${x.web}`, { token: author, body })).error.code, 'VERSION_CONFLICT');
});

test('lesson updates are authorised and recorded in history', async () => {
  const body = { title: 'Requests and responses (revised)', content: 'New notes', durationMin: 7, isRequired: true };
  assert.equal((await api.call('PUT', `/lessons/${x.lessons[0]}`, { token: learner, body })).status, 403);
  assert.equal((await api.call('PUT', `/lessons/${x.lessons[0]}`, { token: assessor, body })).status, 403);
  assert.equal((await api.call('PUT', `/lessons/${x.lessons[0]}`, { token: author, body })).data.title, body.title);
  const view = (await api.call('GET', `/manage/courses/${x.web}`, { token: author })).data;
  assert.equal(view.history[0].action, 'lesson.updated');
});

test('prerequisites can be set, but never in a cycle or on itself', async () => {
  const set = (courseId: number, prerequisiteIds: number[], token = instructor) => api.call('PUT', `/courses/${courseId}/prerequisites`, { token, body: { prerequisiteIds } });
  assert.equal((await set(x.web, [x.advanced], author)).status, 403);
  assert.equal((await set(x.web, [x.web])).status, 400);
  assert.equal((await set(x.web, [x.advanced])).error.code, 'PREREQUISITE_CYCLE'); // advanced already requires web
  assert.equal((await set(x.web, [x.paid])).status, 200);
  assert.equal((await set(x.paid, [x.advanced])).error.code, 'PREREQUISITE_CYCLE'); // paid -> advanced -> web -> paid
  assert.equal((await set(x.web, [])).status, 200);
});
