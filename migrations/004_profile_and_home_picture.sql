-- MY LOVE — Migration 004: profile photo, editable name, and the home-page picture
-- Run AFTER 001 and 002.  Additive + idempotent.  Nothing is deleted.
--
--  * couple_members.avatar_path : my profile photo (a file in the private bucket, folder <couple_id>/avatars/)
--  * couple_members.display_name: I can change MY OWN name (1..40 characters)
--  * couples.hero_path          : the big picture on the home page (folder <couple_id>/hero/); either of the two may change it
-- Only those columns can be changed, only on my own row / my own couple, and the database re-checks every value.
-- Undo with: migrations/004_profile_and_home_picture_rollback.sql

alter table public.couple_members add column if not exists avatar_path text;
alter table public.couples        add column if not exists hero_path   text;

-- ---- my own profile row ----------------------------------------------------------------
create or replace function public.couple_members_guard_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
  or new.couple_id is distinct from old.couple_id
  or new.created_at is distinct from old.created_at then
    raise exception 'Only the name and the photo can be changed.' using errcode = '42501';
  end if;
  new.display_name := btrim(new.display_name);
  if new.display_name is null or char_length(new.display_name) not between 1 and 40 then
    raise exception 'The name must be 1 to 40 characters.' using errcode = '23514';
  end if;
  if new.avatar_path is not null and (
       char_length(new.avatar_path) > 300
    or left(new.avatar_path, length(new.couple_id::text) + 9) <> new.couple_id::text || '/avatars/'
    or new.avatar_path like '%..%') then
    raise exception 'Invalid photo path.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists couple_members_guard_update on public.couple_members;
create trigger couple_members_guard_update before update on public.couple_members
for each row execute function public.couple_members_guard_update();

drop policy if exists "members update own profile" on public.couple_members;
create policy "members update own profile" on public.couple_members
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke update on public.couple_members from public, anon, authenticated;
grant update (display_name, avatar_path) on public.couple_members to authenticated;

-- ---- the home-page picture -------------------------------------------------------------
create or replace function public.couples_guard_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id
  or new.title is distinct from old.title
  or new.created_at is distinct from old.created_at then
    raise exception 'Only the home picture can be changed.' using errcode = '42501';
  end if;
  if new.hero_path is not null and (
       char_length(new.hero_path) > 300
    or left(new.hero_path, length(new.id::text) + 6) <> new.id::text || '/hero/'
    or new.hero_path like '%..%') then
    raise exception 'Invalid picture path.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists couples_guard_update on public.couples;
create trigger couples_guard_update before update on public.couples
for each row execute function public.couples_guard_update();

drop policy if exists "members update home picture" on public.couples;
create policy "members update home picture" on public.couples
for update to authenticated
using (exists (select 1 from public.couple_members m where m.couple_id = couples.id and m.user_id = (select auth.uid())))
with check (exists (select 1 from public.couple_members m where m.couple_id = couples.id and m.user_id = (select auth.uid())));

revoke update on public.couples from public, anon, authenticated;
grant update (hero_path) on public.couples to authenticated;

-- the two guard functions are trigger-only
revoke all on function public.couple_members_guard_update() from public, anon, authenticated;
revoke all on function public.couples_guard_update() from public, anon, authenticated;
