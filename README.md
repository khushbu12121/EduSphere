# EduSphere

Learning management, course authoring and assessment platform.
**Stack:** Next.js (App Router), React, TypeScript, Tailwind, TanStack Query, Zod · Node/Express · PostgreSQL · FastAPI · Redis · Docker · GitHub Actions.

> **Verification status.** This code was built in an environment where packages could not be installed.
> The business logic ran against real PostgreSQL (49 tests) and the Python logic passed pytest. UI journeys ran in Chromium through a temporary harness.
> **Next.js, Express, `pg`, FastAPI, Vitest and the Docker images have not been run yet.** Your first run is their first real test. See `docs/evidence/README.md`.

## Quick start with Docker (recommended)
Needs Docker Desktop (Compose v2).
```bash
docker compose up --build        # migrates, seeds demo data, starts everything
```
| | |
|---|---|
| App | http://localhost:3000 |
| Swagger UI | http://localhost:4000/api/docs |
| Health / metrics | http://localhost:4000/ready · /metrics |

Reset all data: `docker compose down -v`.

## Demo accounts (password `Demo@12345`, synthetic data)
| Email (`@edusphere.test`) | Role |
|---|---|
| learner | Learner: part-way through two courses |
| instructor | Owns the courses |
| author | Edits content on assigned courses |
| assessor | Grades assigned courses (one submission is waiting) |
| admin | Users, audit log, jobs |
| student1 – student4 | Sample cohort for analytics |

## Run without Docker
Needs Node 22+, Python 3.11+, PostgreSQL 16. Redis is optional.
```bash
cp .env.example .env
# create the database (once), as a PostgreSQL superuser:
psql -U postgres -c "CREATE ROLE edusphere LOGIN PASSWORD 'edusphere' CREATEDB" -c "CREATE DATABASE edusphere OWNER edusphere"

# terminal 1: API
cd backend && npm install && npm run seed && npm run dev
# terminal 2: job worker (delivers sandbox emails)
cd backend && npm run worker
# terminal 3: analytics
cd analytics && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && uvicorn app.main:app --port 8000
# terminal 4: web
cd frontend && npm install && npm run dev
```
On Windows activate with `.venv\Scripts\activate`, use `copy` in place of `cp`, and run the `.sh` scripts in Git Bash or WSL.

Migrations: `cd backend && npm run migrate`. Seed: `npm run seed` (does nothing if users exist).

## Run the checks
```bash
cd backend && npm test            # workflow, grading, security and incident tests (needs PostgreSQL)
npm run test:http                 # Supertest, Express layer
npm run typecheck
npm run openapi                   # regenerate docs/openapi.json and the Postman collection
cd ../analytics && pytest -v && python benchmark.py
cd ../frontend && npm test && npm run build && npm run typecheck
# from the repository root, with the app running on FRESH seed data
node scripts/security-demo.mjs
pip install playwright && playwright install chromium && python e2e/journeys.py
```
`npm test` creates and drops databases named `edu_test_*`. If PostgreSQL is not at the default URL, set `TEST_DATABASE_URL`.

After the first successful install, **commit the `package-lock.json` files**.

## How to test each major feature
| Feature | Steps (on fresh data) | Expected |
|---|---|---|
| Login and roles | Use the demo buttons | Different navigation per role |
| Catalog | Search "postgres"; filter by level | List narrows |
| Enrolment and prerequisite | Learner opens Advanced API Reliability → Enrol | Refused until Web Foundations is complete |
| Lessons and progress | Open Web Foundations, complete the next lesson, reload | Next lesson unlocks; progress persists |
| Quiz and limit | Finish topic 1, take the quiz up to 3 times | Fourth start is blocked |
| Assignment | Submit text, optionally a file | Revision 1; form hidden while awaiting grade |
| Grading | Assessor → Grading → score or request resubmission | Feedback and notification reach learner |
| Certificate | Complete all lessons, pass quiz, pass assignment | Appears under Certificates; verification page says valid |
| Payment sandbox | Data Storytelling → checkout → success or failure | Only success enrols |
| Authoring | Instructor → New course → topic → lesson → Publish | Empty course cannot be published |
| CSV import | Assessments tab → import `analytics/samples/questions.csv` | Three questions load |
| Re-evaluation | Edit questions → publish → re-evaluate with a reason | Scores, certificates and audit log update |
| Analytics | Course builder → Analytics | Risk levels with their rules |
| Degradation | `docker compose stop analytics`, reload Analytics | Warning with basic counts |
| Admin | Change a role, disable a user, view audit log | That user's session ends |
| Calendar | Learner dashboard → Export .ics | Deadline file downloads |
| Notifications and email | Run the worker; Admin → sandbox outbox | Emails recorded, none sent |

## Mocked integrations (no credentials needed)
| Integration | What it really does |
|---|---|
| Video | Signed playback link checked by the server; the player simulates playback, **no video is streamed** |
| Object storage | Local disk or Docker volume behind signed download links |
| Email | Rows in `sandbox_emails`; nothing is sent |
| Calendar | `.ics` export; no calendar provider |
| Payments | Simulator plus an HMAC-verified, idempotent webhook; no money or card data |

## Known limitations
- Not deployed; no live URL, HTTPS evidence or CI run yet.
- The frontend has never been type-checked. `npm run dev` does not type-check, but `npm run build` (and so the Docker web image) does and may report errors on first run.
- No UI or API to rename or delete topics, or to edit assessment/assignment settings after creation. Lesson type and attached file cannot be changed. No collaborator removal. No UI for an assessment's opening date.
- No password reset or email verification.
- File uploads are limited to 2 MB, are not virus-scanned, and unused uploads are not cleaned up.
- Content history records changes but cannot restore old versions.
- Using two tabs at once can occasionally force a new sign-in because refresh tokens rotate.
- Rate limiting is per IP and depends on correct proxy settings. Never expose the API directly with `TRUST_PROXY` above 0.
- No ESLint setup, coverage report, load test or formal accessibility audit.

## Layout
```
backend/    Express API, services, rules, tests      database/  SQL migrations
frontend/   Next.js app and component tests          analytics/ FastAPI service and pytest
e2e/        Browser journeys                         deploy/    Production compose and Caddy
scripts/    Security demo, backup, restore, checks   docs/      Architecture, ERD, API, guides, evidence
```

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [ER diagram](docs/ERD.md) · [API](docs/API.md) · [Status](docs/STATUS.md) · [Assessment coverage](docs/ASSESSMENTS.md) · [Demo script](docs/DEMO.md) · [Deployment](docs/DEPLOYMENT.md) · [Governance](docs/GOVERNANCE.md) · [Incidents](docs/INCIDENTS.md)

## AI assistance
This project was built with an AI coding assistant. Check your cohort's policy and disclose it as required. The brief says you remain responsible for correctness, security, licensing and explaining every component.
