# Deployment (Assessment 14)

**Status: configuration is provided and the compose file validates. Nothing has been deployed.** Live URL, HTTPS evidence and a container build are still to be produced.

## Steps on a Linux VM
1. Create a VM with Docker. Allow inbound 22, 80 and 443 only.
2. Point a DNS A record for your domain at it.
3. `git clone <repo> edusphere && cd edusphere`
4. `cp deploy/.env.production.example deploy/.env.production` and fill every value (`openssl rand -hex 32`).
5. `docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml up -d --build --wait`
6. Create the first admin:
   `docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml exec -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='a-long-password' api node --import tsx src/db/createAdmin.ts`
7. Check `https://<domain>`. Caddy obtains the certificate automatically.

Production starts with **no demo data**, hides demo logins, disables the payment simulator (paid courses then need a provider that sends the signed webhook), and refuses weak secrets.
For a public demo with synthetic data only, run the seed once with `-e ALLOW_DEMO_SEED=true … src/db/seed.ts`, and change or disable the demo accounts, whose password is public.

## Environments
Local: `docker-compose.yml`. Staging and production: the same production file with a separate host or project name, `.env` file and domain. Release flow: `.github/workflows/release.yml` (tag → images → staging → approval → production). The deploy job builds on the host from the tag; pulling the pushed registry images is a possible improvement.

## Private networking
`db`, `redis`, `analytics`, `api` and `worker` are only on the `internal` network. Only Caddy publishes ports. Verify on the VM with `ss -ltnp` and an external port scan.

## Backup and restore
```bash
C="docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml"
$C exec -T db pg_dump -U edusphere -Fc edusphere > backup.dump
$C exec -T db createdb -U edusphere restore_check
$C exec -T db pg_restore -U edusphere --no-owner --exit-on-error -d restore_check < backup.dump
$C exec -T db psql -U edusphere -d restore_check -c 'select count(*) from users'
$C exec -T db dropdb -U edusphere restore_check
```
Where `pg_dump` can reach the database directly, use `scripts/backup.sh` and `scripts/verify-restore.sh` (their local run is in `docs/evidence/backup-restore.txt`). Also back up the `files` volume, copy backups off the host, and schedule with cron. Scheduling and off-site copies are not configured.

## Monitoring
`/health`, `/ready` and `/metrics` on the API, plus JSON logs with request ids. In production these are internal: probe them with `$C exec api wget -qO- http://127.0.0.1:4000/metrics`. `scripts/healthcheck.sh` serves local use. External uptime checks and alerting still need to be set up.

## Rollback
Check out the previous tag and run step 5 again. Migrations are forward-only, so restore from backup if a schema change must be undone.
