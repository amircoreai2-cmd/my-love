-- MY LOVE — Migration 002: photos / videos inside the chat + emoji reactions
-- Run AFTER 001_chat_upgrade.sql.
--
-- SAFE ON AN EXISTING DATABASE: additive, idempotent, one transaction, nothing is dropped.
-- Keeps the "forever" rule: reactions are never deleted either (removing one just empties it).
-- Undo with: migrations/002_chat_media_reactions_rollback.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. messages: an attached photo or video (the file lives in the private bucket)
-- ---------------------------------------------------------------------------
alter table public.messages
  add column if not exists media_path text,
  add column if not exists media_type text;

-- A message needs text OR a media file. (Replaces the old "text must be 1..3000 chars" rule.)
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check check (
  char_length(body) <= 3000 and (char_length(body) >= 1 or media_path is not null)
);
alter table public.messages drop constraint if exists messages_media_check;
alter table public.messages add constraint messages_media_check check (
  (media_path is null and media_type is null)
  or (media_path is not null and media_type is not null and media_type ~ '^(image|video)/[a-z0-9.+-]+$' and char_length(media_path) <= 300)
) not valid;   -- NOT VALID so that re-running 001..006 in order still works once other file types exist (006 widens this rule again)

-- Insert guard (replaces the 001 version): same rules + the file must live in THIS couple's folder.
create or replace function public.messages_guard_insert()
returns trigger language plpgsql set search_path = ''
as $$
declare r_couple uuid;
begin
  new.edited_at  := null;
  new.deleted_at := null;
  if new.reply_to_id is not null then
    select m.couple_id into r_couple from public.messages m where m.id = new.reply_to_id;
    if r_couple is null or r_couple <> new.couple_id then
      raise exception 'Invalid reply target.' using errcode = '23514';
    end if;
  end if;
  if new.media_path is not null then
    if left(new.media_path, length(new.couple_id::text) + 1) <> new.couple_id::text || '/'
       or new.media_path like '%..%' then
      raise exception 'Invalid media path.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- Update guard (replaces the 001 version): the attachment can never be swapped afterwards.
create or replace function public.messages_guard_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.id         is distinct from old.id
  or new.couple_id  is distinct from old.couple_id
  or new.sender_id  is distinct from old.sender_id
  or new.created_at is distinct from old.created_at
  or new.reply_to_id is distinct from old.reply_to_id
  or new.media_path is distinct from old.media_path
  or new.media_type is distinct from old.media_type then
    raise exception 'Only the text of a message can be changed.' using errcode = '42501';
  end if;

  if old.deleted_at is not null then
    raise exception 'A deleted message cannot be changed.' using errcode = '42501';
  end if;

  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body       := old.body;       -- the text is kept forever; the app just hides it
    new.edited_at  := old.edited_at;
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. reactions: one emoji per person per message (null = "no reaction", never deleted)
-- ---------------------------------------------------------------------------
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id),
  user_id    uuid not null references auth.users(id),
  couple_id  uuid not null references public.couples(id),
  emoji      text check (emoji is null or emoji in ('❤️','👍','😂','😮','😢','🙏','🔥','🥰')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_couple_idx on public.message_reactions(couple_id);

alter table public.message_reactions enable row level security;

drop policy if exists "members read reactions" on public.message_reactions;
create policy "members read reactions" on public.message_reactions
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = message_reactions.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members react" on public.message_reactions;
create policy "members react" on public.message_reactions
for insert to authenticated with check (
  user_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = message_reactions.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members change own reaction" on public.message_reactions;
create policy "members change own reaction" on public.message_reactions
for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = message_reactions.couple_id and m.user_id = (select auth.uid()))
);

grant select, insert on public.message_reactions to authenticated;
grant update (emoji) on public.message_reactions to authenticated;   -- no delete grant, on purpose
revoke delete on public.message_reactions from authenticated;

create or replace function public.message_reactions_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare m_couple uuid;
begin
  if tg_op = 'INSERT' then
    select msg.couple_id into m_couple from public.messages msg where msg.id = new.message_id;
    if m_couple is null then
      raise exception 'Message not found.' using errcode = '23503';
    end if;
    new.couple_id  := m_couple;        -- from the message, never from the client
    new.created_at := now();
    new.updated_at := now();
  else
    if new.message_id is distinct from old.message_id
    or new.user_id    is distinct from old.user_id
    or new.couple_id  is distinct from old.couple_id then
      raise exception 'Only the emoji of a reaction can be changed.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists message_reactions_guard on public.message_reactions;
create trigger message_reactions_guard before insert or update on public.message_reactions
for each row execute function public.message_reactions_guard();

drop trigger if exists keep_forever on public.message_reactions;
create trigger keep_forever before delete on public.message_reactions
for each row execute function public.forbid_delete();

-- ---------------------------------------------------------------------------
-- 3. Realtime
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

commit;
