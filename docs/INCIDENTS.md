# Incident simulations and root-cause analyses (Assessment 15)

These are **controlled simulations** on synthetic data, not real production incidents. Each has an automated reproduction in `backend/test/incidents.test.ts` (run `npm test`). Before the live review, run each yourself and capture your own logs and queries.

Find a failing request: take `requestId` from the error response and search the API's JSON logs. Check business history in `audit_log` and `course_changes`.

## INC-1: Incorrect grades
- **Symptom:** learners who answered correctly are marked wrong.
- **Simulated cause:** an assessment version published with a wrong answer key.
- **Inspect:** `SELECT version_id, question_key, correct FROM questions ORDER BY version_id DESC;` and compare `attempts.version_id`.
- **Fix:** publish a corrected version (published questions cannot be edited), then **Re-evaluate** with a reason.
- **Regression test:** "INC-1 and INC-5".
- **Prevention:** immutable versions, change history, audit row per changed score. Process: a second person reviews answer keys.

## INC-2: Duplicated attempts
- **Symptom:** a double click or parallel requests would create two attempts and bypass the limit.
- **Cause in a naive design:** count-then-insert with no lock.
- **Fix in this design:** enrolment row lock, plus `attempts_one_open_uq` and the unique attempt number.
- **Regression tests:** "INC-2" (database refuses even without app checks), "concurrent starts share one attempt".
- **Prevention:** keep the invariant in the database.

## INC-3: Progress and completion out of sync
- **Symptom:** all work is done but the enrolment shows active.
- **Simulated cause:** `enrollments.status` changed directly. Newly added required work is not applied to past completions until a re-grade or reconcile; learner activity alone never revokes.
- **Inspect:** compare `lesson_progress`, passing `attempts` and graded `submissions` with `enrollments.status`.
- **Fix:** **Reconcile completion** (Analytics tab, or `POST /courses/:id/reconcile`). It is idempotent. Note that it revokes certificates that no longer meet current requirements.
- **Regression test:** "INC-3".
- **Prevention:** derive completion in one function (`syncCompletion`). A scheduled drift check is not implemented.

## INC-4: Broken video access
- **Symptom:** "This playback link is invalid or has expired", or a learner can or cannot play unexpectedly.
- **Causes covered:** expired token (5 min), forged token, lesson locked or learner not enrolled.
- **Inspect:** the error `code` (`PLAYBACK_DENIED` or `LESSON_LOCKED`) and server clock.
- **Fix:** reload the lesson to get a fresh link. Check `SIGNING_SECRET` matches across API instances.
- **Regression test:** "INC-4".
- **Gap:** the player does not renew an expired link automatically. The provider is a mock.

## INC-5: Incorrect certificate issuance
- **Symptom:** a learner holds a certificate although the corrected score is a fail.
- **Cause:** issued on a score from a faulty key (follows INC-1).
- **Fix:** re-evaluation calls `syncCompletion`, which revokes; public verification then shows revoked. A later correction reinstates the same serial.
- **Regression test:** "INC-1 and INC-5".
- **Prevention:** eligibility computed only from server records; unique certificate per enrolment; revocations audited.

## Capstone challenge
`node scripts/security-demo.mjs` signs in as a learner and attempts to unlock lessons, pass limits and prerequisites, alter grades and issue a certificate by calling the API directly. The attempt-limit case itself is covered by the test "the attempt limit holds".
