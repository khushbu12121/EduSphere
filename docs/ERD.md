# Database ER diagram

Generated from the migrated PostgreSQL schema. Constraints, indexes and the immutability trigger are in `database/migrations/001_init.sql`.

```mermaid
erDiagram
  roles ||--o{ users : "role"
  users ||--o{ refresh_tokens : "user_id"
  users ||--o{ courses : "instructor_id"
  courses ||--o{ course_collaborators : "course_id"
  users ||--o{ course_collaborators : "user_id"
  courses ||--o{ course_prerequisites : "course_id"
  courses ||--o{ course_prerequisites : "prerequisite_id"
  courses ||--o{ topics : "course_id"
  users ||--o{ files : "owner_id"
  files ||--o{ lessons : "file_id"
  topics ||--o{ lessons : "topic_id"
  courses ||--o{ enrollments : "course_id"
  users ||--o{ enrollments : "user_id"
  enrollments ||--o{ lesson_progress : "enrollment_id"
  lessons ||--o{ lesson_progress : "lesson_id"
  courses ||--o{ assessments : "course_id"
  assessment_versions ||--o{ assessments : "current_version_id"
  topics ||--o{ assessments : "topic_id"
  assessments ||--o{ assessment_versions : "assessment_id"
  users ||--o{ assessment_versions : "created_by"
  assessment_versions ||--o{ questions : "version_id"
  assessments ||--o{ attempts : "assessment_id"
  users ||--o{ attempts : "user_id"
  assessment_versions ||--o{ attempts : "version_id"
  courses ||--o{ assignments : "course_id"
  assignments ||--o{ rubric_criteria : "assignment_id"
  assignments ||--o{ submissions : "assignment_id"
  files ||--o{ submissions : "file_id"
  users ||--o{ submissions : "user_id"
  users ||--o{ grades : "grader_id"
  submissions ||--o{ grades : "submission_id"
  rubric_criteria ||--o{ rubric_scores : "criterion_id"
  grades ||--o{ rubric_scores : "grade_id"
  enrollments ||--o{ certificates : "enrollment_id"
  users ||--o{ notifications : "user_id"
  outbox_jobs ||--o{ sandbox_emails : "job_id"
  courses ||--o{ payments : "course_id"
  users ||--o{ payments : "user_id"
  users ||--o{ course_changes : "actor_id"
  courses ||--o{ course_changes : "course_id"
  users ||--o{ audit_log : "actor_id"
  courses ||--o{ learning_events : "course_id"
  users ||--o{ learning_events : "user_id"
  assessment_versions {
    int4 id PK
    int4 assessment_id FK
    int4 version
    int4 created_by FK
    timestamptz created_at
  }
  assessments {
    int4 id PK
    int4 course_id FK
    int4 topic_id FK
    text title
    int4 max_attempts
    int4 pass_percent
    int4 time_limit_min
    timestamptz available_from
    timestamptz due_at
    bool is_required
    int4 current_version_id FK
  }
  assignments {
    int4 id PK
    int4 course_id FK
    text title
    text instructions
    timestamptz due_at
    bool allow_late
    int4 pass_percent
    bool is_required
  }
  attempts {
    int4 id PK
    int4 assessment_id FK
    int4 version_id FK
    int4 user_id FK
    int4 attempt_no
    text status
    timestamptz started_at
    timestamptz expires_at
    timestamptz submitted_at
    jsonb answers
    int4 score
    int4 max_score
    int4 percent
    bool passed
  }
  audit_log {
    int4 id PK
    int4 actor_id FK
    text action
    text entity
    int4 entity_id
    jsonb details
    timestamptz created_at
  }
  certificates {
    int4 id PK
    int4 enrollment_id FK
    text serial
    text learner_name
    text course_title
    timestamptz issued_at
    timestamptz revoked_at
    text revoke_reason
  }
  course_changes {
    int4 id PK
    int4 course_id FK
    int4 actor_id FK
    text action
    jsonb details
    timestamptz created_at
  }
  course_collaborators {
    int4 course_id PK
    int4 user_id PK
    text duty PK
  }
  course_prerequisites {
    int4 course_id PK
    int4 prerequisite_id PK
  }
  courses {
    int4 id PK
    text title
    text description
    text category
    text level
    text status
    int4 price_cents
    bool sequential
    int4 instructor_id FK
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  enrollments {
    int4 id PK
    int4 user_id FK
    int4 course_id FK
    text status
    timestamptz enrolled_at
    timestamptz completed_at
  }
  files {
    int4 id PK
    int4 owner_id FK
    text name
    text mime
    int4 size_bytes
    text sha256
    text storage_key
    timestamptz created_at
  }
  grades {
    int4 id PK
    int4 submission_id FK
    int4 grader_id FK
    int4 score
    int4 max_score
    text feedback
    int4 version
    timestamptz graded_at
  }
  learning_events {
    int4 id PK
    int4 user_id FK
    int4 course_id FK
    text type
    timestamptz created_at
  }
  lesson_progress {
    int4 enrollment_id PK
    int4 lesson_id PK
    int4 position_seconds
    timestamptz completed_at
    timestamptz updated_at
  }
  lessons {
    int4 id PK
    int4 topic_id FK
    text title
    int4 position
    text type
    text content
    text video_ref
    int4 file_id FK
    int4 duration_min
    bool is_required
  }
  notifications {
    int4 id PK
    int4 user_id FK
    text title
    text body
    text link
    text dedupe_key
    timestamptz read_at
    timestamptz created_at
  }
  outbox_jobs {
    int4 id PK
    text type
    jsonb payload
    text dedupe_key
    text status
    int4 attempts
    text last_error
    timestamptz run_after
    timestamptz created_at
  }
  payment_events {
    text event_id PK
    text provider_ref
    timestamptz received_at
  }
  payments {
    int4 id PK
    int4 user_id FK
    int4 course_id FK
    text provider_ref
    int4 amount_cents
    text status
    timestamptz created_at
  }
  questions {
    int4 id PK
    int4 version_id FK
    text question_key
    int4 position
    text prompt
    text type
    jsonb options
    jsonb correct
    int4 points
  }
  refresh_tokens {
    int4 id PK
    int4 user_id FK
    text family_id
    text token_hash
    timestamptz expires_at
    timestamptz revoked_at
    timestamptz created_at
  }
  roles {
    text name PK
    text description
  }
  rubric_criteria {
    int4 id PK
    int4 assignment_id FK
    text label
    int4 max_points
    int4 position
  }
  rubric_scores {
    int4 grade_id PK
    int4 criterion_id PK
    int4 points
  }
  sandbox_emails {
    int4 id PK
    int4 job_id FK
    text to_email
    text subject
    text body
    timestamptz sent_at
  }
  submissions {
    int4 id PK
    int4 assignment_id FK
    int4 user_id FK
    int4 revision
    text body
    int4 file_id FK
    bool is_late
    text status
    text idempotency_key
    text request_hash
    timestamptz submitted_at
  }
  topics {
    int4 id PK
    int4 course_id FK
    text title
    int4 position
  }
  users {
    int4 id PK
    text name
    text email
    text password_hash
    text role FK
    bool is_active
    timestamptz created_at
  }
```
