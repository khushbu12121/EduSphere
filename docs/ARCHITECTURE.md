# Architecture

## System
```mermaid
flowchart LR
  B[Browser] -->|HTTPS| C[Caddy - production only]
  C --> W[Next.js web]
  W -->|/api rewrite| A[Express API]
  A -->|SQL transactions| P[(PostgreSQL - system of record)]
  A -->|rate-limit counters| R[(Redis)]
  A -->|service token, 3s timeout| Y[FastAPI - stateless]
  A --> F[(Sandbox object storage - disk volume)]
  K[Outbox worker] -->|SKIP LOCKED| P
  K --> E[Sandbox email table]
```

## Data flow: a quiz attempt, browser to database and back (use this in the live review)
```mermaid
sequenceDiagram
  participant U as Browser
  participant A as Express
  participant D as PostgreSQL
  U->>A: POST /assessments/:id/attempts (Bearer token)
  A->>D: check session, role
  A->>D: BEGIN, lock enrolment row
  A->>D: reuse open attempt, or check window, topic prerequisite and limit
  A->>D: INSERT attempt (unique indexes), COMMIT
  A-->>U: questions without the answer key
  U->>A: POST /attempts/:id/submit {answers}
  A->>D: BEGIN, lock enrolment then attempt
  A->>D: load questions of the attempt's version, grade on the server
  A->>D: save score, notification + outbox job, sync certificate, COMMIT
  A-->>U: score, percent, passed
```
Code path: `app/(app)/assessments/[id]/page.tsx` → `lib/api.ts` → `http/routes.ts` → `http/dispatch.ts` → `services/assessments.ts` → `domain/rules.ts`.

## Boundaries and ownership
| Component | Owns | Never does |
|---|---|---|
| Next.js | Presentation, form feedback | Decide access, scores or eligibility |
| Express | All business data and rules; authoritative grading | |
| PostgreSQL | Every authoritative record | |
| FastAPI | Nothing (stateless): cohort rules, CSV parsing, grading mirror, rubric aggregation, file metadata, certificate formatting | Store data or decide eligibility |
| Redis | Disposable rate-limit counters | Hold business data |

Express currently calls FastAPI for cohort analytics and CSV import. The grading, rubric, file-metadata and certificate-data endpoints are tested utilities that the live learner flow does not call.

## Layers in the API
`routes.ts` (declarative table) → `dispatch.ts` (auth, role, validation, error envelope) → `services/` (resource authorization, transactions) → `domain/rules.ts` (pure rules). `app.ts` is a thin Express adapter. The same table generates OpenAPI and the Postman collection.

## Concurrency decisions
| Risk | Control |
|---|---|
| Double enrolment | `UNIQUE (user_id, course_id)`, `ON CONFLICT DO NOTHING` |
| Parallel attempt starts | Enrolment `FOR UPDATE` + partial unique index on open attempts + unique attempt number |
| Double submit of an attempt | Row lock; a graded attempt returns its stored result |
| Duplicate assignment submit | Required `Idempotency-Key` + request hash, unique per user |
| Two graders | `expectedVersion` optimistic check under the learner's enrolment lock |
| Two course editors | `expectedVersion` on course update |
| Duplicate payment webhooks | HMAC, `payment_events.event_id` primary key, payment row lock |
| Two workers / crash mid-job | `FOR UPDATE SKIP LOCKED`; one sandbox email per `job_id` |
| Circular prerequisites | Advisory lock + recursive query |

With a real email provider, delivery becomes at-least-once: pass the job id as the provider's idempotency key.

## Security model
- scrypt password hashes. HS256 access tokens (15 min) with a fixed algorithm, implemented on `node:crypto` and unit-tested for tampering, expiry and `alg=none`. In production a maintained library such as `jose` would be a reasonable swap.
- The access token stays in memory. The refresh token is an httpOnly, SameSite=Strict cookie, rotated on use; reuse revokes the session family.
- Role and session are re-read from the database on every request, so logout and role changes apply immediately.
- Role check **and** resource check (ownership, collaborator duty, enrolment, lesson unlock).
- Zod validation on the server; sensitive write bodies are `.strict()`, so extra fields such as `score` are rejected.
- Safe error envelope with request id; query strings (signed tokens) are not logged.

## Trade-offs
| Choice | Why | Cost |
|---|---|---|
| Plain SQL with `pg`, no ORM | Locks, partial indexes and constraints stay explicit and reviewable | Row types are loose (`Row`), more hand-written SQL |
| PostgreSQL outbox instead of BullMQ | Job and business change commit atomically; fewer moving parts | Polling; less tooling. BullMQ is the next step at higher volume |
| Redis only for rate limiting | Measured need for caching has not been shown | No catalog cache |
| Local-disk storage and mock video | Runs with no credentials | Single host; no real streaming |
| Client-rendered pages | Simple auth with in-memory tokens | No server rendering of data |
| All-or-nothing MCQ scoring | Deterministic and easy to explain | No partial credit |

## Known scaling limits
Course reconcile and re-evaluation run in one transaction over all enrolments. The grading queue returns at most 100 rows and notifications 50, without paging. Catalog and user lists are paginated. Indexes follow the query shapes in the services; **no load test or query-plan measurement has been done**, so no performance claim is made for the API.
