#!/usr/bin/env bash
# Minimal monitoring probe for cron or an uptime tool. Usage: scripts/healthcheck.sh [api-base-url]
set -euo pipefail
base="${1:-http://localhost:4000}"
curl -fsS --max-time 5 "$base/health" >/dev/null
curl -fsS --max-time 5 "$base/ready" >/dev/null
curl -fsS --max-time 5 "$base/metrics"
