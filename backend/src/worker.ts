import { config } from './config.ts';
import { openDb } from './db/open.ts';
import { processNextJob } from './services/jobs.ts';

const db = await openDb(config.databaseUrl);
let running = true;
process.on('SIGTERM', () => { running = false; });
process.on('SIGINT', () => { running = false; });
console.log(JSON.stringify({ level: 'info', msg: 'worker started' }));

while (running) {
  try {
    if (!(await processNextJob(db))) await new Promise((r) => setTimeout(r, 2000));
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', msg: 'worker loop error', error: (error as Error).message }));
    await new Promise((r) => setTimeout(r, 5000));
  }
}
await db.close();
