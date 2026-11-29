// Framework-independent request pipeline: authentication -> role check -> validation -> handler -> envelope.
import type { ZodType } from 'zod/v4';
import { config } from '../config.ts';
import { AppError, badRequest, forbidden, unauthorized } from '../lib/errors.ts';
import { verifyToken } from '../lib/security.ts';
import { userForSession } from '../services/auth.ts';
import type { Db } from '../db/types.ts';
import { Reply, type Route } from './routes.ts';

export interface Incoming {
  params: Record<string, string>; query: unknown; body: unknown; rawBody: string;
  headers: Record<string, string | string[] | undefined>; requestId: string;
}

function parse(schema: ZodType | undefined, value: unknown, part: string): unknown {
  if (!schema) return value;
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  throw badRequest(`Invalid request ${part}`, result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
}

export const parseCookies = (header = '') =>
  Object.fromEntries(header.split(';').map((p) => p.trim().split('=')).filter((p) => p.length === 2)) as Record<string, string>;

/** Maps known database errors to safe API errors. Anything else stays a generic 500. */
function translate(error: any): AppError | null {
  if (error instanceof AppError) return error;
  if (error?.code === '23505') return new AppError(409, 'DUPLICATE', 'This record already exists');
  if (error?.code === '23503') return new AppError(409, 'REFERENCE_CONFLICT', 'A referenced record does not exist or is still in use');
  if (error?.code === '40001' || error?.code === '40P01') return new AppError(409, 'RETRY', 'The request collided with another one. Please retry.');
  return null;
}

export async function dispatch(db: Db, route: Route, req: Incoming): Promise<Reply> {
  const header = (name: string) => {
    const v = req.headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  };
  try {
    let user: any;
    if (route.auth !== 'public') {
      const claims = verifyToken<{ aud: string; sub: number; sid: string }>(header('authorization')?.replace(/^Bearer /, '') ?? '', config.jwtSecret);
      if (!claims || claims.aud !== 'api') throw unauthorized();
      user = await userForSession(db, claims.sub, claims.sid);
      if (!user) throw unauthorized();
      if (route.auth !== 'any' && !route.auth.includes(user.role)) throw forbidden('Your role cannot perform this action');
    }
    const result = await route.handler({
      db, user, requestId: req.requestId, rawBody: req.rawBody, header,
      cookie: (name) => parseCookies(header('cookie'))[name],
      params: parse(route.params, req.params, 'path'),
      query: parse(route.query, req.query, 'query'),
      body: parse(route.body, req.body, 'body'),
    });
    const reply = result instanceof Reply ? result : new Reply(200, result);
    return reply.raw ? reply : new Reply(reply.status, { data: reply.body, meta: { requestId: req.requestId } }, reply.headers);
  } catch (error) {
    const known = translate(error);
    if (!known) console.error(JSON.stringify({ level: 'error', requestId: req.requestId, route: route.path, error: (error as Error).message }));
    const e = known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
    return new Reply(e.status, { error: { code: e.code, message: e.message, details: e.details, requestId: req.requestId } });
  }
}
