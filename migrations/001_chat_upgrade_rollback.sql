-- MY LOVE — Rollback of migration 001 (chat upgrade)
-- Returns the database to the shape defined in schema.sql.
--
-- WHAT YOU KEEP : every message (including edited text) and every other table.
-- WHAT YOU LOSE : edit marks, reply links, read receipts and last-seen times
--                 (the data that only exists because of this upgrade).
-- The edit archive table (message_edits) is KEPT on purpose: it holds old versions of messages.
-- NOTE: messages that were "deleted" with the new feature keep their text, so the old version
-- of the app will show them again.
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

-- Forever-protection (the edit archive table stays; only its triggers go)
do $$
declare t text;
begin
  foreach t in array array['messages','posts','gifts','special_dates','message_edits'] loop
    execute format('drop trigger if exists keep_forever on public.%I', t);
  end loop;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "couple members delete own media" on storage.objects';
    execute $p$
      create policy "couple members delete own media" on storage.objects
      for delete to authenticated using (
        bucket_id = 'couple-media' and
        owner_id = (select auth.uid()::text) and
        exists (select 1 from public.couple_members m where m.couple_id::text = (storage.foldername(name))[1] and m.user_id = (select auth.uid()))
      )
    $p$;
  end if;
end $$;
drop trigger if exists messages_log_edit on public.messages;
drop function if exists public.messages_log_edit();
do $$ begin
  if to_regclass('public.item_edits') is not null then execute 'drop trigger if exists keep_forever on public.item_edits'; end if;
end $$;
drop function if exists public.forbid_delete();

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

-- Messages: drop the new columns
drop index if exists public.messages_reply_to_idx;
alter table public.messages
  drop column if exists reply_to_id,
  drop column if exists deleted_at,
  drop column if exists edited_at;

commit;
