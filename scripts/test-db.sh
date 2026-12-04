#!/usr/bin/env bash
# Runs every migration on a throwaway local Postgres, then the security tests.
# Needs postgres + psql on PATH (brew install postgresql). No Docker required.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR=$(mktemp -d)
PORT=${PGTEST_PORT:-55432}
initdb -D "$DIR/data" -U postgres --auth=trust >/dev/null
pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses='' -c wal_level=logical" -l "$DIR/log" start -w >/dev/null
trap 'pg_ctl -D "$DIR/data" stop -m immediate >/dev/null 2>&1; rm -rf "$DIR"' EXIT

PSQL=(psql -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do
  case "$f" in *expire_stale_orders*) continue ;; esac # pg_cron is not available locally
  "${PSQL[@]}" -f "$f"
done
"${PSQL[@]}" -f supabase/seed.sql
"${PSQL[@]}" -o /dev/null -f supabase/tests/security_test.sql
echo "Database security tests passed."
