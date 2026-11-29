// Fixed-window rate limiter. Uses Redis when configured so limits are shared between instances;
// falls back to process memory (and keeps serving) if Redis is unavailable.
export interface Counter { hit(key: string, windowSeconds: number): Promise<number> }

export function memoryCounter(): Counter {
  const store = new Map<string, { n: number; until: number }>();
  return {
    async hit(key, windowSeconds) {
      const now = Date.now();
      if (store.size > 10000) for (const [k, v] of store) if (v.until < now) store.delete(k);
      const entry = store.get(key);
      if (!entry || entry.until < now) { store.set(key, { n: 1, until: now + windowSeconds * 1000 }); return 1; }
      return ++entry.n;
    },
  };
}

export async function createCounter(redisUrl: string): Promise<Counter & { close(): Promise<void> }> {
  const memory = memoryCounter();
  if (!redisUrl) return { ...memory, close: async () => {} };
  const { createClient } = await import('redis');
  const client = createClient({ url: redisUrl, disableOfflineQueue: true });
  client.on('error', (e: Error) => console.error(JSON.stringify({ level: 'warn', msg: 'redis error', error: e.message })));
  client.connect().catch(() => {});
  return {
    async hit(key, windowSeconds) {
      try {
        const n = await client.incr(`rl:${key}`);
        if (n === 1) await client.expire(`rl:${key}`, windowSeconds);
        return n;
      } catch {
        return memory.hit(key, windowSeconds);
      }
    },
    close: async () => { if (client.isOpen) await client.quit(); },
  };
}
