#!/usr/bin/env node
// Turns a data backup (data.json) into ONE SQL file that puts everything back into a new, empty My Love database.
//   node tools/make-restore-sql.mjs data.json restore-data.sql
// The data stays in YOUR files: this repository is public, so never commit data.json or the SQL file it writes.
import { readFileSync, writeFileSync } from "node:fs";

const [src, out = "restore-data.sql"] = process.argv.slice(2);
if (!src) { console.error("usage: node tools/make-restore-sql.mjs data.json [restore-data.sql]"); process.exit(1); }
const data = JSON.parse(readFileSync(src, "utf8"));

// insertion order matters because of foreign keys
const TABLES = ["couples", "couple_members", "messages", "message_edits", "message_reactions", "message_reads", "posts", "gifts", "special_dates", "item_edits", "member_presence"];
const members = data.couple_members || [];
if (members.length < 1) { console.error("No couple members in the backup."); process.exit(1); }
const old = members.map(m => ({ id: m.user_id, name: m.display_name || "?" }));

const json = JSON.stringify(Object.fromEntries(TABLES.map(t => [t, data[t] || []])));
if (json.includes("$mylove_data$")) { console.error("Unexpected text in the data."); process.exit(1); }

const sql = `-- My Love: restore the DATA into a new database (generated ${new Date().toISOString().slice(0, 10)}).
-- Before this: run schema.sql and migrations 001, 002, 003, 004, 005 (in this order) in the SQL editor, and create the
-- ${old.length} sign-in account(s) under Authentication -> Users -> Add user. Then paste each new user's UUID below and run this whole file.
-- It is safe to run twice: rows that already exist are skipped.
do $restore$
declare
${old.map((o, i) => `  new_user_${i + 1} text := 'PASTE-THE-NEW-UUID-OF-${o.name.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}-HERE';   -- old id ${o.id} (${o.name})`).join("\n")}
  raw text := $mylove_data$${json}$mylove_data$;
  d jsonb; t text;
  tables text[] := array[${TABLES.map(t => `'${t}'`).join(", ")}];
  counts text := '';
begin
${old.map((o, i) => `  if new_user_${i + 1} !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Paste the new UUID of ${o.name.replace(/'/g, "")} (Authentication -> Users) on line ${i + 1} of the list at the top.'; end if;
  if not exists (select 1 from auth.users where id = new_user_${i + 1}::uuid) then raise exception 'No user with that UUID exists yet (${o.name.replace(/'/g, "")}). Create the account first.'; end if;
  raw := replace(raw, '"${o.id}"', '"' || new_user_${i + 1} || '"');`).join("\n")}
  d := raw::jsonb;
  foreach t in array tables loop execute format('alter table public.%I disable trigger user', t); end loop;
  foreach t in array tables loop
    if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t) then raise exception 'Table % is missing: run schema.sql and all migrations first.', t; end if;
    execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1) on conflict do nothing', t) using d -> t;
  end loop;
  foreach t in array tables loop execute format('alter table public.%I enable trigger user', t); end loop;
  foreach t in array tables loop counts := counts || t || '=' || (jsonb_array_length(d -> t))::text || ' '; end loop;
  raise notice 'Restored (rows in the backup): %', counts;
end
$restore$;
`;
writeFileSync(out, sql);
console.log(`written ${out} (${(sql.length / 1024).toFixed(0)} KB), ${TABLES.map(t => `${t}: ${(data[t] || []).length}`).join(", ")}`);
