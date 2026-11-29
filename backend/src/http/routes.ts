// The single route table. It drives validation, role checks, the Express app and the OpenAPI document.
import type { ZodType } from 'zod/v4';
import type { Db } from '../db/types.ts';
import { one } from '../db/types.ts';
import { config } from '../config.ts';
import { AppError, badRequest, notFound } from '../lib/errors.ts';
import type { Role, User } from '../services/access.ts';
import * as auth from '../services/auth.ts';
import * as learning from '../services/learning.ts';
import * as authoring from '../services/authoring.ts';
import * as assessments from '../services/assessments.ts';
import * as assignments from '../services/assignments.ts';
import * as certificates from '../services/certificates.ts';
import * as integrations from '../services/integrations.ts';
import * as reporting from '../services/reporting.ts';
import { callAnalytics } from '../services/analyticsClient.ts';
import * as s from './schemas.ts';

export interface Ctx {
  db: Db; user: User; params: any; query: any; body: any; requestId: string;
  header(name: string): string | undefined; cookie(name: string): string | undefined; rawBody: string;
}
export class Reply {
  constructor(public status: number, public body: unknown, public headers: Record<string, string> = {}, public raw = false) {}
}
export interface Route {
  method: 'get' | 'post' | 'put' | 'delete';
  path: string; tag: string; summary: string;
  /** 'public' needs no token, 'any' needs any signed-in user, otherwise one of these roles. */
  auth: 'public' | 'any' | Role[];
  params?: ZodType; query?: ZodType; body?: ZodType;
  rateLimit?: number;
  handler(ctx: Ctx): Promise<unknown>;
}

const LEARN: Role[] = ['learner'];
const STAFF: Role[] = ['instructor', 'author', 'assessor', 'admin'];
const AUTHORS: Role[] = ['instructor', 'author', 'admin'];
const CREATORS: Role[] = ['instructor', 'admin'];
const GRADERS: Role[] = ['instructor', 'assessor', 'admin'];
const ADMIN: Role[] = ['admin'];

const cookie = (value: string, maxAge: number) =>
  `edu_refresh=${value}; HttpOnly; SameSite=Strict; Path=/api/v1/auth; Max-Age=${maxAge}${config.cookieSecure ? '; Secure' : ''}`;
const session = (x: { user: User; accessToken: string; refreshToken: string }, status = 200) =>
  new Reply(status, { user: x.user, accessToken: x.accessToken }, { 'set-cookie': cookie(x.refreshToken, config.refreshTtl) });

const r = (method: Route['method'], path: string, tag: string, summary: string, access: Route['auth'], handler: Route['handler'], extra: Partial<Route> = {}): Route =>
  ({ method, path, tag, summary, auth: access, handler, params: path.includes(':id') ? s.idParams : undefined, ...extra });

export const routes: Route[] = [
  r('post', '/auth/login', 'Auth', 'Sign in', 'public', async (c) => session(await auth.login(c.db, c.body.email, c.body.password)), { body: s.login, rateLimit: 20 }),
  r('post', '/auth/register', 'Auth', 'Register a learner', 'public', async (c) => session(await auth.register(c.db, c.body), 201), { body: s.register, rateLimit: 10 }),
  r('post', '/auth/refresh', 'Auth', 'Rotate the refresh cookie and get a new access token', 'public', async (c) => session(await auth.refresh(c.db, c.cookie('edu_refresh'))), { rateLimit: 120 }),
  r('post', '/auth/logout', 'Auth', 'Revoke the session', 'public', async (c) => {
    await auth.logout(c.db, c.cookie('edu_refresh'));
    return new Reply(200, { ok: true }, { 'set-cookie': cookie('', 0) });
  }),
  r('get', '/me', 'Auth', 'Current user', 'any', async (c) => c.user),
  r('get', '/dashboard', 'Reporting', 'Role-aware dashboard', 'any', async (c) => reporting.dashboard(c.db, c.user)),

  r('get', '/courses', 'Courses', 'Search the published catalog (paginated)', 'any', async (c) => learning.catalog(c.db, c.user, c.query), { query: s.catalogQuery }),
  r('get', '/courses/:id', 'Courses', 'Course with topic and lesson hierarchy', 'any', async (c) => learning.courseDetail(c.db, c.user, c.params.id)),
  r('post', '/courses/:id/enroll', 'Enrollment', 'Enrol (idempotent)', LEARN, async (c) => {
    const result = await learning.enroll(c.db, c.user, c.params.id);
    return new Reply(result.created ? 201 : 200, result);
  }),
  r('get', '/enrollments', 'Enrollment', 'My enrolments with progress', LEARN, async (c) => learning.myEnrollments(c.db, c.user.id)),
  r('get', '/lessons/:id', 'Learning', 'Lesson content (locked lessons are refused)', 'any', async (c) => learning.lessonDetail(c.db, c.user, c.params.id)),
  r('put', '/lessons/:id/progress', 'Learning', 'Save position or completion', LEARN, async (c) => learning.saveProgress(c.db, c.user, c.params.id, c.body), { body: s.progress }),

  r('get', '/manage/courses', 'Authoring', 'Courses I manage', STAFF, async (c) => authoring.managedCourses(c.db, c.user)),
  r('get', '/manage/courses/:id', 'Authoring', 'Builder view with change history', STAFF, async (c) => authoring.manageCourse(c.db, c.user, c.params.id)),
  r('post', '/courses', 'Authoring', 'Create a course', CREATORS, async (c) => new Reply(201, await authoring.createCourse(c.db, c.user, c.body)), { body: s.course }),
  r('put', '/courses/:id', 'Authoring', 'Update course (optimistic concurrency)', AUTHORS, async (c) => authoring.updateCourse(c.db, c.user, c.params.id, c.body), { body: s.courseUpdate }),
  r('put', '/courses/:id/status', 'Authoring', 'Publish, unpublish or archive', CREATORS, async (c) => authoring.setCourseStatus(c.db, c.user, c.params.id, c.body.status), { body: s.courseStatus }),
  r('post', '/courses/:id/topics', 'Authoring', 'Add a topic', AUTHORS, async (c) => new Reply(201, await authoring.addTopic(c.db, c.user, c.params.id, c.body.title)), { body: s.topic }),
  r('post', '/topics/:id/lessons', 'Authoring', 'Add a lesson', AUTHORS, async (c) => new Reply(201, await authoring.addLesson(c.db, c.user, c.params.id, c.body)), { body: s.lesson }),
  r('put', '/lessons/:id', 'Authoring', 'Update a lesson', AUTHORS, async (c) => authoring.updateLesson(c.db, c.user, c.params.id, c.body), { body: s.lessonUpdate }),
  r('put', '/courses/:id/prerequisites', 'Authoring', 'Set course prerequisites (cycles refused)', CREATORS, async (c) => authoring.setPrerequisites(c.db, c.user, c.params.id, c.body.prerequisiteIds), { body: s.prerequisites }),
  r('delete', '/lessons/:id', 'Authoring', 'Delete a lesson that has no progress', AUTHORS, async (c) => authoring.deleteLesson(c.db, c.user, c.params.id)),
  r('post', '/courses/:id/assessments', 'Authoring', 'Create an assessment with version 1', AUTHORS, async (c) => new Reply(201, await authoring.createAssessment(c.db, c.user, c.params.id, c.body)), { body: s.assessment }),
  r('post', '/courses/:id/assignments', 'Authoring', 'Create an assignment with a rubric', AUTHORS, async (c) => new Reply(201, await authoring.createAssignment(c.db, c.user, c.params.id, c.body)), { body: s.assignment }),
  r('post', '/courses/:id/collaborators', 'Authoring', 'Assign an author or assessor', CREATORS, async (c) => authoring.addCollaborator(c.db, c.user, c.params.id, c.body.email, c.body.duty), { body: s.collaborator }),
  r('post', '/courses/:id/reconcile', 'Authoring', 'Recompute completion and certificates', CREATORS, async (c) => authoring.reconcileCourse(c.db, c.user, c.params.id)),
  r('post', '/questions/import', 'Authoring', 'Validate a CSV question file (Python service)', AUTHORS, async (c) => {
    const result = await callAnalytics<{ questions: unknown[]; errors: unknown[] }>('/v1/content/import-questions', { csv: c.body.csv }, c.requestId);
    if (!result) throw new AppError(503, 'SERVICE_UNAVAILABLE', 'The content service is unavailable. Try again shortly.');
    return result;
  }, { body: s.csvImport }),

  r('get', '/assessments/:id', 'Assessments', 'Overview, policy and my attempts', 'any', async (c) => assessments.assessmentOverview(c.db, c.user, c.params.id)),
  r('get', '/assessments/:id/edit', 'Assessments', 'Current version with answer key (authors)', AUTHORS, async (c) => assessments.assessmentForEditing(c.db, c.user, c.params.id)),
  r('post', '/assessments/:id/versions', 'Assessments', 'Publish a new immutable version', AUTHORS, async (c) => new Reply(201, await assessments.publishVersion(c.db, c.user, c.params.id, c.body.questions)), { body: s.questions }),
  r('post', '/assessments/:id/attempts', 'Assessments', 'Start or resume an attempt (limit enforced)', LEARN, async (c) => assessments.startAttempt(c.db, c.user, c.params.id)),
  r('post', '/attempts/:id/submit', 'Assessments', 'Submit answers; graded on the server', LEARN, async (c) => assessments.submitAttempt(c.db, c.user, c.params.id, c.body.answers), { body: s.submitAttempt }),
  r('post', '/assessments/:id/reevaluate', 'Assessments', 'Re-grade attempts against the current key', CREATORS, async (c) => assessments.reevaluate(c.db, c.user, c.params.id, c.body.reason), { body: s.reason }),

  r('get', '/assignments/:id', 'Assignments', 'Assignment, rubric and my submissions', 'any', async (c) => assignments.assignmentDetail(c.db, c.user, c.params.id)),
  r('post', '/assignments/:id/submissions', 'Assignments', 'Submit work (Idempotency-Key header required)', LEARN, async (c) => {
    const key = c.header('idempotency-key');
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key)) throw badRequest('A valid Idempotency-Key header is required');
    const result = await assignments.submitAssignment(c.db, c.user, c.params.id, c.body, key);
    return new Reply(result.replayed ? 200 : 201, result);
  }, { body: s.submission }),
  r('get', '/grading/submissions', 'Grading', 'Grading queue for my courses', GRADERS, async (c) => assignments.gradingQueue(c.db, c.user, c.query.status), { query: s.queueQuery }),
  r('put', '/submissions/:id/grade', 'Grading', 'Rubric grade and feedback, or return for resubmission', GRADERS, async (c) => assignments.gradeSubmission(c.db, c.user, c.params.id, c.body), { body: s.grade }),

  r('get', '/certificates', 'Certificates', 'My certificates', LEARN, async (c) => certificates.myCertificates(c.db, c.user.id)),
  r('post', '/courses/:id/certificate', 'Certificates', 'Claim a certificate (eligibility decided by the server)', LEARN, async (c) => certificates.claimCertificate(c.db, c.user.id, c.params.id)),
  r('get', '/certificates/verify/:serial', 'Certificates', 'Public certificate verification', 'public', async (c) => certificates.verifyCertificate(c.db, String(c.params.serial).slice(0, 60)), { rateLimit: 60 }),

  r('get', '/notifications', 'Notifications', 'My latest notifications', 'any', async (c) => ({
    items: await c.db.query('SELECT id, title, body, link, read_at, created_at FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [c.user.id]),
    unread: (await one(c.db, 'SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [c.user.id]))!.n,
  })),
  r('post', '/notifications/:id/read', 'Notifications', 'Mark one as read', 'any', async (c) => {
    const row = await one(c.db, 'UPDATE notifications SET read_at=COALESCE(read_at, now()) WHERE id=$1 AND user_id=$2 RETURNING id', [c.params.id, c.user.id]);
    if (!row) throw notFound('Notification');
    return row;
  }),

  r('post', '/files', 'Integrations', 'Upload to sandbox object storage (base64, 2 MB max)', 'any', async (c) => new Reply(201, await integrations.storeFile(c.db, c.user, c.body)), { body: s.upload, rateLimit: 20 }),
  r('get', '/files/download', 'Integrations', 'Download through a short-lived signed URL', 'public', async (c) => {
    const { file, data } = await integrations.readSignedFile(c.db, c.query.token);
    return new Reply(200, data, { 'content-type': file.mime, 'content-disposition': `attachment; filename="${file.name}"`, 'x-content-type-options': 'nosniff' }, true);
  }, { query: s.tokenQuery }),
  r('get', '/media/playback', 'Integrations', 'Mock video provider: resolve a signed playback token', 'public', async (c) => integrations.resolvePlayback(c.db, c.query.token), { query: s.tokenQuery }),
  r('post', '/courses/:id/checkout', 'Integrations', 'Create a sandbox payment', LEARN, async (c) => integrations.createCheckout(c.db, c.user, c.params.id)),
  r('post', '/payments/sandbox/simulate', 'Integrations', 'Demo only: act as the payment provider', LEARN, async (c) => {
    if (process.env.PAYMENT_SIMULATOR === 'off') throw notFound('Route');
    return integrations.simulatePayment(c.db, c.user, c.body.providerRef, c.body.status);
  }, { body: s.simulate }),
  r('post', '/payments/webhook', 'Integrations', 'HMAC-signed, idempotent payment webhook', 'public', async (c) => integrations.handlePaymentWebhook(c.db, c.rawBody, c.header('x-signature') ?? '')),
  r('get', '/calendar.ics', 'Integrations', 'Calendar sandbox: my deadlines', 'any', async (c) =>
    new Reply(200, await integrations.deadlineCalendar(c.db, c.user.id), { 'content-type': 'text/calendar; charset=utf-8' }, true)),

  r('get', '/analytics/courses/:id', 'Reporting', 'Cohort analytics and at-risk learners', GRADERS, async (c) => reporting.courseAnalytics(c.db, c.user, c.params.id, c.requestId)),
  r('get', '/admin/users', 'Admin', 'List users', ADMIN, async (c) => reporting.listUsers(c.db, c.query.search, c.query.page), { query: s.userQuery }),
  r('post', '/admin/users', 'Admin', 'Create a user', ADMIN, async (c) => new Reply(201, await reporting.createUser(c.db, c.user, c.body)), { body: s.newUser }),
  r('put', '/admin/users/:id', 'Admin', 'Change role or deactivate', ADMIN, async (c) => reporting.updateUser(c.db, c.user, c.params.id, c.body), { body: s.userUpdate }),
  r('get', '/admin/operations', 'Admin', 'Audit log, job queue and sandbox email outbox', ADMIN, async (c) => reporting.operations(c.db)),
  r('post', '/admin/jobs/:id/retry', 'Admin', 'Retry a failed job', ADMIN, async (c) => reporting.retryJob(c.db, c.user, c.params.id)),
];
