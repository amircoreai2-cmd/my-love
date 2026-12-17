-- MY LOVE — Rollback of migration 001 (chat upgrade)
-- Returns the database to the shape defined in schema.sql.
--
-- WHAT YOU KEEP : every message (including edited text) and every other table.
-- WHAT YOU LOSE : edit marks, reply links, read receipts and last-seen times
--                 (the data that only exists because of this upgrade).
-- Messages that were deleted with the new feature get the text "[deleted]"
-- so that the original 1..3000 character rule can be restored.
-- Runs in one transaction.

begin;

-- Realtime Presence policies
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "couple members listen to presence" on realtime.messages';
    execute 'drop policy if exists "couple members announce presence" on realtime.messages';
  end if;
end $$;

-- Realtime publication
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reads') then
    alter publication supabase_realtime drop table public.message_reads;
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_presence') then
    alter publication supabase_realtime drop table public.member_presence;
  end if;
end $$;

-- Partner visibility
drop policy if exists "members read couple members" on public.couple_members;
drop function if exists public.current_couple_id();

-- Last seen
drop function if exists public.touch_last_seen();
drop table if exists public.member_presence;

-- Read receipts
drop table if exists public.message_reads;
drop function if exists public.message_reads_guard();

-- Messages: policies, grants, triggers
drop policy if exists "members edit own messages" on public.messages;
revoke update (body, deleted_at) on public.messages from authenticated;
drop trigger if exists messages_guard_insert on public.messages;
drop trigger if exists messages_guard_update on public.messages;
drop function if exists public.messages_guard_insert();
drop function if exists public.messages_guard_update();

-- Messages: restore the original body rule, then drop the new columns
alter table public.messages drop constraint if exists messages_body_len_check;
update public.messages set body = '[deleted]' where char_length(body) = 0;
alter table public.messages add constraint messages_body_check check (char_length(body) between 1 and 3000);

drop index if exists public.messages_reply_to_idx;
alter table public.messages
  drop column if exists reply_to_id,
  drop column if exists deleted_at,
  drop column if exists edited_at;

commit;
