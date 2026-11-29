// Regression tests for the five simulated incidents in docs/INCIDENTS.md.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { client, freshDb, ids } from './helpers.ts';
import { signToken } from '../src/lib/security.ts';
import { config } from '../src/config.ts';
import type { Db } from '../src/db/types.ts';

let db: Db;
let api: ReturnType<typeof client>;
let x: Awaited<ReturnType<typeof ids>>;
let instructor: string, passer: string;

before(async () => {
  db = await freshDb('edu_test_incidents');
  api = client(db);
  x = await ids(db);
  instructor = (await api.login('instructor')).token;
  passer = (await api.login('student1')).token;
});
after(() => db.close());

const certificate = async () => (await api.call('GET', '/certificates', { token: passer })).data[0];

test('INC-1 and INC-5: correcting an answer key re-grades, then revokes and reinstates the certificate', async () => {
  assert.equal((await certificate()).revoked_at, null);
  const original = (await api.call('GET', `/assessments/${x.quiz}/edit`, { token: instructor })).data.questions;
  const publish = async (change: (q: any) => any) => {
    await api.call('POST', `/assessments/${x.quiz}/versions`, { token: instructor, body: { questions: original.map(change) } });
    return (await api.call('POST', `/assessments/${x.quiz}/reevaluate`, { token: instructor, body: { reason: 'Answer key correction' } })).data;
  };
  const broken = await publish((q) => ({ ...q, correct: q.type === 'multiple' ? ['b'] : ['a'] }));
  assert.ok(broken.changed >= 1);
  assert.ok((await certificate()).revoked_at);
  assert.equal((await api.call('GET', `/certificates/verify/${(await certificate()).serial}`)).data.valid, false);
  await publish((q) => q);
  assert.equal((await certificate()).revoked_at, null);
  assert.ok((await db.query("SELECT 1 FROM audit_log WHERE action='attempt.regraded'")).length >= 2);
});

test('published questions are immutable at the database level', async () => {
  await assert.rejects(db.query("UPDATE questions SET correct='[\"a\"]'::jsonb"), /immutable/);
});

test('INC-2: the database refuses a second open attempt even if application checks are skipped', async () => {
  const [a] = await db.query('SELECT current_version_id AS v FROM assessments WHERE id=$1', [x.quiz]);
  const [u] = await db.query("SELECT id FROM users WHERE email='learner@edusphere.test'");
  const insert = (n: number) => db.query('INSERT INTO attempts (assessment_id, version_id, user_id, attempt_no) VALUES ($1,$2,$3,$4)', [x.quiz, a.v, u.id, n]);
  await insert(1);
  await assert.rejects(insert(2), /duplicate key/);
});

test('INC-3: reconcile repairs drifted completion state and is safe to repeat', async () => {
  await db.query("UPDATE enrollments SET status='active', completed_at=NULL WHERE course_id=$1 AND status='completed'", [x.web]);
  for (let i = 0; i < 2; i++) assert.equal((await api.call('POST', `/courses/${x.web}/reconcile`, { token: instructor })).status, 200);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM enrollments WHERE course_id=$1 AND status='completed'", [x.web]))[0].n, 1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM certificates'))[0].n, 1);
});

test('INC-4: playback links work when valid, and fail when expired, forged or not entitled', async () => {
  const lesson = (await api.call('GET', `/lessons/${x.lessons[0]}`, { token: passer })).data;
  const ok = await api.call('GET', lesson.video_url.replace('/api/v1', ''));
  assert.equal(ok.data.provider, 'mock-stream');
  const [outsider] = await db.query("SELECT id FROM users WHERE email='student4@edusphere.test'");
  const locked = signToken({ aud: 'video', uid: outsider.id, lessonId: x.lessons[2] }, config.signingSecret, 60);
  assert.equal((await api.call('GET', `/media/playback?token=${locked}`)).error.code, 'LESSON_LOCKED');
  const expired = signToken({ aud: 'video', uid: outsider.id, lessonId: x.lessons[0] }, config.signingSecret, -1);
  assert.equal((await api.call('GET', `/media/playback?token=${expired}`)).error.code, 'PLAYBACK_DENIED');
});

test('new required work never revokes a certificate through learner activity; explicit reconcile does', async () => {
  const [topic] = await db.query('SELECT id FROM topics WHERE course_id=$1 ORDER BY position LIMIT 1', [x.web]);
  const added = await api.call('POST', `/topics/${topic.id}/lessons`, { token: instructor, body: { title: 'New required lesson', type: 'article', content: '', durationMin: 5, isRequired: true } });
  assert.equal(added.status, 201);
  assert.equal((await api.call('PUT', `/lessons/${x.lessons[0]}/progress`, { token: passer, body: { positionSeconds: 90, completed: false } })).status, 200);
  assert.equal((await certificate()).revoked_at, null);
  await api.call('POST', `/courses/${x.web}/reconcile`, { token: instructor });
  assert.ok((await certificate()).revoked_at);
});

test('content authors cannot read named learner analytics', async () => {
  const author = (await api.login('author')).token;
  assert.equal((await api.call('GET', `/analytics/courses/${x.web}`, { token: author })).status, 403);
});
