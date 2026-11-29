# Git and content governance (Assessment 10)

## Branches
- `main` is releasable. Work on `feat/…`, `fix/…`, `docs/…` branches and merge by pull request.
- Commit messages: `type(scope): summary`.

## Protect `main` (must be done in GitHub; it cannot be set from files)
Settings → Branches → add a rule for `main`:
1. Require a pull request with 1 approval and review from Code Owners (edit `.github/CODEOWNERS` first). A solo author cannot approve their own PR: ask a peer, or record this limitation.
2. Require status checks: `backend`, `python`, `frontend`, `security`, `end-to-end`, `migrations`.
3. Block force pushes and deletion.
Screenshot the rule as evidence.

## Migration review
- Never edit a merged migration (`scripts/check-migrations.sh` enforces this in CI). Add `002_description.sql`.
- Reviewer checks: locks on large tables, backfill, constraint validity on existing rows, and a written rollback or forward-fix note.

## Content versioning
- Assessment questions are immutable (database trigger). Each change is a new `assessment_versions` row; attempts keep the version they were taken on.
- Course edits increase `courses.version` and are recorded in `course_changes` (History tab).
- Limit: course and lesson history records what changed and who did it, but does not store full earlier content or support restore.
