#!/usr/bin/env bash
# Proves the disaster-recovery path: a brand-new empty database + schema.sql + migrations + restore-data.sql
# brings back every row. Runs on a throw-away local PostgreSQL (nothing touches Supabase).
#   sudo DATA=/path/to/data.json bash tests/db/restore_test.sh        (default: tests/db/fixture-data.json)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="${DATA:-$REPO/tests/db/fixture-data.json}"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
WORK="$(mktemp -d /tmp/mylove-restore.XXXXXX)"; PORT=54330
cp -r "$REPO/schema.sql" "$REPO/migrations" "$REPO/tests" "$WORK/"; cp "$DATA" "$WORK/data.json"
node "$REPO/tools/make-restore-sql.mjs" "$WORK/data.json" "$WORK/restore.sql" >/dev/null
chown -R postgres:postgres "$WORK"
run_pg() { runuser -u postgres -- "$@"; }
PSQL="run_pg $PGBIN/psql -h $WORK -p $PORT -U postgres -d mylove -v ON_ERROR_STOP=1 -q"
run_pg "$PGBIN/initdb" -D "$WORK/data" -A trust -U postgres >/dev/null
run_pg "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/pg.log" -w start >/dev/null
trap 'run_pg "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true' EXIT
run_pg "$PGBIN/createdb" -h "$WORK" -p $PORT -U postgres mylove
fail() { echo "FAIL  $*"; exit 1; }

$PSQL -f "$WORK/tests/db/00_supabase_stub.sql"
grep -v 'create extension if not exists pgcrypto' "$WORK/schema.sql" > "$WORK/schema2.sql"
$PSQL -f "$WORK/schema2.sql" >/dev/null
for m in 001_chat_upgrade 002_chat_media_reactions 003_lock_down_trigger_function 004_profile_and_home_picture 005_edit_delete_items; do $PSQL -f "$WORK/migrations/$m.sql" >/dev/null; done
echo "PASS  empty database built from schema.sql + migrations 001-005"

# two NEW accounts (new ids, like a new Supabase project)
$PSQL -c "insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','new1@example.test'),('22222222-2222-4222-8222-222222222222','new2@example.test')"
set +e; $PSQL -f "$WORK/restore.sql" >"$WORK/out0.txt" 2>&1; rc=$?; set -e
[ $rc -ne 0 ] && grep -q "Paste the new UUID" "$WORK/out0.txt" && echo "PASS  refuses to run until the new account ids are pasted" || fail "placeholder guard"
python3 - "$WORK/restore.sql" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p,encoding="utf8").read()
ids=iter(["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"])
s=re.sub(r"'PASTE-THE-NEW-UUID-OF-[A-Z0-9-]*-HERE'",lambda m:"'"+next(ids)+"'",s)
open(p,"w",encoding="utf8").write(s)
PY
$PSQL -f "$WORK/restore.sql" 2>"$WORK/out1.txt" || { cat "$WORK/out1.txt"; fail "restore failed"; }
echo "PASS  restore ran"

python3 - "$WORK/data.json" > "$WORK/expect.txt" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
for t in ["couples","couple_members","messages","message_edits","message_reactions","message_reads","posts","gifts","special_dates","item_edits","member_presence"]:
    print(t, len(d.get(t,[])))
PY
while read t n; do
  got="$($PSQL -At -c "select count(*) from public.$t")"
  [ "$got" = "$n" ] && echo "PASS  $t: $got rows" || fail "$t expected $n, got $got"
done < "$WORK/expect.txt"

python3 - "$WORK/data.json" > "$WORK/bodies.txt" <<'PY'
import json,sys,hashlib
d=json.load(open(sys.argv[1]))
s="|".join(f"{m['id']}{m['body'] or ''}{m.get('media_path') or ''}{str(bool(m.get('deleted_at'))).lower()}" for m in sorted(d['messages'],key=lambda m:m['id']))
print(hashlib.md5(s.encode()).hexdigest())
PY
GOT="$($PSQL -At -c "select md5(string_agg(id::text||coalesce(body,'')||coalesce(media_path,'')||(deleted_at is not null)::text, '|' order by id::text) ) from public.messages")"
[ "$GOT" = "$(cat "$WORK/bodies.txt")" ] && echo "PASS  every message text, media path and deleted flag identical" || fail "message content differs"
$PSQL -At -c "select count(*) from public.messages where sender_id not in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')" | grep -qx 0 && echo "PASS  every message belongs to a NEW account id" || fail "ids not remapped"
$PSQL -At -c "select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'O'" | grep -qx 0 && echo "PASS  all protective triggers are enabled again" || fail "triggers left disabled"
$PSQL -f "$WORK/restore.sql" 2>/dev/null && [ "$($PSQL -At -c 'select count(*) from public.messages')" = "$(grep '^messages ' "$WORK/expect.txt" | cut -d' ' -f2)" ] && echo "PASS  running it twice adds nothing" || fail "second run"
RLS="$($PSQL -At -c "select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false)" -c "set role authenticated" -c "select count(*) from public.messages" | tail -1)"
[ "${RLS:-0}" -ge 1 ] 2>/dev/null && echo "PASS  the new account can read the restored messages (security rules work), $RLS rows" || fail "RLS read after restore: '$RLS'"
OUT="$($PSQL -At -c "select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false)" -c "set role authenticated" -c "select count(*) from public.messages" | tail -1)"
[ "$OUT" = "0" ] && echo "PASS  a stranger sees nothing" || fail "stranger sees $OUT"
echo; echo "ALL RESTORE CHECKS PASSED"
