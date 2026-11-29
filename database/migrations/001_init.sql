-- EduSphere initial schema. PostgreSQL is the single system of record.
CREATE TABLE roles (name text PRIMARY KEY, description text NOT NULL);
INSERT INTO roles VALUES
 ('learner','Enrols and learns'), ('instructor','Owns and runs courses'),
 ('author','Authors content on assigned courses'), ('assessor','Grades work on assigned courses'),
 ('admin','Platform administration');

CREATE TABLE users (
  id serial PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL REFERENCES roles(name),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

CREATE TABLE refresh_tokens (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE courses (
  id serial PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'General',
  level text NOT NULL DEFAULT 'beginner' CHECK (level IN ('beginner','intermediate','advanced')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  price_cents int NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  sequential boolean NOT NULL DEFAULT true,
  instructor_id int NOT NULL REFERENCES users(id),
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX courses_catalog_idx ON courses (status, category, level);
CREATE INDEX courses_instructor_idx ON courses (instructor_id);

CREATE TABLE course_collaborators (
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duty text NOT NULL CHECK (duty IN ('author','assessor')),
  PRIMARY KEY (course_id, user_id, duty)
);

CREATE TABLE course_prerequisites (
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  prerequisite_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (course_id, prerequisite_id),
  CHECK (course_id <> prerequisite_id)
);

CREATE TABLE topics (
  id serial PRIMARY KEY,
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  position int NOT NULL,
  UNIQUE (course_id, position)
);

CREATE TABLE files (
  id serial PRIMARY KEY,
  owner_id int NOT NULL REFERENCES users(id),
  name text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lessons (
  id serial PRIMARY KEY,
  topic_id int NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  title text NOT NULL,
  position int NOT NULL,
  type text NOT NULL CHECK (type IN ('video','article','file')),
  content text NOT NULL DEFAULT '',
  video_ref text,
  file_id int REFERENCES files(id),
  duration_min int NOT NULL DEFAULT 5 CHECK (duration_min > 0),
  is_required boolean NOT NULL DEFAULT true,
  UNIQUE (topic_id, position)
);

CREATE TABLE enrollments (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  course_id int NOT NULL REFERENCES courses(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (user_id, course_id)
);
CREATE INDEX enrollments_course_idx ON enrollments (course_id);

CREATE TABLE lesson_progress (
  enrollment_id int NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  lesson_id int NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position_seconds int NOT NULL DEFAULT 0 CHECK (position_seconds >= 0),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (enrollment_id, lesson_id)
);

CREATE TABLE assessments (
  id serial PRIMARY KEY,
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id int REFERENCES topics(id) ON DELETE SET NULL,
  title text NOT NULL,
  max_attempts int NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 20),
  pass_percent int NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 0 AND 100),
  time_limit_min int CHECK (time_limit_min > 0),
  available_from timestamptz,
  due_at timestamptz,
  is_required boolean NOT NULL DEFAULT true,
  current_version_id int
);
CREATE INDEX assessments_course_idx ON assessments (course_id);

CREATE TABLE assessment_versions (
  id serial PRIMARY KEY,
  assessment_id int NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  version int NOT NULL,
  created_by int NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, version)
);
ALTER TABLE assessments ADD CONSTRAINT assessments_current_version_fk
  FOREIGN KEY (current_version_id) REFERENCES assessment_versions(id);

CREATE TABLE questions (
  id serial PRIMARY KEY,
  version_id int NOT NULL REFERENCES assessment_versions(id) ON DELETE CASCADE,
  question_key text NOT NULL,
  position int NOT NULL,
  prompt text NOT NULL,
  type text NOT NULL CHECK (type IN ('single','multiple')),
  options jsonb NOT NULL,
  correct jsonb NOT NULL,
  points int NOT NULL CHECK (points > 0),
  UNIQUE (version_id, question_key)
);

-- Governance: published question content is immutable. Corrections create a new version.
CREATE FUNCTION forbid_question_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'questions are immutable; publish a new assessment version';
END $$;
CREATE TRIGGER questions_immutable BEFORE UPDATE ON questions
  FOR EACH ROW EXECUTE FUNCTION forbid_question_update();

CREATE TABLE attempts (
  id serial PRIMARY KEY,
  assessment_id int NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  version_id int NOT NULL REFERENCES assessment_versions(id),
  user_id int NOT NULL REFERENCES users(id),
  attempt_no int NOT NULL CHECK (attempt_no > 0),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','graded','expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  submitted_at timestamptz,
  answers jsonb,
  score int,
  max_score int,
  percent int CHECK (percent BETWEEN 0 AND 100),
  passed boolean,
  UNIQUE (assessment_id, user_id, attempt_no)
);
-- At most one open attempt per learner per assessment, even under concurrent requests.
CREATE UNIQUE INDEX attempts_one_open_uq ON attempts (assessment_id, user_id) WHERE status = 'in_progress';

CREATE TABLE assignments (
  id serial PRIMARY KEY,
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  instructions text NOT NULL,
  due_at timestamptz,
  allow_late boolean NOT NULL DEFAULT false,
  pass_percent int NOT NULL DEFAULT 50 CHECK (pass_percent BETWEEN 0 AND 100),
  is_required boolean NOT NULL DEFAULT true
);
CREATE INDEX assignments_course_idx ON assignments (course_id);

CREATE TABLE rubric_criteria (
  id serial PRIMARY KEY,
  assignment_id int NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  label text NOT NULL,
  max_points int NOT NULL CHECK (max_points > 0),
  position int NOT NULL
);

CREATE TABLE submissions (
  id serial PRIMARY KEY,
  assignment_id int NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id),
  revision int NOT NULL,
  body text NOT NULL,
  file_id int REFERENCES files(id),
  is_late boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','graded','returned')),
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, user_id, revision),
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE grades (
  id serial PRIMARY KEY,
  submission_id int NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  grader_id int NOT NULL REFERENCES users(id),
  score int NOT NULL CHECK (score >= 0),
  max_score int NOT NULL CHECK (max_score > 0),
  feedback text NOT NULL,
  version int NOT NULL DEFAULT 1,
  graded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (score <= max_score)
);

CREATE TABLE rubric_scores (
  grade_id int NOT NULL REFERENCES grades(id) ON DELETE CASCADE,
  criterion_id int NOT NULL REFERENCES rubric_criteria(id) ON DELETE CASCADE,
  points int NOT NULL CHECK (points >= 0),
  PRIMARY KEY (grade_id, criterion_id)
);

CREATE TABLE certificates (
  id serial PRIMARY KEY,
  enrollment_id int NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
  serial text NOT NULL UNIQUE,
  learner_name text NOT NULL,
  course_title text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoke_reason text
);

CREATE TABLE notifications (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  dedupe_key text NOT NULL UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- Transactional outbox: jobs are written in the same transaction as the business change.
CREATE TABLE outbox_jobs (
  id serial PRIMARY KEY,
  type text NOT NULL,
  payload jsonb NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  run_after timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_pending_idx ON outbox_jobs (run_after) WHERE status = 'pending';

CREATE TABLE sandbox_emails (
  id serial PRIMARY KEY,
  job_id int NOT NULL UNIQUE REFERENCES outbox_jobs(id) ON DELETE CASCADE,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  course_id int NOT NULL REFERENCES courses(id),
  provider_ref text NOT NULL UNIQUE,
  amount_cents int NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX payments_one_pending_uq ON payments (user_id, course_id) WHERE status = 'pending';

CREATE TABLE payment_events (
  event_id text PRIMARY KEY,
  provider_ref text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_changes (
  id serial PRIMARY KEY,
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  actor_id int NOT NULL REFERENCES users(id),
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id serial PRIMARY KEY,
  actor_id int REFERENCES users(id),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id int NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_events (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id int NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX learning_events_idx ON learning_events (course_id, user_id, created_at DESC);
