// HTTP-layer tests for the Express adapter (Supertest). These need no database.
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/http/app.ts';

const db: any = { query: async () => [], tx: async (fn: any) => fn(db), close: async () => {} };
const app = createApp(db);

describe('express adapter', () => {
  it('serves health and readiness with a request id', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    await request(app).get('/ready').expect(200);
  });
  it('rejects anonymous access with the error envelope', async () => {
    const res = await request(app).get('/api/v1/courses').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.requestId).toBeTruthy();
  });
  it('handles malformed JSON without leaking a stack trace', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('content-type', 'application/json').send('{bad').expect(400);
    expect(JSON.stringify(res.body)).not.toContain('at ');
  });
  it('validates input', async () => {
    await request(app).post('/api/v1/auth/login').send({ email: 'x' }).expect(400);
  });
  it('rate limits repeated sign-in attempts', async () => {
    const limited = createApp(db);
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await request(limited).post('/api/v1/auth/login').send({})).status;
    expect(last).toBe(429);
  });
  it('publishes the OpenAPI document and returns JSON 404s', async () => {
    expect((await request(app).get('/api/openapi.json').expect(200)).body.openapi).toBe('3.1.0');
    expect((await request(app).get('/nope').expect(404)).body.error.code).toBe('NOT_FOUND');
  });
});
