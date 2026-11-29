# EduSphere LMS

A full-stack Learning Management System (LMS) for online learning, course authoring, assessments, assignments, grading, certificates, analytics, and administration.

## Overview

EduSphere provides a centralized platform for learners, instructors, authors, assessors, and administrators.

### Key Features

- **Authentication & Role-Based Access Control** — role-specific dashboards and permissions
- **Course Catalog & Enrollment** — browse, search, enroll, and access courses
- **Learning Progress** — lesson completion, progress tracking, and prerequisite enforcement
- **Assessments** — MCQ quizzes, server-side scoring, attempt limits, and question management
- **Assignments** — submissions, revisions, grading rubrics, and assessor feedback
- **Certificates** — automatic issuance after course requirements are completed, with verification pages
- **Course Authoring** — create courses, topics, lessons, assessments, and assignments
- **CSV Question Import** — import assessment questions from CSV files
- **Analytics** — learner progress, engagement, risk indicators, and cohort analytics
- **Notifications** — in-app notifications and a sandbox email outbox
- **Administration** — users, roles, audit logs, and operational management
- **Calendar Export** — export deadlines through `.ics`
- **Payment Sandbox** — simulated checkout with webhook verification and idempotency
- **Security** — validation, rate limiting, audit logging, and role enforcement

## Technology Stack

| Layer          | Technologies                                        |
| -------------- | --------------------------------------------------- |
| Frontend       | Next.js App Router, React, TypeScript, Tailwind CSS |
| API            | Node.js, Express, TypeScript                        |
| Database       | PostgreSQL 16                                       |
| Analytics      | Python, FastAPI                                     |
| Cache / Queue  | Redis                                               |
| Validation     | Zod                                                 |
| Testing        | Vitest, pytest, Playwright                          |
| Infrastructure | Docker Compose                                      |
| CI/CD          | GitHub Actions                                      |

## Architecture

```text
┌─────────────────────┐
│   Next.js Frontend │
│   React + TypeScript│
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│   Express API       │
│ Authentication      │
│ Business Rules      │
│ Authorization       │
└──────┬──────┬───────┘
       │      │
       ▼      ▼
┌──────────┐ ┌──────────────┐
│PostgreSQL│ │ FastAPI      │
│Database  │ │ Analytics    │
└──────────┘ └──────────────┘
       │
       ▼
    Redis
```

The Express API owns application business rules and authorization. PostgreSQL is the primary source of truth. The analytics service provides analytical functionality.

## Getting Started

### Prerequisites

- Docker Desktop
- Docker Compose v2

### Start the application

From the repository root:

```bash
docker compose up --build
```

Docker Compose starts the database, Redis, seed process, API, analytics service, worker, and frontend.

### Local URLs

| Service           | URL                                                              |
| ----------------- | ---------------------------------------------------------------- |
| Frontend          | [http://localhost:3001](http://localhost:3001)                   |
| API               | [http://localhost:4001](http://localhost:4001)                   |
| API Documentation | [http://localhost:4001/api/docs](http://localhost:4001/api/docs) |
| API Health        | [http://localhost:4001/ready](http://localhost:4001/ready)       |
| API Metrics       | [http://localhost:4001/metrics](http://localhost:4001/metrics)   |

### Stop the application

```bash
docker compose down
```

### Reset demo data

**Warning:** This deletes the local database volume and resets all data.

```bash
docker compose down -v
docker compose up --build
```

## Demo Accounts

All demo accounts use the password:

```text
Demo@12345
```

| Account                                               | Role            |
| ----------------------------------------------------- | --------------- |
| `learner@edusphere.test`                              | Learner         |
| `instructor@edusphere.test`                           | Instructor      |
| `author@edusphere.test`                               | Author          |
| `assessor@edusphere.test`                             | Assessor        |
| `admin@edusphere.test`                                | Administrator   |
| `student1@edusphere.test` – `student4@edusphere.test` | Sample learners |

The login page provides demo account buttons for convenient testing.

> Demo accounts and synthetic data are intended for local development and evaluation only.

## Running Tests

### Backend

```bash
cd backend
npm test
npm run test:http
npm run typecheck
npm run openapi
```

### Analytics

```bash
cd analytics
pytest -v
python benchmark.py
```

### Frontend

```bash
cd frontend
npm test
npm run build
npm run typecheck
```

### End-to-End Tests

Start the application with fresh demo data, then run:

```bash
pip install playwright
playwright install chromium
```

From the repository root:

```bash
BASE_URL=http://localhost:3001 python e2e/journeys.py
```

On Windows PowerShell:

```powershell
$env:BASE_URL="http://localhost:3001"
python e2e\journeys.py
```

The E2E journey covers login validation, learner flows, catalog search, lesson completion, quiz interactions, assignments, grading, certificates, notifications, instructor course creation, assessment import, analytics, administration, and mobile navigation.

Some steps are state-aware and may be skipped when demo data already contains completed actions, submissions, or unavailable prerequisites.

## CI

GitHub Actions automatically runs project checks on pushes and pull requests.

The CI pipeline includes:

- Backend checks
- Python tests
- Frontend checks
- Security checks
- Database migrations
- End-to-end browser tests

Latest verified CI run: **Passed**.

## How to Explore the Application

| Feature          | Demo flow                                                      |
| ---------------- | -------------------------------------------------------------- |
| Login & RBAC     | Use the demo login buttons                                     |
| Course catalog   | Search for a course                                            |
| Enrollment       | Enroll in a course                                             |
| Lessons          | Open a lesson and mark it complete                             |
| Prerequisites    | Try accessing a course before completing required courses      |
| Quiz             | Start an assessment and submit answers                         |
| Assignment       | Submit an assignment                                           |
| Grading          | Login as assessor and grade submissions                        |
| Certificate      | Complete course requirements and view certificate verification |
| Payment          | Use the sandbox checkout flow                                  |
| Course authoring | Create a course, topic, lesson, and publish                    |
| CSV import       | Import `analytics/samples/questions.csv`                       |
| Analytics        | View course analytics and progress                             |
| Administration   | Explore users, roles, and audit logs                           |
| Notifications    | View learner notifications                                     |
| Calendar         | Export deadlines as `.ics`                                     |

## Mocked Integrations

Some integrations are intentionally simulated for safe local testing.

| Integration    | Implementation                                  |
| -------------- | ----------------------------------------------- |
| Video playback | Mock player; no real video stream               |
| Payments       | Sandbox checkout; no real payments or card data |
| Email          | Sandbox outbox; emails are not sent externally  |
| Object storage | Local storage / Docker volume                   |
| Calendar       | `.ics` file export                              |

## Known Limitations

- No production deployment or public live URL.
- Video playback is simulated.
- Payments are sandbox-only.
- Emails are recorded in the sandbox outbox rather than sent externally.
- File uploads have a 2 MB limit and are not virus-scanned.
- Password reset and email verification are not implemented.
- Some course and assessment settings cannot yet be edited after creation.
- Content history records changes but does not restore previous versions.
- No formal accessibility audit or load testing has been completed.

## Repository Structure

```text
EduSphere/
├── backend/       Express API, services, database logic and tests
├── frontend/      Next.js application
├── analytics/     FastAPI analytics service and Python tests
├── e2e/           Playwright browser journeys
├── database/      SQL migrations
├── deploy/        Production deployment configuration
├── scripts/       Security, backup and restore utilities
├── docs/          Architecture, API, guides and evidence
└── docker-compose.yml
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database ER Diagram](docs/ERD.md)
- [API Documentation](docs/API.md)
- [Project Status](docs/STATUS.md)
- [Assessment Coverage](docs/ASSESSMENTS.md)
- [Demo Script](docs/DEMO.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Governance](docs/GOVERNANCE.md)
- [Incident Documentation](docs/INCIDENTS.md)
- [Evidence & Verification](docs/evidence/README.md)

## AI Assistance

AI coding assistance was used during development. All implementation decisions, testing, security, correctness, licensing, and project explanations remain the responsibility of the developer.
