# Project status

## Implemented (logic verified as described in `evidence/README.md`)
- Sign in, learner registration, refresh rotation, logout; five roles with resource-level authorization
- Dashboards: learner, staff (instructor, author, assessor), admin
- Catalog with search, filters, pagination; course → topic → lesson hierarchy; prerequisites
- Enrolment; lesson player; sequential unlocks; saved progress
- Quizzes: versions, attempt limit, time limit, deadline, topic prerequisite, server grading, re-evaluation
- Assignments: idempotent submission, attachment, late rule, rubric grading, feedback, resubmission
- Authoring: create/edit/publish course, add topics, add/edit/delete lessons, create assessments (form or CSV) and assignments, collaborators, change history
- Certificates with public verification, revocation and reinstatement
- Notifications, retry-safe job worker; cohort analytics and at-risk rules
- Admin: users, roles, disable, audit log, failed-job retry

## Mocked
Video streaming, object storage (local disk), email (database table), calendar (.ics export), payments (simulator + signed webhook).

## Incomplete
- Never run: Next.js, Express, node-postgres, FastAPI, Vitest/RTL, Supertest, Redis connection, Docker builds, GitHub Actions
- Frontend type check; ESLint; coverage report; load test; accessibility audit; lockfiles
- GitHub repository, branch protection, CI evidence; deployment, domain, HTTPS, monitoring, off-site backups; demo video
- Product gaps: see "Known limitations" in the README

## Errors remaining
- No failing tests among those that ran.
- `tsc` in `backend/` here reports only missing-module errors (Express, pg, Redis, Helmet, Swagger UI, Vitest, Supertest) and implicit-any errors in the two files that import them. Re-run `npm run typecheck` after `npm install`.
- FastAPI HTTP tests: skipped (1 file).
- Unknown until first real run: dependency installation, frontend build, container start-up.

## First-run order (fix each before moving on)
1. `docker compose up --build`
2. `cd backend && npm install && npm run typecheck && npm test && npm run test:http`
3. `cd analytics && pip install -r requirements.txt && pytest -v`
4. `cd frontend && npm install && npm test && npm run build && npm run typecheck`
5. `node scripts/security-demo.mjs`, then `python e2e/journeys.py` (fresh data)
6. Commit lockfiles, push to GitHub, get CI green, protect `main`
7. Deploy (`DEPLOYMENT.md`), capture evidence, record the video (`DEMO.md`)

## Requirement coverage
See `ASSESSMENTS.md`. None of the 15 is fully signed off until steps 1–7 provide the required evidence.
