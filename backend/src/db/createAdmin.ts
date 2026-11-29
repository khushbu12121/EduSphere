// Creates the first administrator on a production database. Reads ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME.
import { config } from '../config.ts';
import { hashPassword } from '../lib/security.ts';
import { register } from '../http/schemas.ts';
import { openDb } from './open.ts';

const input = register.safeParse({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME ?? 'Administrator' });
if (!input.success) {
  console.error('Set ADMIN_EMAIL to a valid address and ADMIN_PASSWORD to at least 10 characters.');
  process.exit(1);
}
const db = await openDb(config.databaseUrl);
const rows = await db.query(
  "INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,'admin') ON CONFLICT (lower(email)) DO NOTHING RETURNING id",
  [input.data.name, input.data.email.toLowerCase(), hashPassword(input.data.password)]);
console.log(rows.length ? 'Administrator created.' : 'That email already exists; nothing changed.');
await db.close();
