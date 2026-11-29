import type { Queryable } from '../db/types.ts';

/** In-app notification plus an email job, written in the caller's transaction. Safe to repeat. */
export async function notify(q: Queryable, userId: number, dedupeKey: string, title: string, body: string, link: string | null = null) {
  const inserted = await q.query(
    'INSERT INTO notifications (user_id, title, body, link, dedupe_key) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id',
    [userId, title, body, link, dedupeKey],
  );
  if (inserted.length) {
    await q.query("INSERT INTO outbox_jobs (type, payload, dedupe_key) VALUES ('email', $1::jsonb, $2) ON CONFLICT (dedupe_key) DO NOTHING",
      [JSON.stringify({ userId, subject: title, body }), `email:${dedupeKey}`]);
  }
}

export const audit = (q: Queryable, actorId: number | null, action: string, entity: string, entityId: number, details: object = {}) =>
  q.query('INSERT INTO audit_log (actor_id, action, entity, entity_id, details) VALUES ($1,$2,$3,$4,$5::jsonb)',
    [actorId, action, entity, entityId, JSON.stringify(details)]);

export const courseChange = (q: Queryable, courseId: number, actorId: number, action: string, details: object = {}) =>
  q.query('INSERT INTO course_changes (course_id, actor_id, action, details) VALUES ($1,$2,$3,$4::jsonb)',
    [courseId, actorId, action, JSON.stringify(details)]);

export const learningEvent = (q: Queryable, userId: number, courseId: number, type: string) =>
  q.query('INSERT INTO learning_events (user_id, course_id, type) VALUES ($1,$2,$3)', [userId, courseId, type]);
