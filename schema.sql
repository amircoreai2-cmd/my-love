-- MY LOVE — Supabase database setup
-- Run this whole script once in Supabase Dashboard > SQL Editor.
-- This version intentionally pairs the two accounts manually for a safer first setup.
-- Never place a service_role / secret key in the browser app.

create extension if not exists pgcrypto;

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Our little world',
  created_at timestamptz not null default now()
);

create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now(),
  primary key (couple_id, user_id),
  unique (user_id)
);

create or replace function public.enforce_two_members()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if (select count(*) from public.couple_members where couple_id = new.couple_id) >= 2 then
    raise exception 'This private space already has two members.';
  end if;
  return new;
end;
$$;

drop trigger if exists couple_member_limit on public.couple_members;
create trigger couple_member_limit before insert on public.couple_members
for each row execute function public.enforce_two_members();

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '',
  media_path text,
  media_type text,
  created_at timestamptz not null default now()
);

create table if not exists public.special_dates (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 90),
  event_date date not null,
  note text not null default '',
  cover_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid references auth.users(id) on delete set null,
  gift_type text not null check (gift_type in ('nickname','letter','media')),
  title text not null check (char_length(title) between 1 and 90),
  message text not null default '',
  media_path text,
  created_at timestamptz not null default now()
);

create index if not exists messages_couple_created_idx on public.messages(couple_id, created_at);
create index if not exists posts_couple_created_idx on public.posts(couple_id, created_at desc);
create index if not exists dates_couple_date_idx on public.special_dates(couple_id, event_date);
create index if not exists gifts_couple_created_idx on public.gifts(couple_id, created_at desc);

alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.messages enable row level security;
alter table public.posts enable row level security;
alter table public.special_dates enable row level security;
alter table public.gifts enable row level security;

-- A signed-in member can read only their own membership row.
drop policy if exists "members read own membership" on public.couple_members;
create policy "members read own membership" on public.couple_members
for select to authenticated using (user_id = (select auth.uid()));

-- Couple membership checks below use the current user's own membership row.
drop policy if exists "members read own couple" on public.couples;
create policy "members read own couple" on public.couples
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = couples.id and m.user_id = (select auth.uid()))
);

drop policy if exists "members read messages" on public.messages;
create policy "members read messages" on public.messages
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = messages.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members send own messages" on public.messages;
create policy "members send own messages" on public.messages
for insert to authenticated with check (
  sender_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = messages.couple_id and m.user_id = (select auth.uid()))
);

drop policy if exists "members read posts" on public.posts;
create policy "members read posts" on public.posts
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = posts.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members create posts" on public.posts;
create policy "members create posts" on public.posts
for insert to authenticated with check (
  author_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = posts.couple_id and m.user_id = (select auth.uid()))
);

drop policy if exists "members read dates" on public.special_dates;
create policy "members read dates" on public.special_dates
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = special_dates.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members create dates" on public.special_dates;
create policy "members create dates" on public.special_dates
for insert to authenticated with check (
  created_by = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = special_dates.couple_id and m.user_id = (select auth.uid()))
);

drop policy if exists "members read gifts" on public.gifts;
create policy "members read gifts" on public.gifts
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = gifts.couple_id and m.user_id = (select auth.uid()))
);
drop policy if exists "members send gifts" on public.gifts;
create policy "members send gifts" on public.gifts
for insert to authenticated with check (
  sender_id = (select auth.uid()) and
  exists (select 1 from public.couple_members m where m.couple_id = gifts.couple_id and m.user_id = (select auth.uid()))
);

-- Storage: private bucket. Objects are stored under {couple_uuid}/{folder}/{filename}.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('couple-media', 'couple-media', false, 52428800, array['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "couple members read media" on storage.objects;
create policy "couple members read media" on storage.objects
for select to authenticated using (
  bucket_id = 'couple-media' and
  exists (
    select 1 from public.couple_members m
    where m.couple_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);
drop policy if exists "couple members upload media" on storage.objects;
create policy "couple members upload media" on storage.objects
for insert to authenticated with check (
  bucket_id = 'couple-media' and
  exists (
    select 1 from public.couple_members m
    where m.couple_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);
drop policy if exists "couple members delete own media" on storage.objects;
create policy "couple members delete own media" on storage.objects
for delete to authenticated using (
  bucket_id = 'couple-media' and
  owner_id = (select auth.uid()::text) and
  exists (
    select 1 from public.couple_members m
    where m.couple_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);

-- Realtime subscriptions for live chat, memories, dates and gifts.
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.posts;
alter publication supabase_realtime add table public.special_dates;
alter publication supabase_realtime add table public.gifts;

-- Explicit grants for the Data API. RLS still controls which rows each user can access.
grant select on public.couples, public.couple_members, public.messages, public.posts, public.special_dates, public.gifts to authenticated;
grant insert on public.messages, public.posts, public.special_dates, public.gifts to authenticated;
