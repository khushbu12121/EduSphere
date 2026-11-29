export type Row = Record<string, any>;

export interface Queryable {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  /** Runs fn inside BEGIN/COMMIT on one connection; rolls back if it throws. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export async function one<T extends Row = Row>(q: Queryable, text: string, params?: unknown[]): Promise<T | undefined> {
  return (await q.query<T>(text, params))[0];
}
