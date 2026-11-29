## What changed and why

## Checklist
- [ ] Tests added or updated (success, invalid input, authorization, failure path)
- [ ] Authorization is enforced on the server for any new route
- [ ] Database change is a **new** numbered migration, reviewed for locking and backfill, with a rollback note
- [ ] Published assessment content is changed only through a new version
- [ ] `npm run openapi` re-run if routes or schemas changed
- [ ] No secrets or personal data
