#!/usr/bin/env bash
# Runs the database tests on a throw-away local PostgreSQL cluster (nothing touches Supabase).
#   usage:  sudo tests/db/run.sh        (needs PostgreSQL server binaries; uses a temp dir)
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
WORK="$(mktemp -d /tmp/mylove-pgtest.XXXXXX)"
PORT=54329
cp -r "$REPO/schema.sql" "$REPO/migrations" "$REPO/tests" "$WORK/"
chown -R postgres:postgres "$WORK"
run_pg() { runuser -u postgres -- "$@"; }
PSQL="run_pg $PGBIN/psql -h $WORK -p $PORT -U postgres -d mylove -v ON_ERROR_STOP=1 -q"

run_pg "$PGBIN/initdb" -D "$WORK/data" -A trust -U postgres >/dev/null
run_pg "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/pg.log" -w start >/dev/null
trap 'run_pg "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true' EXIT
run_pg "$PGBIN/createdb" -h "$WORK" -p $PORT -U postgres mylove

step() { echo; echo "== $*"; }

step "1. Supabase stand-in (roles, auth.uid, storage, realtime)"
$PSQL -f "$WORK/tests/db/00_supabase_stub.sql"

step "2. ORIGINAL schema.sql, exactly as in the repository"
if [ -f "$PGBIN/../../../share/postgresql/$(basename "$(dirname "$PGBIN")")/extension/pgcrypto.control" ] || \
   [ -f "/usr/share/postgresql/$(basename "$(dirname "$PGBIN")")/extension/pgcrypto.control" ]; then
  $PSQL -f "$WORK/schema.sql" >/dev/null
else
  echo "(pgcrypto extension not installed here: skipping only its CREATE EXTENSION line; gen_random_uuid is built in)"
  grep -v 'create extension if not exists pgcrypto' "$WORK/schema.sql" > "$WORK/schema_nopgcrypto.sql"
  $PSQL -f "$WORK/schema_nopgcrypto.sql" >/dev/null
fi
echo "ok"

step "3. Seed 'old' data created before the upgrade"
$PSQL -f "$WORK/tests/db/01_seed_old_data.sql"
BEFORE="$($PSQL -At -c "select md5(string_agg(id::text||couple_id::text||sender_id::text||body||created_at::text, '|' order by id)) from public.messages")"
echo "old messages fingerprint: $BEFORE"

step "4. Apply migration 001 (first run)"
$PSQL -f "$WORK/migrations/001_chat_upgrade.sql" >/dev/null && echo "ok"

step "4b. Apply migration 002 (media + reactions)"
$PSQL -f "$WORK/migrations/002_chat_media_reactions.sql" >/dev/null && echo "ok"

step "4c. Apply migration 004 (profile photo, names, home picture)"
$PSQL -f "$WORK/migrations/004_profile_and_home_picture.sql" >/dev/null && echo "ok"

step "4d. Apply migration 005 (edit / hide memories, gifts, dates)"
$PSQL -f "$WORK/migrations/005_edit_delete_items.sql" >/dev/null && echo "ok"

step "4e. Apply migration 006 (any file type)"
$PSQL -f "$WORK/migrations/006_any_file_type.sql" >/dev/null && echo "ok"

step "5. Apply ALL migrations AGAIN (must be idempotent)"
$PSQL -f "$WORK/migrations/001_chat_upgrade.sql" >/dev/null && $PSQL -f "$WORK/migrations/002_chat_media_reactions.sql" >/dev/null && $PSQL -f "$WORK/migrations/004_profile_and_home_picture.sql" >/dev/null && $PSQL -f "$WORK/migrations/005_edit_delete_items.sql" >/dev/null && echo "ok"

$PSQL -f "$WORK/migrations/006_any_file_type.sql" >/dev/null && echo "PASS  006 is idempotent"

step "6. Old data survived the upgrade unchanged?"
AFTER="$($PSQL -At -c "select md5(string_agg(id::text||couple_id::text||sender_id::text||body||created_at::text, '|' order by id)) from public.messages where id in ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1')")"
OLD_ONLY="$($PSQL -At -c "select md5(string_agg(id::text||couple_id::text||sender_id::text||body||created_at::text, '|' order by id)) from public.messages")"
[ "$BEFORE" = "$OLD_ONLY" ] && echo "PASS  existing messages are byte-for-byte identical" || { echo "FAIL  existing messages changed"; exit 1; }

step "7. Security + behaviour tests (real roles, fake JWT subjects)"
$PSQL -f "$WORK/tests/db/02_rls_tests.sql" | tee "$WORK/result.txt"
grep -q 'ALL DB TESTS PASSED' "$WORK/result.txt"

step "8. ROLLBACK works and keeps every message"
$PSQL -f "$WORK/migrations/006_any_file_type_rollback.sql" >/dev/null
FILES_KEPT="$($PSQL -At -c "select count(*) from public.messages where media_type = 'application/pdf'")"
echo "file messages kept by rollback 006: $FILES_KEPT"; [ "$FILES_KEPT" -ge 1 ]
BK="$($PSQL -At -c "select array_length(allowed_mime_types,1) from storage.buckets where id='couple-media'")"; echo "bucket types after rollback 006: $BK"; [ "$BK" = "8" ]
$PSQL -f "$WORK/migrations/005_edit_delete_items_rollback.sql" >/dev/null
P5="$($PSQL -At -c "select count(*) from pg_policies where policyname in ('authors change own posts','senders change own gifts','creators change own dates')")"
echo "item policies left after rollback 005: $P5"; [ "$P5" = "0" ]
HIST="$($PSQL -At -c "select count(*) from public.item_edits")"; echo "edit history kept after rollback 005: $HIST"; [ "$HIST" -ge 6 ]
$PSQL -f "$WORK/migrations/004_profile_and_home_picture_rollback.sql" >/dev/null
P4="$($PSQL -At -c "select count(*) from pg_policies where policyname in ('members update own profile','members update home picture')")"
echo "profile policies left after rollback 004: $P4"; [ "$P4" = "0" ]
AV_KEPT="$($PSQL -At -c "select count(*) from public.couple_members where avatar_path is not null")"
echo "profile photos kept by rollback 004: $AV_KEPT"; [ "$AV_KEPT" -ge 1 ]
$PSQL -f "$WORK/migrations/002_chat_media_reactions_rollback.sql" >/dev/null
RTAB="$($PSQL -At -c "select count(*) from information_schema.tables where table_schema='public' and table_name='message_reactions'")"
echo "reactions tables left after rollback 002: $RTAB"; [ "$RTAB" = "0" ]
MEDIA_KEPT="$($PSQL -At -c "select count(*) from public.messages where media_path is not null")"
echo "photo messages kept by rollback 002: $MEDIA_KEPT"; [ "$MEDIA_KEPT" -ge 1 ]
$PSQL -f "$WORK/migrations/001_chat_upgrade_rollback.sql" >/dev/null
KEPT="$($PSQL -At -c "select count(*) from public.messages")"
COLS="$($PSQL -At -c "select count(*) from information_schema.columns where table_schema='public' and table_name='messages' and column_name in ('edited_at','deleted_at','reply_to_id')")"
TABS="$($PSQL -At -c "select count(*) from information_schema.tables where table_schema='public' and table_name in ('message_reads','member_presence')")"
echo "messages kept: $KEPT   new columns left: $COLS   new tables left: $TABS"
[ "$COLS" = "0" ] && [ "$TABS" = "0" ] && [ "$KEPT" -ge 2 ] && echo "PASS  rollback restored the original shape" || { echo "FAIL rollback"; exit 1; }

step "9. Re-apply both migrations after rollback"
$PSQL -f "$WORK/migrations/001_chat_upgrade.sql" >/dev/null && $PSQL -f "$WORK/migrations/002_chat_media_reactions.sql" >/dev/null && $PSQL -f "$WORK/migrations/004_profile_and_home_picture.sql" >/dev/null && $PSQL -f "$WORK/migrations/005_edit_delete_items.sql" >/dev/null && echo "PASS  migrations re-apply cleanly after rollback"
$PSQL -f "$WORK/migrations/006_any_file_type.sql" >/dev/null && echo "PASS  006 re-applies after its rollback"

echo; echo "ALL DATABASE CHECKS PASSED"
