#!/usr/bin/env bash
# Restores a dump into a temporary database and compares exact row counts with the source.
# Run while the source is quiet. Usage: DATABASE_URL=postgres://... scripts/verify-restore.sh file.dump
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL}"
dump="${1:?Usage: verify-restore.sh file.dump}"
base="${DATABASE_URL%/*}"
scratch="restore_check_$$"
psql -q "$base/postgres" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $scratch"
trap 'psql -q "$base/postgres" -c "DROP DATABASE $scratch WITH (FORCE)"' EXIT
pg_restore --no-owner --exit-on-error --dbname="$base/$scratch" "$dump"
counts() {
  for table in $(psql -tA "$1" -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1"); do
    echo "$table $(psql -tA "$1" -c "SELECT count(*) FROM $table")"
  done
}
if diff <(counts "$DATABASE_URL") <(counts "$base/$scratch"); then
  echo "Restore verified: $(counts "$base/$scratch" | wc -l) tables match."
  counts "$base/$scratch"
else
  echo "Restore verification FAILED" >&2
  exit 1
fi
