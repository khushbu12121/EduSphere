# Demo video script (about 10 minutes)

All accounts use `Demo@12345`: `learner@`, `instructor@`, `author@`, `assessor@`, `admin@` (all `edusphere.test`); extra learners `student1@`–`student4@`.
Start from fresh data: `docker compose down -v && docker compose up -d --build`.
Run `node scripts/security-demo.mjs` **before** the UI steps (it needs untouched seed data). Rehearse once, then reset.

| Time | Show | Say |
|---|---|---|
| 0:00 | `docs/ARCHITECTURE.md` diagrams | Next.js UI, Express owns rules, PostgreSQL is the record, FastAPI is stateless |
| 1:00 | `npm test`, `pytest`, then `node scripts/security-demo.mjs` | The browser cannot bypass any rule |
| 2:00 | **Learner:** dashboard, catalog search, Full-Stack Web Foundations | Locked lessons |
| 2:45 | Complete "Status codes in practice"; open the video lesson (press 30×) | The video provider is a mock |
| 3:30 | Quiz: answers 201; GET and PUT; On the server | Graded on the server; 3-attempt limit; answer key never sent |
| 4:15 | Submit the assignment; finish the two remaining lessons | Idempotency key |
| 5:00 | **Assessor:** Grading → score the rubric | Rubric, feedback, version conflict protection |
| 5:45 | **Learner:** Certificates → verification page; Notifications | Issued automatically |
| 6:15 | Data Storytelling → sandbox checkout → success | Signed, idempotent webhook; no real money |
| 6:45 | **Instructor:** new course, topic, lesson, publish; import `analytics/samples/questions.csv` | Python validates the CSV |
| 7:45 | Web Foundations → Edit questions → change a key → publish → re-evaluate; then check the certificate; restore the key and re-evaluate | Incidents 1 and 5 |
| 8:45 | Analytics tab; stop the analytics container and retry; start it again | Transparent rules; graceful degradation |
| 9:30 | **Admin:** users, audit log, job outbox. History tab, `/api/docs`, CI run | |
| 10:00 | Limitations (README) | State clearly what is mocked or not done |

**To prepare for the live review:** be able to explain the quiz data flow, why the unique indexes exist, and how you would add a rule. Practice: change the inactivity threshold in `analytics/app/analytics.py` (also regenerate `samples/cohort-output.json` if it affects it) and run `pytest`.
