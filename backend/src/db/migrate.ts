import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';
import { openDb } from './open.ts';
import { one, type Db } from './types.ts';

const dir = process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL('../../../database/migrations', import.meta.url));

/** Applies each unapplied .sql file once, in order. An advisory lock stops two instances racing. */
export async function migrate(db: Db): Promise<string[]> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const applied: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.tx(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(727274)');
      if (await one(q, 'SELECT 1 FROM schema_migrations WHERE name = $1', [file])) return;
      for (const statement of splitSql(readFileSync(`${dir}/${file}`, 'utf8'))) await q.query(statement);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      applied.push(file);
    });
  }
  return applied;
}

/** Splits on semicolons that end a line, keeping $$-quoted function bodies intact. */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let buffer = '';
  let inBody = false;
  for (const line of sql.split('\n')) {
    if ((line.match(/\$\$/g)?.length ?? 0) % 2 === 1) inBody = !inBody;
    buffer += line + '\n';
    if (!inBody && /;\s*$/.test(line)) { out.push(buffer.trim()); buffer = ''; }
  }
  if (buffer.trim()) out.push(buffer.trim());
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await openDb(config.databaseUrl);
  console.log('Applied migrations:', (await migrate(db)).join(', ') || 'none (up to date)');
  await db.close();
}
