// Sessions, payment sandbox, object storage, job queue, admin and graceful degradation.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { client, freshDb, ids } from './helpers.ts';
import { config } from '../src/config.ts';
import { hmac } from '../src/lib/security.ts';
import { MAX_JOB_ATTEMPTS, processNextJob } from '../src/services/jobs.ts';
import { openApiDocument } from '../src/http/openapi.ts';
import { routes } from '../src/http/routes.ts';
import type { Db } from '../src/db/types.ts';

let db: Db;
let api: ReturnType<typeof client>;
let x: Awaited<ReturnType<typeof ids>>;

before(async () => {
  config.storageDir = mkdtempSync(join(tmpdir(), 'edu-'));
  config.analyticsUrl = 'http://127.0.0.1:1'; // nothing listens here
  db = await freshDb('edu_test_platform');
  api = client(db);
  x = await ids(db);
});
after(() => db.close());

test('bad password and unknown email give the same safe error', async () => {
  for (const email of ['learner@edusphere.test', 'nobody@edusphere.test']) {
    const res = await api.call('POST', '/auth/login', { body: { email, password: 'wrong' } });
    assert.equal(res.error.code, 'INVALID_CREDENTIALS');
  }
});

test('refresh tokens rotate, and reuse revokes the whole session', async () => {
  const session = await api.login('learner');
  const first = await api.call('POST', '/auth/refresh', { headers: { cookie: session.cookie } });
  assert.equal(first.status, 200);
  assert.equal((await api.call('POST', '/auth/refresh', { headers: { cookie: session.cookie } })).status, 401);
  assert.equal((await api.call('POST', '/auth/refresh', { headers: { cookie: first.headers['set-cookie'].split(';')[0] } })).status, 401);
  assert.equal((await api.call('GET', '/me', { token: first.data.accessToken })).status, 401);
});

test('logout revokes the access token immediately', async () => {
  const session = await api.login('learner');
  await api.call('POST', '/auth/logout', { headers: { cookie: session.cookie } });
  assert.equal((await api.call('GET', '/me', { token: session.token })).status, 401);
});

test('self-registration cannot choose a role', async () => {
  const res = await api.call('POST', '/auth/register', { body: { name: 'Eve', email: 'eve@edusphere.test', password: 'LongPassword1', role: 'admin' } });
  assert.equal(res.data.user.role, 'learner');
});

test('paid enrolment needs a signed, matching webhook; duplicates are ignored', async () => {
  const { token } = await api.login('learner');
  assert.equal((await api.call('POST', `/courses/${x.paid}/enroll`, { token })).status, 402);
  const pay = (await api.call('POST', `/courses/${x.paid}/checkout`, { token })).data;
  const event = { eventId: 'evt-1', providerRef: pay.provider_ref, status: 'paid', amountCents: pay.amount_cents };
  const send = (body: object, signature?: string) => {
    const raw = JSON.stringify(body);
    return api.call('POST', '/payments/webhook', { raw, headers: { 'x-signature': signature ?? hmac(config.paymentWebhookSecret, raw) } });
  };
  assert.equal((await send(event, 'forged')).error.code, 'BAD_SIGNATURE');
  assert.equal((await send({ ...event, eventId: 'evt-0', amountCents: 1 })).status, 400);
  const both = await Promise.all([send(event), send(event)]);
  assert.deepEqual(both.map((r) => r.data.duplicate).sort(), [false, true]);
  assert.equal((await db.query('SELECT 1 FROM enrollments WHERE course_id=$1', [x.paid])).length, 1);
});

test('storage validates type and content, and downloads need a signed link', async () => {
  const { token } = await api.login('learner');
  const upload = (mime: string, content: string) => api.call('POST', '/files', { token, body: { name: '../../etc/passwd', mime, base64: Buffer.from(content).toString('base64') } });
  assert.equal((await upload('text/html', '<script>')).status, 400);
  assert.equal((await upload('application/pdf', 'not a pdf')).status, 400);
  const ok = await upload('text/plain', 'my work');
  assert.equal(ok.status, 201);
  assert.ok(!ok.data.name.includes('/'));
  assert.equal((await api.call('GET', '/files/download?token=not-a-real-token')).error.code, 'LINK_EXPIRED');
});

test('jobs: delivery is recorded once; failures back off, park, and can be retried by an admin', async () => {
  while (await processNextJob(db)) { /* drain */ }
  assert.equal((await db.query("SELECT 1 FROM outbox_jobs WHERE status='pending'")).length, 0);
  await db.query(`INSERT INTO outbox_jobs (type, payload, dedupe_key) VALUES ('email', '{"userId":1,"subject":"s","body":"b"}'::jsonb, 'boom')`);
  for (let i = 0; i < MAX_JOB_ATTEMPTS; i++) {
    await db.query("UPDATE outbox_jobs SET run_after=now() WHERE dedupe_key='boom'");
    await processNextJob(db, async () => { throw new Error('provider down'); });
  }
  const [job] = await db.query("SELECT * FROM outbox_jobs WHERE dedupe_key='boom'");
  assert.equal(job.status, 'failed');
  const admin = (await api.login('admin')).token;
  assert.equal((await api.call('POST', `/admin/jobs/${job.id}/retry`, { token: admin })).status, 200);
  await processNextJob(db);
  assert.equal((await db.query('SELECT 1 FROM sandbox_emails WHERE job_id=$1', [job.id])).length, 1);
});

test('analytics degrades safely when the Python service is down', async () => {
  const token = (await api.login('instructor')).token;
  const res = await api.call('GET', `/analytics/courses/${x.web}`, { token });
  assert.equal(res.status, 200);
  assert.equal(res.data.available, false);
  assert.ok(res.data.summary.learners > 0);
  assert.equal((await api.call('POST', '/questions/import', { token, body: { csv: 'a,b' } })).status, 503);
});

test('dashboards and admin views load for each role', async () => {
  for (const handle of ['learner', 'instructor', 'author', 'assessor', 'admin']) {
    const { token } = await api.login(handle);
    assert.equal((await api.call('GET', '/dashboard', { token })).status, 200, handle);
  }
  const { token } = await api.login('admin');
  assert.equal((await api.call('GET', '/admin/operations', { token })).status, 200);
  assert.ok((await api.call('GET', '/admin/users?search=lina', { token })).data.total === 1);
  const learner = (await api.login('learner')).token;
  assert.equal((await api.call('GET', '/calendar.ics', { token: learner })).status, 200);
  assert.equal((await api.call('GET', '/notifications', { token: learner })).status, 200);
});

test('OpenAPI documents every route', () => {
  const doc = openApiDocument();
  const documented = Object.values(doc.paths).reduce((n: number, p: any) => n + Object.keys(p).length, 0);
  assert.equal(documented, routes.length);
});
