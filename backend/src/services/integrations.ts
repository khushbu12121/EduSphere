// SANDBOX integrations: video streaming, object storage, payments, email and calendar.
// Each sits behind a small function boundary so a real provider can replace it.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { hmac, randomToken, safeEqual, sha256, signToken, verifyToken } from '../lib/security.ts';
import { one, type Db } from '../db/types.ts';
import type { User } from './access.ts';
import { accessibleLesson, insertEnrollment } from './learning.ts';

const PLAYBACK_TTL = 300;
const FILE_TTL = 300;

/* ---------- Mock streaming provider ---------- */
export const playbackUrl = (userId: number, lessonId: number) =>
  `/api/v1/media/playback?token=${signToken({ aud: 'video', uid: userId, lessonId }, config.signingSecret, PLAYBACK_TTL)}`;

/** Access is re-checked at playback time, so a token cannot outlive the learner's permission. */
export async function resolvePlayback(db: Db, token: string) {
  const claims = verifyToken<{ aud: string; uid: number; lessonId: number }>(token, config.signingSecret);
  if (!claims || claims.aud !== 'video') throw new AppError(403, 'PLAYBACK_DENIED', 'This playback link is invalid or has expired');
  const user = await one<User>(db, 'SELECT id, role, name, email FROM users WHERE id = $1 AND is_active', [claims.uid]);
  if (!user) throw forbidden();
  const { lesson } = await accessibleLesson(db, user, claims.lessonId);
  return { provider: 'mock-stream', sandbox: true, videoRef: lesson.video_ref, title: lesson.title, durationSeconds: lesson.duration_min * 60 };
}

/* ---------- Object storage (local disk adapter) ---------- */
export const ALLOWED_MIME = ['application/pdf', 'text/plain', 'image/png', 'image/jpeg', 'application/zip'];
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAGIC: Record<string, number[]> = { 'application/pdf': [0x25, 0x50, 0x44, 0x46], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff], 'application/zip': [0x50, 0x4b] };

export async function storeFile(db: Db, user: User, input: { name: string; mime: string; base64: string }) {
  if (!ALLOWED_MIME.includes(input.mime)) throw badRequest('This file type is not allowed');
  const data = Buffer.from(input.base64, 'base64');
  if (!data.length || data.length > MAX_FILE_BYTES) throw badRequest('Files must be between 1 byte and 2 MB');
  if (MAGIC[input.mime] && !MAGIC[input.mime].every((byte, i) => data[i] === byte)) throw badRequest('File content does not match its declared type');
  const key = randomToken(24); // never derived from the user-supplied name
  await mkdir(config.storageDir, { recursive: true });
  await writeFile(join(config.storageDir, key), data, { flag: 'wx' });
  const row = await one(db, 'INSERT INTO files (owner_id, name, mime, size_bytes, sha256, storage_key) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, mime, size_bytes',
    [user.id, input.name.replace(/[^\w. -]/g, '_').slice(0, 120), input.mime, data.length, sha256(data), key]);
  return row!;
}

export const fileUrl = (fileId: number, userId: number) =>
  `/api/v1/files/download?token=${signToken({ aud: 'file', fileId, uid: userId }, config.signingSecret, FILE_TTL)}`;

export async function readSignedFile(db: Db, token: string) {
  const claims = verifyToken<{ aud: string; fileId: number }>(token, config.signingSecret);
  if (!claims || claims.aud !== 'file') throw new AppError(403, 'LINK_EXPIRED', 'This download link is invalid or has expired');
  const file = await one(db, 'SELECT * FROM files WHERE id = $1', [claims.fileId]);
  if (!file) throw notFound('File');
  try {
    return { file, data: await readFile(join(config.storageDir, file.storage_key)) };
  } catch {
    throw notFound('File content');
  }
}

/* ---------- Payment sandbox. No real money or card data. ---------- */
export async function createCheckout(db: Db, user: User, courseId: number) {
  const course = await one(db, "SELECT * FROM courses WHERE id = $1 AND status = 'published'", [courseId]);
  if (!course) throw notFound('Course');
  if (course.price_cents === 0) throw conflict('FREE_COURSE', 'This course is free');
  if (await one(db, "SELECT 1 FROM payments WHERE user_id = $1 AND course_id = $2 AND status = 'paid'", [user.id, courseId])) {
    throw conflict('ALREADY_PAID', 'This course is already paid for');
  }
  await db.query(`INSERT INTO payments (user_id, course_id, provider_ref, amount_cents) VALUES ($1,$2,$3,$4)
    ON CONFLICT (user_id, course_id) WHERE status = 'pending' DO NOTHING`, [user.id, courseId, `sandbox_${randomToken(12)}`, course.price_cents]);
  return one(db, "SELECT provider_ref, amount_cents, status FROM payments WHERE user_id = $1 AND course_id = $2 AND status = 'pending'", [user.id, courseId]);
}

export interface PaymentEvent { eventId: string; providerRef: string; status: 'paid' | 'failed'; amountCents: number }

/** Verifies the HMAC over the raw body, then processes each event id exactly once. */
export async function handlePaymentWebhook(db: Db, rawBody: string, signature: string) {
  if (!safeEqual(signature, hmac(config.paymentWebhookSecret, rawBody))) throw new AppError(401, 'BAD_SIGNATURE', 'Invalid webhook signature');
  let event: PaymentEvent;
  try { event = JSON.parse(rawBody); } catch { throw badRequest('Invalid JSON'); }
  if (!event?.eventId || !event.providerRef || !['paid', 'failed'].includes(event.status)) throw badRequest('Invalid payment event');
  return db.tx(async (q) => {
    const fresh = await q.query('INSERT INTO payment_events (event_id, provider_ref) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING event_id', [event.eventId, event.providerRef]);
    if (!fresh.length) return { duplicate: true };
    const payment = await one(q, 'SELECT p.*, c.title FROM payments p JOIN courses c ON c.id = p.course_id WHERE provider_ref = $1 FOR UPDATE OF p', [event.providerRef]);
    if (!payment) throw notFound('Payment');
    if (event.amountCents !== payment.amount_cents) throw badRequest('Amount mismatch');
    if (payment.status !== 'pending') return { duplicate: false, ignored: true };
    await q.query('UPDATE payments SET status = $2 WHERE id = $1', [payment.id, event.status]);
    if (event.status === 'paid') await insertEnrollment(q, payment.user_id, payment.course_id, payment.title);
    return { duplicate: false, status: event.status };
  });
}

/** Demo helper that plays the provider's role: signs an event and delivers it to the webhook handler. */
export async function simulatePayment(db: Db, user: User, providerRef: string, status: 'paid' | 'failed') {
  const payment = await one(db, 'SELECT * FROM payments WHERE provider_ref = $1 AND user_id = $2', [providerRef, user.id]);
  if (!payment) throw notFound('Payment');
  const raw = JSON.stringify({ eventId: `evt_${providerRef}_${status}`, providerRef, status, amountCents: payment.amount_cents });
  return handlePaymentWebhook(db, raw, hmac(config.paymentWebhookSecret, raw));
}

/* ---------- Calendar sandbox: standard .ics export of deadlines ---------- */
export async function deadlineCalendar(db: Db, userId: number) {
  const rows = await db.query(`
    SELECT 'assessment-' || a.id AS uid, a.title, a.due_at FROM assessments a JOIN enrollments e ON e.course_id = a.course_id WHERE e.user_id = $1 AND a.due_at IS NOT NULL
    UNION ALL
    SELECT 'assignment-' || a.id, a.title, a.due_at FROM assignments a JOIN enrollments e ON e.course_id = a.course_id WHERE e.user_id = $1 AND a.due_at IS NOT NULL
    ORDER BY due_at`, [userId]);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const text = (s: string) => s.replace(/([\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EduSphere//Sandbox//EN',
    ...rows.flatMap((r) => ['BEGIN:VEVENT', `UID:${r.uid}@edusphere.local`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(r.due_at)}`, `SUMMARY:${text(`Due: ${r.title}`)}`, 'END:VEVENT']),
    'END:VCALENDAR', ''].join('\r\n');
}
