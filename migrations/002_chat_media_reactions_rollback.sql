-- MY LOVE — Rollback of migration 002
--
-- Removes the reactions feature. Photos/videos already sent in the chat are KEPT
-- (the media columns and their rule stay), so no message or file is ever lost.
-- Run this BEFORE 001_chat_upgrade_rollback.sql if you want to undo both.
begin;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime drop table public.message_reactions;
  end if;
end $$;

drop table if exists public.message_reactions;
drop function if exists public.message_reactions_guard();

commit;
