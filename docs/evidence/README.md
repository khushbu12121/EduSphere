# Evidence: what ran, and how

All files here are real output from the build environment (Node 22, PostgreSQL 16, Python 3.13).
That environment had **no package installs**, so Next.js, Express, node-postgres, FastAPI, Vitest and Docker's daemon were unavailable.

| File | What actually ran |
|---|---|
| backend-tests.txt | The real services, route table and request pipeline against real PostgreSQL. A temporary minimal PostgreSQL client stood in for `pg`. The Express adapter was **not** exercised. |
| python-tests.txt, python-benchmark.txt | The real Python logic. The FastAPI HTTP tests were **skipped**. |
| security-demo.txt, ui-journeys.txt, screenshots/ | The real React components and API logic in Chromium, through a temporary harness: stand-ins for Next.js routing, TanStack Query, Express and FastAPI. **Not** a Next.js build. |
| backup-restore.txt | Real pg_dump and restore, with row counts compared. |

**Before submitting, regenerate this evidence on the real stack** (README, "Run the checks") or from a green GitHub Actions run, and replace these files.
