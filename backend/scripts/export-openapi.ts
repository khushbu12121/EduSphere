import { writeFileSync } from 'node:fs';
import { openApiDocument } from '../src/http/openapi.ts';
import { routes } from '../src/http/routes.ts';

const doc = openApiDocument();
writeFileSync(new URL('../../docs/openapi.json', import.meta.url), JSON.stringify(doc, null, 2));

const folders = new Map<string, any[]>();
for (const route of routes) {
  const body = (doc.paths[route.path.replace(/:(\w+)/g, '{$1}')][route.method] as any).requestBody?.content['application/json'].example;
  const item = {
    name: route.summary,
    request: {
      method: route.method.toUpperCase(),
      url: `{{baseUrl}}${route.path.replace(':id', '1').replace(':serial', '{{serial}}')}`,
      ...(route.auth === 'public' ? { auth: { type: 'noauth' } } : {}),
      header: [{ key: 'Content-Type', value: 'application/json' }, ...(route.path.endsWith('/submissions') && route.method === 'post' ? [{ key: 'Idempotency-Key', value: '{{$guid}}' }] : [])],
      ...(body ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2) } } : {}),
    },
  };
  folders.set(route.tag, [...(folders.get(route.tag) ?? []), item]);
}
writeFileSync(new URL('../../docs/postman_collection.json', import.meta.url), JSON.stringify({
  info: { name: 'EduSphere API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}' }] },
  variable: [{ key: 'baseUrl', value: 'http://localhost:4000/api/v1' }, { key: 'accessToken', value: '' }, { key: 'serial', value: '' }],
  item: [...folders].map(([name, item]) => ({ name, item })),
}, null, 2));
console.log(`Exported ${routes.length} operations`);
