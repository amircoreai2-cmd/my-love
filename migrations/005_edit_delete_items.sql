-- Migration 005: edit and "delete" memories, gifts and special dates.
-- Nothing is ever really removed: "delete" only hides the item (deleted_at), the row and its files stay in the
-- database, and every edit keeps the previous version in item_edits. Only the person who created an item can change it.
-- Additive and idempotent.

alter table public.posts         add column if not exists deleted_at timestamptz;
alter table public.gifts         add column if not exists deleted_at timestamptz;
alter table public.special_dates add column if not exists deleted_at timestamptz;

create table if not exists public.item_edits (
  id         uuid primary key default gen_random_uuid(),
  table_name text not null check (table_name in ('posts','gifts','special_dates')),
  row_id     uuid not null,
  couple_id  uuid not null references public.couples(id),
  old_data   jsonb not null,
  changed_at timestamptz not null default now()
);
create index if not exists item_edits_row_idx on public.item_edits(table_name, row_id, changed_at);
alter table public.item_edits enable row level security;
drop policy if exists "members read item history" on public.item_edits;
create policy "members read item history" on public.item_edits for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = item_edits.couple_id and m.user_id = (select auth.uid()))
);
grant select on public.item_edits to authenticated;
drop trigger if exists keep_forever on public.item_edits;
create trigger keep_forever before delete on public.item_edits for each row execute function public.forbid_delete();

-- guards: which columns may change, and "deleted" keeps everything else exactly as it was
create or replace function public.posts_guard_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.couple_id is distinct from old.couple_id or new.author_id is distinct from old.author_id
     or new.media_path is distinct from old.media_path or new.media_type is distinct from old.media_type
     or new.created_at is distinct from old.created_at then
    raise exception 'Only the text can be changed.' using errcode = '42501';
  end if;
  if old.deleted_at is not null then raise exception 'A deleted item cannot be changed.' using errcode = '42501'; end if;
  if new.deleted_at is not null then new.deleted_at := now(); new.caption := old.caption;
  elsif char_length(coalesce(new.caption, '')) > 3000 then raise exception 'Too long.' using errcode = '23514'; end if;
  return new;
end $$;

create or replace function public.gifts_guard_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.couple_id is distinct from old.couple_id or new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id or new.gift_type is distinct from old.gift_type
     or new.media_path is distinct from old.media_path or new.created_at is distinct from old.created_at then
    raise exception 'Only the title and the message can be changed.' using errcode = '42501';
  end if;
  if old.deleted_at is not null then raise exception 'A deleted item cannot be changed.' using errcode = '42501'; end if;
  if new.deleted_at is not null then new.deleted_at := now(); new.title := old.title; new.message := old.message;
  else
    new.title := btrim(new.title);
    if char_length(new.title) not between 1 and 90 then raise exception 'The title must be 1 to 90 characters.' using errcode = '23514'; end if;
    if char_length(coalesce(new.message, '')) > 3000 then raise exception 'Too long.' using errcode = '23514'; end if;
  end if;
  return new;
end $$;

create or replace function public.special_dates_guard_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.couple_id is distinct from old.couple_id or new.created_by is distinct from old.created_by
     or new.cover_path is distinct from old.cover_path or new.created_at is distinct from old.created_at then
    raise exception 'Only the title, date and note can be changed.' using errcode = '42501';
  end if;
  if old.deleted_at is not null then raise exception 'A deleted item cannot be changed.' using errcode = '42501'; end if;
  if new.deleted_at is not null then new.deleted_at := now(); new.title := old.title; new.event_date := old.event_date; new.note := old.note;
  else
    new.title := btrim(new.title);
    if char_length(new.title) not between 1 and 90 then raise exception 'The title must be 1 to 90 characters.' using errcode = '23514'; end if;
    if char_length(coalesce(new.note, '')) > 1000 then raise exception 'Too long.' using errcode = '23514'; end if;
  end if;
  return new;
end $$;

-- every change keeps the previous version
create or replace function public.items_log_edit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.item_edits(table_name, row_id, couple_id, old_data) values (tg_table_name, old.id, old.couple_id, to_jsonb(old));
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['posts','gifts','special_dates'] loop
    execute format('drop trigger if exists %1$s_guard_update on public.%1$I', t);
    execute format('create trigger %1$s_guard_update before update on public.%1$I for each row execute function public.%1$s_guard_update()', t);
    execute format('drop trigger if exists items_log_edit on public.%I', t);
    execute format('create trigger items_log_edit after update on public.%I for each row execute function public.items_log_edit()', t);
  end loop;
end $$;

-- who may change what: only the creator, only inside their own couple
drop policy if exists "authors change own posts" on public.posts;
create policy "authors change own posts" on public.posts for update to authenticated
using (author_id = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = posts.couple_id and m.user_id = (select auth.uid())))
with check (author_id = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = posts.couple_id and m.user_id = (select auth.uid())));
drop policy if exists "senders change own gifts" on public.gifts;
create policy "senders change own gifts" on public.gifts for update to authenticated
using (sender_id = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = gifts.couple_id and m.user_id = (select auth.uid())))
with check (sender_id = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = gifts.couple_id and m.user_id = (select auth.uid())));
drop policy if exists "creators change own dates" on public.special_dates;
create policy "creators change own dates" on public.special_dates for update to authenticated
using (created_by = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = special_dates.couple_id and m.user_id = (select auth.uid())))
with check (created_by = (select auth.uid()) and exists (select 1 from public.couple_members m where m.couple_id = special_dates.couple_id and m.user_id = (select auth.uid())));

revoke update on public.posts, public.gifts, public.special_dates from public, anon, authenticated;
grant update (caption, deleted_at) on public.posts to authenticated;
grant update (title, message, deleted_at) on public.gifts to authenticated;
grant update (title, event_date, note, deleted_at) on public.special_dates to authenticated;

revoke all on function public.posts_guard_update(), public.gifts_guard_update(), public.special_dates_guard_update(), public.items_log_edit() from public, anon, authenticated;
