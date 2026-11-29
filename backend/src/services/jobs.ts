// Outbox worker. SKIP LOCKED allows several workers; job_id uniqueness makes delivery retry-safe.
import { one, type Db, type Queryable } from '../db/types.ts';

export const MAX_JOB_ATTEMPTS = 5;
export type Mailer = (q: Queryable, job: { id: number; to: string; subject: string; body: string }) => Promise<void>;

export const sandboxMailer: Mailer = async (q, job) => {
  await q.query('INSERT INTO sandbox_emails (job_id, to_email, subject, body) VALUES ($1,$2,$3,$4) ON CONFLICT (job_id) DO NOTHING',
    [job.id, job.to, job.subject, job.body]);
};

/** Processes at most one due job. Returns false when the queue is empty. */
export async function processNextJob(db: Db, mailer: Mailer = sandboxMailer): Promise<boolean> {
  let claimedId: number | null = null;
  try {
    return await db.tx(async (q) => {
      const job = await one(q, "SELECT * FROM outbox_jobs WHERE status = 'pending' AND run_after <= now() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED");
      if (!job) return false;
      claimedId = job.id;
      const user = await one(q, 'SELECT email FROM users WHERE id = $1', [job.payload.userId]);
      if (!user) throw new Error('Recipient not found');
      await mailer(q, { id: job.id, to: user.email, subject: job.payload.subject, body: job.payload.body });
      await q.query("UPDATE outbox_jobs SET status = 'done', attempts = attempts + 1, last_error = NULL WHERE id = $1", [job.id]);
      return true;
    });
  } catch (error) {
    if (claimedId === null) throw error;
    // Exponential backoff; after the last attempt the job is parked as 'failed' for an admin to retry.
    await db.query(`UPDATE outbox_jobs SET attempts = attempts + 1, last_error = $2,
      status = CASE WHEN attempts + 1 >= $3 THEN 'failed' ELSE 'pending' END,
      run_after = now() + make_interval(secs => power(2, attempts + 1)::int) WHERE id = $1`,
      [claimedId, String((error as Error).message).slice(0, 300), MAX_JOB_ATTEMPTS]);
    return true;
  }
}
