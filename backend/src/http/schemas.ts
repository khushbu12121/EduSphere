import { z } from 'zod/v4';

const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
export const id = z.coerce.number().int().positive().max(2147483647);
export const idParams = z.object({ id });

export const login = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
export const register = z.object({ name: text(100, 2), email: z.email().max(200), password: z.string().min(10).max(200) });
export const page = z.coerce.number().int().min(1).max(10000).default(1);
export const catalogQuery = z.object({
  search: z.string().max(100).optional(), category: z.string().max(60).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(), page, pageSize: z.coerce.number().int().min(1).max(50).default(12),
});
export const course = z.object({
  title: text(150, 3), description: text(4000, 0), category: text(60), level: z.enum(['beginner', 'intermediate', 'advanced']),
  priceCents: z.number().int().min(0).max(10_000_000), sequential: z.boolean(),
}).strict();
export const courseUpdate = course.extend({ expectedVersion: z.number().int().positive() });
export const courseStatus = z.object({ status: z.enum(['draft', 'published', 'archived']) });
export const topic = z.object({ title: text(150) });
export const lesson = z.object({
  title: text(150), type: z.enum(['video', 'article', 'file']), content: text(20000, 0), durationMin: z.number().int().min(1).max(600),
  isRequired: z.boolean(), videoRef: text(100).nullish(), fileId: z.number().int().positive().nullish(),
});
export const lessonUpdate = lesson.pick({ title: true, content: true, durationMin: true, isRequired: true }).strict();
export const prerequisites = z.object({ prerequisiteIds: z.array(z.number().int().positive()).max(10) });
export const progress = z.object({ positionSeconds: z.number().int().min(0).max(36000), completed: z.boolean() }).strict();
export const question = z.object({
  key: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), prompt: text(1000), type: z.enum(['single', 'multiple']),
  options: z.array(z.object({ id: text(10), text: text(500) })).min(2).max(8), correct: z.array(text(10)).min(1).max(8), points: z.number().int().min(1).max(100),
});
export const questions = z.object({ questions: z.array(question).min(1).max(100) });
const when = z.iso.datetime({ offset: true }).nullish();
export const assessment = z.object({
  title: text(150), topicId: z.number().int().positive().nullish(), maxAttempts: z.number().int().min(1).max(20),
  passPercent: z.number().int().min(0).max(100), timeLimitMin: z.number().int().min(1).max(600).nullish(),
  availableFrom: when, dueAt: when, isRequired: z.boolean(), questions: questions.shape.questions,
});
export const submitAttempt = z.object({ answers: z.record(z.string().max(40), z.array(z.string().max(10)).max(8)) }).strict();
export const reason = z.object({ reason: text(300, 5) });
export const assignment = z.object({
  title: text(150), instructions: text(5000), dueAt: when, allowLate: z.boolean(), passPercent: z.number().int().min(0).max(100),
  isRequired: z.boolean(), rubric: z.array(z.object({ label: text(100), maxPoints: z.number().int().min(1).max(100) })).min(1).max(10),
});
export const submission = z.object({ body: text(10000), fileId: z.number().int().positive().nullish() }).strict();
export const grade = z.object({
  scores: z.array(z.object({ criterionId: z.number().int().positive(), points: z.number().int().min(0).max(100) })).min(1).max(10),
  feedback: text(3000), action: z.enum(['grade', 'return']), expectedVersion: z.number().int().min(0),
}).strict();
export const queueQuery = z.object({ status: z.enum(['submitted', 'graded', 'returned']).default('submitted') });
export const collaborator = z.object({ email: z.email(), duty: z.enum(['author', 'assessor']) });
export const upload = z.object({ name: text(200), mime: text(100), base64: z.string().min(1).max(2_900_000) });
export const simulate = z.object({ providerRef: text(100), status: z.enum(['paid', 'failed']) });
export const csvImport = z.object({ csv: text(200_000) });
export const role = z.enum(['learner', 'instructor', 'author', 'assessor', 'admin']);
export const newUser = register.extend({ role });
export const userUpdate = z.object({ role, isActive: z.boolean() });
export const userQuery = z.object({ search: z.string().max(100).default(''), page });
export const tokenQuery = z.object({ token: z.string().min(10).max(2000) });
