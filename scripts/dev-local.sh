#!/usr/bin/env bash
# Starts everything the app needs locally: the Postgres container, the Ever Jobs
# API and the Next.js dev server. Stop it all with Ctrl+C (the database keeps running).
set -euo pipefail
cd "$(dirname "$0")/.."

DB_CONTAINER="${DB_CONTAINER:-tailorcv-dev-db}"
EVER_JOBS_DIR="${EVER_JOBS_DIR:-../jobs}"
EVER_JOBS_PORT="${EVER_JOBS_PORT:-3001}"

if ! docker ps >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

if [ "$(docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null)" != "true" ]; then
  echo "Starting database container $DB_CONTAINER..."
  docker start "$DB_CONTAINER" >/dev/null
fi
until docker exec "$DB_CONTAINER" pg_isready -q >/dev/null 2>&1; do sleep 1; done
echo "Database ready."

# Prisma's CLI only reads .env, which may point to a remote database. Use the
# local URL from .env.local explicitly, and never migrate without it.
LOCAL_DB_URL="$(grep -E '^DATABASE_URL=' .env.local 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)"
case "$LOCAL_DB_URL" in
  *127.0.0.1*|*localhost*)
    DATABASE_URL="$LOCAL_DB_URL" npx prisma migrate deploy >/dev/null \
      || echo "Warning: could not apply migrations." >&2 ;;
  *)
    echo ".env.local must set DATABASE_URL to a local database (127.0.0.1 or localhost)." >&2
    exit 1 ;;
esac

EVER_PID=""
if curl -s -o /dev/null "http://127.0.0.1:${EVER_JOBS_PORT}"; then
  echo "Ever Jobs already running on port ${EVER_JOBS_PORT}."
elif [ -d "$EVER_JOBS_DIR" ]; then
  echo "Starting Ever Jobs on port ${EVER_JOBS_PORT} (log: .ever-jobs.log)..."
  (cd "$EVER_JOBS_DIR" && PORT="$EVER_JOBS_PORT" NODE_ENV=development npx nest start api) > .ever-jobs.log 2>&1 &
  EVER_PID=$!
else
  echo "Ever Jobs folder not found at $EVER_JOBS_DIR; job search will not work." >&2
fi

cleanup() { [ -n "$EVER_PID" ] && kill "$EVER_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

npx next dev
