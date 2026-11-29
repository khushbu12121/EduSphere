#!/usr/bin/env bash
# Migration review gate: an already-merged migration must never be edited, renamed or deleted.
# Usage: scripts/check-migrations.sh <base-ref>
set -euo pipefail
changed=$(git diff --name-status "${1:?base ref}"...HEAD -- database/migrations | grep -vE '^A' || true)
if [ -n "$changed" ]; then
  echo "Existing migrations were changed. Add a new numbered migration instead:" >&2
  echo "$changed" >&2
  exit 1
fi
echo "Migrations OK"
