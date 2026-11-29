// Thin Express adapter. All behaviour lives in dispatch() and the services.
import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import type { Db } from '../db/types.ts';
import { dispatch } from './dispatch.ts';
import { openApiDocument } from './openapi.ts';
import { memoryCounter, type Counter } from './rateLimit.ts';
import { routes } from './routes.ts';

export function createApp(db: Db, counter: Counter = memoryCounter()) {
  const app = express();
  const metrics = { requests: 0, errors5xx: 0, totalMs: 0 };
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));

  app.use((req, res, next) => {
    const incoming = req.get('x-request-id');
    const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.locals.requestId = requestId;
    res.set('x-request-id', requestId);
    const started = Date.now();
    res.on('finish', () => {
      const ms = Date.now() - started;
      metrics.requests++; metrics.totalMs += ms;
      if (res.statusCode >= 500) metrics.errors5xx++;
      // The path is logged without the query string so signed tokens never reach the logs.
      if (process.env.NODE_ENV !== 'test') console.log(JSON.stringify({ level: 'info', requestId, method: req.method, path: req.path, status: res.statusCode, ms }));
    });
    next();
  });

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (_req, res) => {
    try { await db.query('SELECT 1'); res.json({ status: 'ready' }); } catch { res.status(503).json({ status: 'unavailable' }); }
  });
  app.get('/metrics', (_req, res) => res.type('text/plain').send(
    `edusphere_requests_total ${metrics.requests}\nedusphere_errors_5xx_total ${metrics.errors5xx}\nedusphere_request_duration_ms_sum ${metrics.totalMs}\n`));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument()));
  app.get('/api/openapi.json', (_req, res) => res.json(openApiDocument()));

  app.use(helmet());
  app.use(express.json({ limit: '3mb', verify: (req: any, _res, buffer) => { req.rawBody = buffer.toString('utf8'); } }));

  const api = express.Router();
  // Static paths are registered before parameterised ones so /files/download is not captured by /:id routes.
  const ordered = [...routes].sort((a, b) => Number(a.path.includes(':')) - Number(b.path.includes(':')));
  for (const route of ordered) {
    api[route.method](route.path, async (req, res, next) => {
      try {
        if (route.rateLimit && (await counter.hit(`${req.ip}:${route.path}`, 60)) > route.rateLimit) {
          res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a minute.', requestId: res.locals.requestId } });
          return;
        }
        const reply = await dispatch(db, route, {
          params: req.params as Record<string, string>, query: req.query, body: req.body, rawBody: (req as any).rawBody ?? '',
          headers: req.headers, requestId: res.locals.requestId,
        });
        res.status(reply.status).set(reply.headers);
        if (reply.raw) res.send(reply.body); else res.json(reply.body);
      } catch (error) { next(error); }
    });
  }
  app.use('/api/v1', api);

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId: res.locals.requestId } }));
  // Body-parser and unexpected errors: never leak a stack trace.
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
    if (status === 500) console.error(JSON.stringify({ level: 'error', requestId: res.locals.requestId, error: error.message }));
    res.status(status).json({ error: { code: status === 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST', message: status === 500 ? 'Something went wrong' : 'Invalid request body', requestId: res.locals.requestId } });
  });
  return app;
}
