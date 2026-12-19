-- MY LOVE — Migration 001: chat upgrade
-- Adds: message edit, soft delete, replies, read receipts, last-seen, realtime presence access.
--
-- SAFE TO RUN ON AN EXISTING DATABASE:
--   * additive only (new columns / tables / policies / functions); no table or row is dropped
--   * after it, NOTHING can be deleted any more (messages, memories, gifts, dates, photos): see 2b
--   * idempotent (can be run more than once)
--   * runs in one transaction: if anything fails, nothing is applied
-- Undo with: migrations/001_chat_upgrade_rollback.sql
-- Never place a service_role / secret key in the browser app.

begin;

-- ---------------------------------------------------------------------------
-- 1. messages: edit / soft-delete / reply columns
-- ---------------------------------------------------------------------------
alter table public.messages
  add column if not exists edited_at  timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null;

create index if not exists messages_reply_to_idx
  on public.messages(reply_to_id) where reply_to_id is not null;

-- The original rule (body must be 1..3000 characters) is deliberately left as it is:
-- a deleted message keeps its text in the database (see section 2), so nothing is ever lost.

-- ---------------------------------------------------------------------------
-- 2. messages: validation done in the database (cannot be bypassed from the browser)
-- ---------------------------------------------------------------------------
create or replace function public.messages_guard_insert()
returns trigger language plpgsql set search_path = ''
as $$
declare r_couple uuid;
begin
  -- a new message can never start life as edited or deleted
  new.edited_at  := null;
  new.deleted_at := null;
  if new.reply_to_id is not null then
    -- Runs with the caller's rights: a message of another couple is invisible here.
    select m.couple_id into r_couple from public.messages m where m.id = new.reply_to_id;
    if r_couple is null or r_couple <> new.couple_id then
      raise exception 'Invalid reply target.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.messages_guard_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.id         is distinct from old.id
  or new.couple_id  is distinct from old.couple_id
  or new.sender_id  is distinct from old.sender_id
  or new.created_at is distinct from old.created_at
  or new.reply_to_id is distinct from old.reply_to_id then
    raise exception 'Only the text of a message can be changed.' using errcode = '42501';
  end if;

  if old.deleted_at is not null then
    raise exception 'A deleted message cannot be changed.' using errcode = '42501';
  end if;

  if new.deleted_at is not null then
    -- soft delete: server clock; the TEXT IS KEPT (the app only hides it), edit mark untouched
    new.deleted_at := now();
    new.body       := old.body;
    new.edited_at  := old.edited_at;
  elsif new.body is distinct from old.body then
    new.edited_at := now();            -- server clock, cannot be forged
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

drop trigger if exists messages_guard_insert on public.messages;
create trigger messages_guard_insert before insert on public.messages
for each row execute function public.messages_guard_insert();

drop trigger if exists messages_guard_update on public.messages;
create trigger messages_guard_update before update on public.messages
for each row execute function public.messages_guard_update();

-- ---------------------------------------------------------------------------
-- 2b. "Forever": nothing is ever lost
--     * every previous version of an edited message is archived (message_edits)
--     * rows of messages / posts / gifts / special_dates can never be deleted,
--       not by the app, not by SQL, not by a cascade (a trigger refuses it)
--     * photos and videos cannot be deleted through the app either
-- ---------------------------------------------------------------------------
create table if not exists public.message_edits (
  id         uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id),
  couple_id  uuid not null references public.couples(id),
  old_body   text not null,
  changed_at timestamptz not null default now()
);
create index if not exists message_edits_message_idx on public.message_edits(message_id, changed_at);
create index if not exists message_edits_couple_idx  on public.message_edits(couple_id);
alter table public.message_edits enable row level security;

drop policy if exists "members read edit history" on public.message_edits;
create policy "members read edit history" on public.message_edits
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = message_edits.couple_id and m.user_id = (select auth.uid()))
);
grant select on public.message_edits to authenticated;   -- read only: the archive is written by the trigger below

create or replace function public.messages_log_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    insert into public.message_edits(message_id, couple_id, old_body) values (old.id, old.couple_id, old.body);
  end if;
  return null;
end;
$$;
revoke all on function public.messages_log_edit() from public, anon, authenticated;
drop trigger if exists messages_log_edit on public.messages;
create trigger messages_log_edit after update on public.messages
for each row execute function public.messages_log_edit();

create or replace function public.forbid_delete()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'This space keeps everything forever: rows of % cannot be deleted.', tg_table_name using errcode = '42501';
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['messages','posts','gifts','special_dates','message_edits'] loop
    execute format('drop trigger if exists keep_forever on public.%I', t);
    execute format('create trigger keep_forever before delete on public.%I for each row execute function public.forbid_delete()', t);
  end loop;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "couple members delete own media" on storage.objects';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. messages: who may edit / delete
--    Only the sender, only inside their own couple space, only text + soft delete.
--    There is intentionally NO hard-delete policy or grant.
-- ---------------------------------------------------------------------------
drop policy if exists "members edit own messages" on public.messages;
create policy "members edit own messages" on public.messages
for update to authenticated
using (
  sender_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = messages.couple_id and m.user_id = (select auth.uid()))
)
with check (
  sender_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = messages.couple_id and m.user_id = (select auth.uid()))
);

revoke delete on public.messages from authenticated;
grant update (body, deleted_at) on public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- 4. read receipts
-- ---------------------------------------------------------------------------
create table if not exists public.message_reads (
  message_id uuid not null references public.messages(id) on delete cascade,
  reader_id  uuid not null references auth.users(id) on delete cascade,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (message_id, reader_id)
);
create index if not exists message_reads_couple_idx on public.message_reads(couple_id, read_at);
create index if not exists message_reads_reader_idx on public.message_reads(reader_id);

alter table public.message_reads enable row level security;

drop policy if exists "members read receipts" on public.message_reads;
create policy "members read receipts" on public.message_reads
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = message_reads.couple_id and m.user_id = (select auth.uid()))
);

-- Only the receiver can record their own receipt.
drop policy if exists "receiver records own receipt" on public.message_reads;
create policy "receiver records own receipt" on public.message_reads
for insert to authenticated with check (
  reader_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = message_reads.couple_id and m.user_id = (select auth.uid()))
);

create or replace function public.message_reads_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare m record;
begin
  select msg.couple_id, msg.sender_id into m from public.messages msg where msg.id = new.message_id;
  if not found then
    raise exception 'Message not found.' using errcode = '23503';
  end if;
  if m.sender_id = new.reader_id then
    raise exception 'You cannot mark your own message as read.' using errcode = '42501';
  end if;
  new.couple_id := m.couple_id;   -- taken from the message, never from the client
  new.read_at   := now();         -- server clock
  return new;
end;
$$;

drop trigger if exists message_reads_guard on public.message_reads;
create trigger message_reads_guard before insert on public.message_reads
for each row execute function public.message_reads_guard();

grant select, insert on public.message_reads to authenticated;

-- ---------------------------------------------------------------------------
-- 5. last seen (written only through a function; the table is read-only for clients)
-- ---------------------------------------------------------------------------
create table if not exists public.member_presence (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  couple_id    uuid not null references public.couples(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
create index if not exists member_presence_couple_idx on public.member_presence(couple_id);

alter table public.member_presence enable row level security;

drop policy if exists "members read presence" on public.member_presence;
create policy "members read presence" on public.member_presence
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = member_presence.couple_id and m.user_id = (select auth.uid()))
);

grant select on public.member_presence to authenticated;

create or replace function public.touch_last_seen()
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_couple uuid;
  v_now    timestamptz := now();
begin
  if v_user is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  select cm.couple_id into v_couple from public.couple_members cm where cm.user_id = v_user;
  if v_couple is null then
    raise exception 'Not a member of a couple space.' using errcode = '42501';
  end if;
  insert into public.member_presence(user_id, couple_id, last_seen_at)
  values (v_user, v_couple, v_now)
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at, couple_id = excluded.couple_id;
  return v_now;
end;
$$;

revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;

-- ---------------------------------------------------------------------------
-- 5b. Let a member see the OTHER member of their own couple (name + id).
--     schema.sql only lets you read your own membership row, so the app could never
--     know the partner. A SECURITY DEFINER helper avoids the recursive-policy trap.
-- ---------------------------------------------------------------------------
create or replace function public.current_couple_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select cm.couple_id from public.couple_members cm where cm.user_id = (select auth.uid()) limit 1 $$;

revoke all on function public.current_couple_id() from public, anon;
grant execute on function public.current_couple_id() to authenticated;

drop policy if exists "members read couple members" on public.couple_members;
create policy "members read couple members" on public.couple_members
for select to authenticated using (couple_id = (select public.current_couple_id()));

-- ---------------------------------------------------------------------------
-- 6. Realtime: row changes for the new tables
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reads') then
      alter publication supabase_realtime add table public.message_reads;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_presence') then
      alter publication supabase_realtime add table public.member_presence;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Realtime Presence on a PRIVATE channel named  presence:<couple_id>
--    Only the two members of that couple can join / listen / announce.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "couple members listen to presence" on realtime.messages';
    execute $p$
      create policy "couple members listen to presence" on realtime.messages
      for select to authenticated using (
        realtime.messages.extension in ('presence') and
        (select realtime.topic()) = 'presence:' || (
          select cm.couple_id::text from public.couple_members cm where cm.user_id = (select auth.uid())
        )
      )
    $p$;
    execute 'drop policy if exists "couple members announce presence" on realtime.messages';
    execute $p$
      create policy "couple members announce presence" on realtime.messages
      for insert to authenticated with check (
        realtime.messages.extension in ('presence') and
        (select realtime.topic()) = 'presence:' || (
          select cm.couple_id::text from public.couple_members cm where cm.user_id = (select auth.uid())
        )
      )
    $p$;
  end if;
end $$;

commit;
