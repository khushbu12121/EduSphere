// Client for the stateless FastAPI service: service token, timeout, bounded retry, graceful degradation.
import { config } from '../config.ts';

export async function callAnalytics<T>(path: string, payload: unknown, requestId: string, attempts = 2): Promise<T | null> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(`${config.analyticsUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-service-token': config.serviceToken, 'x-request-id': requestId },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) return (await response.json()) as T;
      if (response.status < 500) break; // client errors will not succeed on retry
    } catch { /* network error or timeout: these calls are pure computations, so retrying is safe */ }
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
  }
  console.error(JSON.stringify({ level: 'warn', msg: 'analytics service unavailable', path, requestId }));
  return null;
}
