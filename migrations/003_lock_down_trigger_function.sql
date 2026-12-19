-- Migration 003: the edit-archive trigger function must not be callable through the API.
-- (Triggers keep working: Postgres does not check EXECUTE when a trigger fires.)
revoke all on function public.messages_log_edit() from public, anon, authenticated;
