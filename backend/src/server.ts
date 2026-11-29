import { config } from './config.ts';
import { openDb } from './db/open.ts';
import { createApp } from './http/app.ts';
import { createCounter } from './http/rateLimit.ts';

const db = await openDb(config.databaseUrl);
const counter = await createCounter(config.redisUrl);
const server = createApp(db, counter).listen(config.port, () => console.log(JSON.stringify({ level: 'info', msg: `API listening on ${config.port}` })));

function shutdown() {
  server.close(async () => { await counter.close(); await db.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
