-- Undo migration 004. Keeps the columns (so no chosen photo/name is lost); removes only the new rules.
drop policy  if exists "members update own profile"  on public.couple_members;
drop policy  if exists "members update home picture" on public.couples;
drop trigger if exists couple_members_guard_update on public.couple_members;
drop trigger if exists couples_guard_update        on public.couples;
drop function if exists public.couple_members_guard_update();
drop function if exists public.couples_guard_update();
revoke update on public.couple_members from authenticated;
revoke update on public.couples        from authenticated;
