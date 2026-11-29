// OpenAPI 3.1 document generated from the route table and its zod schemas.
import { z } from 'zod/v4';
import { routes } from './routes.ts';

const jsonSchema = (schema: any) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as any;
  return rest;
};

const examples: Record<string, unknown> = {
  'post /auth/login': { email: 'learner@edusphere.test', password: 'Demo@12345' },
  'put /lessons/:id/progress': { positionSeconds: 120, completed: true },
  'post /attempts/:id/submit': { answers: { q1: ['b'], q2: ['a', 'c'] } },
  'post /assignments/:id/submissions': { body: 'My solution and design notes.' },
  'put /submissions/:id/grade': { scores: [{ criterionId: 1, points: 8 }], feedback: 'Clear and correct.', action: 'grade', expectedVersion: 0 },
  'post /assessments/:id/reevaluate': { reason: 'Corrected the answer key for q2' },
};

export function openApiDocument() {
  const paths: Record<string, any> = {};
  for (const route of routes) {
    const path = route.path.replace(/:(\w+)/g, '{$1}');
    const parameters: any[] = [...route.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: m[1] === 'id' ? 'integer' : 'string' } }));
    if (route.query) {
      const q = jsonSchema(route.query);
      for (const [name, schema] of Object.entries(q.properties ?? {})) parameters.push({ name, in: 'query', required: (q.required ?? []).includes(name) && (schema as any).default === undefined, schema });
    }
    if (route.path.endsWith('/submissions') && route.method === 'post') parameters.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } });
    if (route.path === '/payments/webhook') parameters.push({ name: 'x-signature', in: 'header', required: true, schema: { type: 'string' } });
    (paths[path] ??= {})[route.method] = {
      tags: [route.tag], summary: route.summary,
      description: Array.isArray(route.auth) ? `Roles: ${route.auth.join(', ')}. Resource-level ownership is also enforced.` : route.auth === 'any' ? 'Any signed-in user.' : 'No bearer token required.',
      security: route.auth === 'public' ? [] : [{ bearer: [] }],
      parameters,
      ...(route.body ? { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(route.body), example: examples[`${route.method} ${route.path}`] } } } } : {}),
      responses: {
        '2XX': { description: 'Success: { data, meta: { requestId } }' },
        '4XX': { description: 'Safe error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'EduSphere API', version: '1.0.0', description: 'Learning management, authoring and assessment API.' },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: { Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {}, requestId: { type: 'string' } } } } } },
    },
    paths,
  };
}
