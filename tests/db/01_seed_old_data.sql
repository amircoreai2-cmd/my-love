-- Data that exists BEFORE the upgrade (to prove nothing is lost).
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@example.test'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@example.test')
on conflict do nothing;

insert into public.couples (id, title) values ('c1c1c1c1-0000-0000-0000-000000000001', 'Our little world') on conflict do nothing;
insert into public.couple_members (couple_id, user_id, display_name) values
  ('c1c1c1c1-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Alice'),
  ('c1c1c1c1-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Bob')
on conflict do nothing;

insert into public.messages (id, couple_id, sender_id, body, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'c1c1c1c1-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'old message one', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000b1', 'c1c1c1c1-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-00000000000b', 'old message two', now() - interval '1 day')
on conflict do nothing;
