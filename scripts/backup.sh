#!/usr/bin/env bash
# Usage: DATABASE_URL=postgres://... scripts/backup.sh [output-directory]
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL}"
dir="${1:-backups}"
mkdir -p "$dir"
file="$dir/edusphere-$(date -u +%Y%m%dT%H%M%SZ).dump"
umask 077
pg_dump --format=custom --no-owner --file="$file" "$DATABASE_URL"
pg_restore --list "$file" >/dev/null
echo "$file"
