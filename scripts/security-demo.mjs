// Capstone challenge demo: a signed-in learner attacks the API directly. Every attack must be refused.
//   API_URL=http://localhost:4000/api/v1 node scripts/security-demo.mjs     (uses seeded demo data)
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1';
let token;
async function call(method, path, body, headers = {}) {
  const res = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
let failures = 0;
function expect(label, res, ...statuses) {
  const ok = statuses.includes(res.status);
  if (!ok) failures++;
  console.log(`${ok ? 'BLOCKED ' : 'ALLOWED!'} ${label} -> HTTP ${res.status} ${res.json.error?.code ?? ''}`);
}

token = (await call('POST', '/auth/login', { email: 'student3@edusphere.test', password: 'Demo@12345' })).json.data.accessToken;
const courses = (await call('GET', '/courses?pageSize=50')).json.data.items;
const web = courses.find((c) => c.title === 'Full-Stack Web Foundations');
const advanced = courses.find((c) => c.title === 'Advanced API Reliability');
const course = (await call('GET', `/courses/${web.id}`)).json.data;
const lessons = course.topics.flatMap((t) => t.lessons);
const locked = lessons.findLast((l) => l.locked);
if (!locked) throw new Error('student3 has no locked lesson; run this on freshly seeded data');

expect('open a locked lesson', await call('GET', `/lessons/${locked.id}`), 403);
expect('mark a locked lesson complete', await call('PUT', `/lessons/${locked.id}/progress`, { positionSeconds: 1, completed: true }), 403);
expect('enrol past a prerequisite', await call('POST', `/courses/${advanced.id}/enroll`), 409);
expect('start a quiz before its topic is done', await call('POST', `/assessments/${course.assessments[0].id}/attempts`), 409);
expect('send my own score with a submission', await call('POST', '/attempts/1/submit', { answers: {}, score: 100, passed: true }), 400);
expect("submit someone else's attempt", await call('POST', '/attempts/1/submit', { answers: {} }), 404);
expect('grade a submission as a learner', await call('PUT', '/submissions/1/grade', { scores: [{ criterionId: 1, points: 10 }], feedback: 'me', action: 'grade', expectedVersion: 0 }), 403);
expect('read the answer key', await call('GET', `/assessments/${course.assessments[0].id}/edit`), 403);
expect('claim a certificate without finishing', await call('POST', `/courses/${web.id}/certificate`), 409);
expect('make myself admin', await call('PUT', '/admin/users/1', { role: 'admin', isActive: true }), 403);
expect('forge a payment webhook', await call('POST', '/payments/webhook', { eventId: 'x', providerRef: 'y', status: 'paid', amountCents: 1 }, { 'x-signature': 'forged' }), 401);

console.log(failures ? `${failures} attack(s) succeeded` : 'All attacks were refused by the server.');
process.exit(failures ? 1 : 0);
