// Integration helpers. Each test file gets a fresh, migrated and seeded PostgreSQL database.
import assert from 'node:assert/strict';
import { openDb } from '../src/db/open.ts';
import { migrate } from '../src/db/migrate.ts';
import { seed, DEMO_PASSWORD } from '../src/db/seed.ts';
import { dispatch } from '../src/http/dispatch.ts';
import { routes } from '../src/http/routes.ts';
import type { Db } from '../src/db/types.ts';

const base = process.env.TEST_DATABASE_URL ?? 'postgres://edusphere:edusphere@localhost:5432/edusphere';

export async function freshDb(name: string): Promise<Db> {
  const admin = await openDb(base);
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.close();
  const url = new URL(base);
  url.pathname = `/${name}`;
  const db = await openDb(url.toString());
  await migrate(db);
  await seed(db);
  return db;
}

export function client(db: Db) {
  async function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) {
    const url = new URL(path, 'http://local');
    const candidates = routes.filter((r) => r.method === method.toLowerCase()).sort((a, b) => Number(a.path.includes(':')) - Number(b.path.includes(':')));
    for (const route of candidates) {
      const match = url.pathname.match(new RegExp(`^${route.path.replace(/\./g, '\\.').replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`));
      if (!match) continue;
      const reply = await dispatch(db, route, {
        params: { ...match.groups }, query: Object.fromEntries(url.searchParams), body: opts.body, rawBody: opts.raw ?? JSON.stringify(opts.body ?? {}),
        headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers }, requestId: 'test-request',
      });
      const body = reply.body as any;
      return { status: reply.status, data: reply.raw ? body : body.data, error: reply.raw ? undefined : body.error, headers: reply.headers };
    }
    throw new Error(`No route for ${method} ${path}`);
  }
  async function login(handle: string) {
    const res = await call('POST', '/auth/login', { body: { email: `${handle}@edusphere.test`, password: DEMO_PASSWORD } });
    assert.equal(res.status, 200);
    return { token: res.data.accessToken as string, cookie: res.headers['set-cookie'].split(';')[0] };
  }
  return { call, login };
}

export async function ids(db: Db) {
  const course = async (title: string) => (await db.query<{ id: number }>('SELECT id FROM courses WHERE title=$1', [title]))[0].id;
  const web = await course('Full-Stack Web Foundations');
  return {
    web, advanced: await course('Advanced API Reliability'), paid: await course('Data Storytelling (Paid)'),
    lessons: (await db.query<{ id: number }>('SELECT l.id FROM lessons l JOIN topics t ON t.id=l.topic_id WHERE t.course_id=$1 ORDER BY t.position, l.position', [web])).map((r) => r.id),
    quiz: (await db.query<{ id: number }>('SELECT id FROM assessments WHERE course_id=$1', [web]))[0].id,
    assignment: (await db.query<{ id: number }>('SELECT id FROM assignments WHERE course_id=$1', [web]))[0].id,
  };
}
