-- Rollback of 005. The deleted_at columns and item_edits history are KEPT, so no memory, gift, date or old version is lost.
do $$
declare t text;
begin
  foreach t in array array['posts','gifts','special_dates'] loop
    execute format('drop trigger if exists %1$s_guard_update on public.%1$I', t);
    execute format('drop trigger if exists items_log_edit on public.%I', t);
  end loop;
end $$;
drop policy if exists "authors change own posts" on public.posts;
drop policy if exists "senders change own gifts" on public.gifts;
drop policy if exists "creators change own dates" on public.special_dates;
revoke update on public.posts, public.gifts, public.special_dates from public, anon, authenticated;
drop function if exists public.posts_guard_update(), public.gifts_guard_update(), public.special_dates_guard_update(), public.items_log_edit();
