import pg from 'pg';
import type { Db, Queryable, Row } from './types.ts';

export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  pool.on('error', (err) => console.error(JSON.stringify({ level: 'error', msg: 'idle pg client error', error: err.message })));
  const wrap = (client: pg.Pool | pg.PoolClient): Queryable => ({
    async query<T extends Row = Row>(text: string, params?: unknown[]) {
      return (await client.query(text, params as any[])).rows as T[];
    },
  });
  return {
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

