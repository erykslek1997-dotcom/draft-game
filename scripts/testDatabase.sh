#!/usr/bin/env bash
# 2026-12-24: supabase/schema.sql on a throwaway local Postgres, with Supabase's roles stood in for:
# runs the file twice (it promises to be safe to run again), then posts as players, guests and strangers.
# Needs the postgresql-16 package. Usage: scripts/testDatabase.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=$(mktemp -d)
AS=(); if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; AS=(setpriv --reuid=postgres --regid=postgres --clear-groups); fi
trap '"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/db" stop -m immediate >/dev/null 2>&1 || true; rm -r "$DIR"' EXIT
"${AS[@]}" "$BIN/initdb" -D "$DIR/db" -U postgres -A trust >/dev/null
"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/db" -w -o "-k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
sql() { psql -h "$DIR" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
sql -f scripts/testDatabaseSetup.sql
sql -f supabase/schema.sql >/dev/null 2>&1 || sql -f supabase/schema.sql
sql -f supabase/schema.sql >/dev/null 2>"$DIR/again" || { cat "$DIR/again"; exit 1; }
npx tsx scripts/testDatabasePoints.ts > "$DIR/points.sql"
sql -f "$DIR/points.sql"
# the All-Time room the game opens today: its own cap and rounds
read -r CAP ROUNDS < <(npx tsx -e "import { CAP_LIMIT } from './src/engine/positions'; import { ROSTER_SIZE } from './src/engine/rosterConstants'; console.log(CAP_LIMIT, ROSTER_SIZE)")
sql -v cap="$CAP" -v rounds="$ROUNDS" -f scripts/testDatabase.sql
# and once more over real rows (a finished 160-pick room among them)
sql -c "select t.be('b'); select mp_create(1, 'Bob', 3, 8, 60, 16, $CAP, $ROUNDS); select mp_start(id) from mp_rooms; select mp_pick(id, n, 'p' || n) from mp_rooms, generate_series(1, 160) n order by n;" >/dev/null
sql -f supabase/schema.sql >/dev/null 2>"$DIR/again" || { cat "$DIR/again"; exit 1; }
echo "PASS: the file runs again over existing rows"
