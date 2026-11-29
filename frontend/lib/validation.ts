import { z } from 'zod';

export const loginSchema = z.object({ email: z.string().email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') });
export const registerSchema = loginSchema.extend({ name: z.string().trim().min(2, 'Enter your name'), password: z.string().min(10, 'Use at least 10 characters') });
export const courseSchema = z.object({ title: z.string().trim().min(3, 'Title needs at least 3 characters'), category: z.string().trim().min(1, 'Choose a category') });
export const submissionSchema = z.object({ body: z.string().trim().min(1, 'Write your answer before submitting').max(10000, 'Keep it under 10,000 characters') });

/** Returns the first message per field, or null when the value is valid. */
export function fieldErrors(schema: z.ZodTypeAny, value: unknown): Record<string, string> | null {
  const result = schema.safeParse(value);
  if (result.success) return null;
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) errors[String(issue.path[0])] ??= issue.message;
  return errors;
}
