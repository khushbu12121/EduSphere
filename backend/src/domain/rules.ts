// Pure business rules. No I/O, so every rule is unit-testable.

export interface LessonState { id: number; isRequired: boolean; completed: boolean }

/** In a sequential course a lesson opens only when every earlier required lesson is complete. */
export function unlockedLessonIds(ordered: LessonState[], sequential: boolean): Set<number> {
  const open = new Set<number>();
  let blocked = false;
  for (const lesson of ordered) {
    if (!sequential || !blocked || lesson.completed) open.add(lesson.id);
    if (lesson.isRequired && !lesson.completed) blocked = true;
  }
  return open;
}

export function progressPercent(lessons: LessonState[]): number {
  const required = lessons.filter((l) => l.isRequired);
  if (required.length === 0) return 0;
  return Math.floor((required.filter((l) => l.completed).length / required.length) * 100);
}

export interface Question { key: string; type: 'single' | 'multiple'; correct: string[]; points: number }

/** Deterministic, all-or-nothing MCQ grading. Mirrored in analytics/app/grading.py (shared/grading-cases.json). */
export function gradeMcq(questions: Question[], answers: Record<string, string[]>, passPercent: number) {
  let score = 0;
  let maxScore = 0;
  for (const q of questions) {
    maxScore += q.points;
    const given = new Set(answers[q.key] ?? []);
    if (given.size === q.correct.length && q.correct.every((c) => given.has(c))) score += q.points;
  }
  // Integer arithmetic; percentages round down, so 59.9% never passes a 60% threshold.
  const percent = maxScore === 0 ? 0 : Math.floor((score * 100) / maxScore);
  return { score, maxScore, percent, passed: maxScore > 0 && percent >= passPercent };
}

export interface AttemptPolicy {
  maxAttempts: number;
  attemptsUsed: number;
  availableFrom: Date | null;
  dueAt: Date | null;
  prerequisitesMet: boolean;
}

export function attemptBlocker(p: AttemptPolicy, now: Date): { code: string; message: string } | null {
  if (p.availableFrom && now < p.availableFrom) return { code: 'NOT_YET_AVAILABLE', message: 'This assessment is not open yet' };
  if (p.dueAt && now > p.dueAt) return { code: 'DEADLINE_PASSED', message: 'The deadline for this assessment has passed' };
  if (!p.prerequisitesMet) return { code: 'PREREQUISITE_INCOMPLETE', message: 'Complete the required lessons in this topic first' };
  if (p.attemptsUsed >= p.maxAttempts) return { code: 'ATTEMPT_LIMIT_REACHED', message: 'You have used all attempts' };
  return null;
}

export interface Eligibility {
  lessons: { total: number; done: number };
  assessments: { total: number; done: number };
  assignments: { total: number; done: number };
}

/** A course with no required work can never issue a certificate. */
export function certificateEligible(e: Eligibility): boolean {
  const parts = [e.lessons, e.assessments, e.assignments];
  return parts.some((p) => p.total > 0) && parts.every((p) => p.done >= p.total);
}
