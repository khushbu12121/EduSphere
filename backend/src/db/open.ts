import type { Db } from './types.ts';

/** DB_ADAPTER lets tests or tools swap in another module exporting createDb(url). Default: node-postgres. */
export async function openDb(url: string): Promise<Db> {
  const mod = await import(process.env.DB_ADAPTER || './pool.ts');
  return mod.createDb(url);
}
