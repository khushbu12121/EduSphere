const production = process.env.NODE_ENV === 'production';

function secret(name: string): string {
  const value = process.env[name];
  if (value && (!production || (value.length >= 32 && !value.startsWith('change-me')))) return value;
  if (production) throw new Error(`${name} must be set to a random value of at least 32 characters`);
  return `dev-only-${name}`;
}

export const config = {
  production,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://edusphere:edusphere@localhost:5432/edusphere',
  redisUrl: process.env.REDIS_URL ?? '',
  jwtSecret: secret('JWT_SECRET'),
  signingSecret: secret('SIGNING_SECRET'),
  paymentWebhookSecret: secret('PAYMENT_WEBHOOK_SECRET'),
  serviceToken: secret('SERVICE_TOKEN'),
  analyticsUrl: process.env.ANALYTICS_URL ?? 'http://localhost:8000',
  storageDir: process.env.STORAGE_DIR ?? './storage',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  accessTtl: 15 * 60,
  refreshTtl: 7 * 24 * 3600,
  submitGraceSeconds: 15,
};
