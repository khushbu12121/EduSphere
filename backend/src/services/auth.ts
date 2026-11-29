import { config } from '../config.ts';
import { AppError, conflict, unauthorized } from '../lib/errors.ts';
import { hashPassword, randomToken, sha256, signToken, verifyPassword } from '../lib/security.ts';
import { one, type Db, type Queryable } from '../db/types.ts';
import type { User } from './access.ts';

const publicUser = (u: any): User => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const DUMMY_HASH = hashPassword('timing-equaliser');

async function issueSession(q: Queryable, user: any, familyId = randomToken(16)) {
  const refreshToken = randomToken();
  await q.query('INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)',
    [user.id, familyId, sha256(refreshToken), new Date(Date.now() + config.refreshTtl * 1000)]);
  return {
    user: publicUser(user), refreshToken,
    accessToken: signToken({ aud: 'api', sub: user.id, sid: familyId }, config.jwtSecret, config.accessTtl),
  };
}

export async function login(db: Db, email: string, password: string) {
  const user = await one(db, 'SELECT * FROM users WHERE lower(email) = lower($1)', [email]);
  const ok = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  return issueSession(db, user);
}

/** Self-registration always creates a learner; only an admin can grant other roles. */
export async function register(db: Db, input: { name: string; email: string; password: string }) {
  return db.tx(async (q) => {
    const row = await one(q, `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,'learner')
      ON CONFLICT (lower(email)) DO NOTHING RETURNING *`, [input.name, input.email.toLowerCase(), hashPassword(input.password)]);
    if (!row) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
    return issueSession(q, row);
  });
}

const revokeFamily = (q: Queryable, familyId: string) =>
  q.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [familyId]);

/** Rotates the refresh token. Presenting an already-used token revokes the whole session family. */
export async function refresh(db: Db, token: string | undefined) {
  if (!token) throw unauthorized();
  const session = await db.tx(async (q) => {
    const row = await one(q, 'SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE', [sha256(token)]);
    if (!row) return null;
    if (row.revoked_at) { await revokeFamily(q, row.family_id); return null; }
    const user = await one(q, 'SELECT * FROM users WHERE id = $1 AND is_active', [row.user_id]);
    if (!user || row.expires_at.getTime() < Date.now()) return null;
    await q.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [row.id]);
    return issueSession(q, user, row.family_id);
  });
  if (!session) throw unauthorized('Session expired. Please sign in again.');
  return session;
}

export async function logout(db: Db, token: string | undefined) {
  if (!token) return;
  const row = await one(db, 'SELECT family_id FROM refresh_tokens WHERE token_hash = $1', [sha256(token)]);
  if (row) await revokeFamily(db, row.family_id);
}

/** Role and active state come from the database on every request, and logout revokes access immediately. */
export async function userForSession(db: Db, userId: number, familyId: string): Promise<User | undefined> {
  return one<User>(db, `SELECT u.id, u.name, u.email, u.role FROM users u WHERE u.id = $1 AND u.is_active
    AND EXISTS (SELECT 1 FROM refresh_tokens r WHERE r.user_id = u.id AND r.family_id = $2 AND r.revoked_at IS NULL AND r.expires_at > now())`,
    [userId, familyId]);
}
