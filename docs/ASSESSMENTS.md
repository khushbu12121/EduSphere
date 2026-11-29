# Assessment coverage and honest status

**Verified** = ran in the build environment (see `docs/evidence/README.md` for the stand-ins used).
**Written** = code or configuration exists but has not run on its real runtime.

Overall: **no assessment is fully signed off yet.** Every one still needs your GitHub repository, a run on the real stack and your own captured evidence.

| # | Assessment | Where | How to run / test | Verified | Still open |
|---|---|---|---|---|---|
| 01 | Learner and author frontend | `frontend/` | `npm test`; `e2e/journeys.py` | Components and journeys in Chromium via harness | Next.js build, type check, RTL tests; accessibility audit |
| 02 | Backend APIs | `backend/src/` | `npm test`, `npm run test:http` | Services, routes, pipeline on real PostgreSQL | Express adapter, `pg`, Supertest; no edit/delete for topics or assessment/assignment settings |
| 03 | Data model | `database/migrations/001_init.sql`, `docs/ERD.md` | `npm run migrate` | Yes, on PostgreSQL 16 | Single baseline migration |
| 04 | Authorization | `services/access.ts`, `services/*` | `workflow.test.ts`, `security-demo.mjs` | Yes, at pipeline level | Same tests over real HTTP |
| 05 | Python grading and content | `analytics/app/` | `pytest`, `python benchmark.py`, `samples/` | Logic, CSV, benchmark | HTTP layer; some utilities not called by the web flow |
| 06 | FastAPI analytics | `analytics/app/analytics.py`, `main.py` | `pytest` | Rules and sample output | FastAPI and HTTPX tests |
| 07 | Progress and assessment engine | `domain/rules.ts`, `services/assessments.ts` | `rules.test.ts`, `workflow.test.ts` | Yes | States are graded/expired for quizzes; no manual question grading; `available_from` is API-only |
| 08 | EdTech integrations | `services/integrations.ts`, `jobs.ts` | `platform.test.ts`, `incidents.test.ts` | Sandbox logic | **All mocked:** video, storage (disk), email (table), calendar (.ics export), payments |
| 09 | Docker | `Dockerfile`s, `docker-compose.yml` | `docker compose up --build` | `docker compose config` only | Image build and run |
| 10 | Git and governance | `docs/GOVERNANCE.md`, `.github/` | | Immutability trigger, change history, migration script | Reviewed branches and branch protection on GitHub |
| 11 | CI/CD | `.github/workflows/` | push to GitHub | YAML parses | No run yet; deployment secrets and environments |
| 12 | Workflow testing | `backend/test/`, `e2e/` | `npm test` | Grading, persistence, bypass, limits, duplicates, certificates, conflicts | Playwright against real stack; no coverage report |
| 13 | API documentation | `docs/openapi.json`, `docs/API.md`, Postman | `/api/docs`, `npm run openapi` | Generation; every route listed | Swagger UI; response schemas are generic |
| 14 | Deployment | `deploy/`, `docs/DEPLOYMENT.md` | follow the guide | Compose validation; local backup/restore | **Not deployed**: no live URL, HTTPS, DNS, monitoring evidence |
| 15 | Incident simulation | `docs/INCIDENTS.md` | `incidents.test.ts` | Five simulations | Your own investigation logs and screenshots |

## Design notes by assessment
Design decisions for all assessments are in `docs/ARCHITECTURE.md`; API usage is in `docs/API.md`; governance, incidents and deployment have their own documents.

## Cross-cutting requirements not fully met
- No ESLint/Prettier setup.
- No lockfiles yet (generate with the first `npm install` and commit them).
- Metrics are basic counters. No alerting.
- Pagination is on the catalog and users, not every list.
- Failed-job recovery exists; there is no separate queue dashboard.
