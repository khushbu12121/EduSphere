import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attemptBlocker, certificateEligible, gradeMcq, progressPercent, unlockedLessonIds } from '../src/domain/rules.ts';
import { signToken, verifyToken, hashPassword, verifyPassword } from '../src/lib/security.ts';

for (const c of JSON.parse(readFileSync(new URL('../../shared/grading-cases.json', import.meta.url), 'utf8'))) {
  test(`grading: ${c.name}`, () => assert.deepEqual(gradeMcq(c.questions, c.answers, c.passPercent), c.expected));
}

const lesson = (id: number, completed = false, isRequired = true) => ({ id, completed, isRequired });

test('sequential unlock stops at the first incomplete required lesson', () => {
  assert.deepEqual([...unlockedLessonIds([lesson(1, true), lesson(2), lesson(3)], true)], [1, 2]);
  assert.deepEqual([...unlockedLessonIds([lesson(1, false, false), lesson(2), lesson(3)], true)], [1, 2]);
  assert.equal(unlockedLessonIds([lesson(1), lesson(2)], false).size, 2);
});

test('progress counts required lessons only', () => {
  assert.equal(progressPercent([lesson(1, true), lesson(2), lesson(3, true, false)]), 50);
  assert.equal(progressPercent([]), 0);
});

test('attempt policy covers deadline, window, prerequisites and limit', () => {
  const base = { maxAttempts: 2, attemptsUsed: 0, availableFrom: null, dueAt: null, prerequisitesMet: true };
  const now = new Date('2026-06-01T00:00:00Z');
  assert.equal(attemptBlocker(base, now), null);
  assert.equal(attemptBlocker({ ...base, attemptsUsed: 2 }, now)?.code, 'ATTEMPT_LIMIT_REACHED');
  assert.equal(attemptBlocker({ ...base, dueAt: new Date('2026-05-31T00:00:00Z') }, now)?.code, 'DEADLINE_PASSED');
  assert.equal(attemptBlocker({ ...base, availableFrom: new Date('2026-06-02T00:00:00Z') }, now)?.code, 'NOT_YET_AVAILABLE');
  assert.equal(attemptBlocker({ ...base, prerequisitesMet: false }, now)?.code, 'PREREQUISITE_INCOMPLETE');
});

test('a certificate needs every requirement, and at least one requirement', () => {
  const none = { total: 0, done: 0 };
  assert.equal(certificateEligible({ lessons: none, assessments: none, assignments: none }), false);
  assert.equal(certificateEligible({ lessons: { total: 2, done: 2 }, assessments: { total: 1, done: 0 }, assignments: none }), false);
  assert.equal(certificateEligible({ lessons: { total: 2, done: 2 }, assessments: none, assignments: none }), true);
});

test('tokens reject tampering, wrong secrets, expiry and alg=none', () => {
  const token = signToken({ sub: 1 }, 'secret', 60);
  assert.equal(verifyToken<any>(token, 'secret')?.sub, 1);
  assert.equal(verifyToken(token, 'other'), null);
  assert.equal(verifyToken(token, 'secret', Date.now() + 61000), null);
  const [h, , sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 2, exp: 9999999999 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forged}.${sig}`, 'secret'), null);
  assert.equal(verifyToken(`${Buffer.from('{"alg":"none"}').toString('base64url')}.${forged}.`, 'secret'), null);
});

test('passwords are salted and verified', () => {
  const a = hashPassword('correct horse');
  assert.notEqual(a, hashPassword('correct horse'));
  assert.ok(verifyPassword('correct horse', a));
  assert.ok(!verifyPassword('wrong', a));
});
