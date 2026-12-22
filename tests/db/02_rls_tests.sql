-- Security + behaviour tests for migration 001. Run by tests/db/run.sh as a superuser;
-- each block switches to a real Postgres role (anon / authenticated) and a fake JWT subject.
\set ON_ERROR_STOP on
\set ECHO none
\pset tuples_only on

create schema if not exists tap;
grant usage on schema tap to public;
drop table if exists tap.results;
create table tap.results (n serial primary key, ok boolean not null, label text, detail text);
grant all on tap.results to public;
grant usage on sequence tap.results_n_seq to public;

create or replace function tap.check(p_label text, p_ok boolean, p_detail text default null) returns void
language sql as $$ insert into tap.results(ok, label, detail) values (coalesce(p_ok, false), p_label, p_detail) $$;

create or replace function tap.login(p_uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', p_uid, false); $$;

create or replace function tap.topic(p_topic text) returns void language sql as
$$ select set_config('realtime.topic', p_topic, false); $$;

create or replace function tap.expect_err(p_label text, p_stmt text, p_like text default '%') returns void
language plpgsql as $$
begin
  begin
    execute p_stmt;
    perform tap.check(p_label, false, 'expected an error but the statement succeeded');
  exception when others then
    perform tap.check(p_label, sqlerrm ilike p_like, sqlerrm);
  end;
end $$;

create or replace function tap.expect_rows(p_label text, p_stmt text, p_expected int) returns void
language plpgsql as $$
declare n int;
begin
  execute p_stmt; get diagnostics n = row_count;
  perform tap.check(p_label, n = p_expected, 'rows=' || n || ' expected=' || p_expected);
exception when others then
  perform tap.check(p_label, false, 'error: ' || sqlerrm);
end $$;

create or replace function tap.expect_count(p_label text, p_query text, p_expected int) returns void
language plpgsql as $$
declare n int;
begin
  execute 'select count(*) from (' || p_query || ') q' into n;
  perform tap.check(p_label, n = p_expected, 'count=' || n || ' expected=' || p_expected);
exception when others then
  perform tap.check(p_label, false, 'error: ' || sqlerrm);
end $$;

-- ---- fixtures (superuser) ---------------------------------------------------
-- Alice (A) + Bob (B) = couple 1 (already seeded). Dana (D) + Eve (E) = couple 2. Carol (C) = no couple.
insert into auth.users (id, email) values
  ('cccccccc-0000-0000-0000-00000000000c', 'c@example.test'),
  ('dddddddd-0000-0000-0000-00000000000d', 'd@example.test'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'e@example.test');
insert into public.couples (id, title) values ('c2c2c2c2-0000-0000-0000-000000000002', 'Other couple');
insert into public.couple_members (couple_id, user_id, display_name) values
  ('c2c2c2c2-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-00000000000d', 'Dana'),
  ('c2c2c2c2-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-00000000000e', 'Eve');
insert into public.messages (id, couple_id, sender_id, body) values
  ('00000000-0000-0000-0000-0000000000d1', 'c2c2c2c2-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-00000000000d', 'secret of couple two');

-- ============================ ALICE (couple 1) ================================
set role authenticated;
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');

select tap.expect_rows('A can send a message',
  $$insert into public.messages (id, couple_id, sender_id, body) values ('00000000-0000-0000-0000-0000000000a2','c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','hello from A')$$, 1);
select tap.expect_err('A cannot send as B (spoofed sender_id)',
  $$insert into public.messages (couple_id, sender_id, body) values ('c1c1c1c1-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','fake')$$, '%row-level security%');
select tap.expect_err('A cannot send into couple 2',
  $$insert into public.messages (couple_id, sender_id, body) values ('c2c2c2c2-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-00000000000a','intruder')$$, '%row-level security%');
select tap.expect_count('A sees only couple-1 messages (3: two old + new)', 'select 1 from public.messages', 3);

-- edit
select tap.expect_rows('A can edit own message',
  $$update public.messages set body='hello from A (fixed)' where id='00000000-0000-0000-0000-0000000000a2'$$, 1);
select tap.check('edit sets edited_at on the server',
  (select edited_at is not null and edited_at > now() - interval '1 minute' from public.messages where id='00000000-0000-0000-0000-0000000000a2'));
select tap.expect_rows('A cannot edit B''s message (old message by B)',
  $$update public.messages set body='hacked' where id='00000000-0000-0000-0000-0000000000b1'$$, 0);
select tap.expect_err('A cannot write edited_at directly', $$update public.messages set edited_at = now() where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');
select tap.expect_err('A cannot change sender_id',  $$update public.messages set sender_id='bbbbbbbb-0000-0000-0000-00000000000b' where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');
select tap.expect_err('A cannot move message to another couple', $$update public.messages set couple_id='c2c2c2c2-0000-0000-0000-000000000002' where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');
select tap.expect_err('A cannot change created_at', $$update public.messages set created_at = now() - interval '1 year' where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');
select tap.expect_err('A cannot change reply_to_id after sending', $$update public.messages set reply_to_id='00000000-0000-0000-0000-0000000000b1' where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');
select tap.expect_err('empty edit is rejected', $$update public.messages set body='' where id='00000000-0000-0000-0000-0000000000a2'$$, '%messages_content_check%');
select tap.expect_err('3001-character edit is rejected', $$update public.messages set body=repeat('x',3001) where id='00000000-0000-0000-0000-0000000000a2'$$, '%messages_content_check%');
select tap.expect_err('hard DELETE is not allowed', $$delete from public.messages where id='00000000-0000-0000-0000-0000000000a2'$$, 'permission denied%');

-- reads: own message cannot be marked read
select tap.expect_err('A cannot mark own message as read',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','aaaaaaaa-0000-0000-0000-00000000000a','c1c1c1c1-0000-0000-0000-000000000001')$$, '%own message%');
select tap.expect_err('A cannot record a receipt in B''s name (spoofed reader_id)',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001')$$, '%row-level security%');

-- presence / last seen
select tap.check('A touch_last_seen() returns server time', (select public.touch_last_seen() > now() - interval '1 minute'));
select tap.expect_err('A cannot insert into member_presence directly', $$insert into public.member_presence (user_id, couple_id) values ('aaaaaaaa-0000-0000-0000-00000000000a','c1c1c1c1-0000-0000-0000-000000000001')$$, 'permission denied%');
select tap.expect_err('A cannot update member_presence directly', $$update public.member_presence set last_seen_at = now() + interval '10 years'$$, 'permission denied%');

-- realtime presence channel
select tap.topic('presence:c1c1c1c1-0000-0000-0000-000000000001');
select tap.expect_rows('A can announce presence on own couple channel',
  $$insert into realtime.messages (topic, extension) values ('presence:c1c1c1c1-0000-0000-0000-000000000001','presence')$$, 1);
select tap.topic('presence:c2c2c2c2-0000-0000-0000-000000000002');
select tap.expect_err('A cannot announce presence on couple 2 channel',
  $$insert into realtime.messages (topic, extension) values ('presence:c2c2c2c2-0000-0000-0000-000000000002','presence')$$, '%row-level security%');
select tap.topic('presence:c1c1c1c1-0000-0000-0000-000000000001');
select tap.expect_err('A cannot use the presence channel for broadcast',
  $$insert into realtime.messages (topic, extension) values ('presence:c1c1c1c1-0000-0000-0000-000000000001','broadcast')$$, '%row-level security%');
reset role;

-- ============================== BOB (couple 1) ================================
set role authenticated;
select tap.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tap.expect_count('B sees the same 3 messages', 'select 1 from public.messages', 3);
select tap.check('B sees A''s edited text', (select body = 'hello from A (fixed)' and edited_at is not null from public.messages where id='00000000-0000-0000-0000-0000000000a2'));
select tap.expect_rows('B cannot edit A''s message', $$update public.messages set body='nope' where id='00000000-0000-0000-0000-0000000000a2'$$, 0);
select tap.expect_rows('B cannot delete A''s message', $$update public.messages set deleted_at=now() where id='00000000-0000-0000-0000-0000000000a2'$$, 0);

-- reply
select tap.expect_rows('B can reply to A''s message',
  $$insert into public.messages (id, couple_id, sender_id, body, reply_to_id, edited_at, deleted_at) values ('00000000-0000-0000-0000-0000000000b2','c1c1c1c1-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','replying','00000000-0000-0000-0000-0000000000a2', now(), now())$$, 1);
select tap.check('client cannot pre-set edited_at/deleted_at on a new message',
  (select edited_at is null and deleted_at is null and body='replying' and reply_to_id='00000000-0000-0000-0000-0000000000a2' from public.messages where id='00000000-0000-0000-0000-0000000000b2'));
select tap.expect_err('B cannot reply to a message of couple 2',
  $$insert into public.messages (couple_id, sender_id, body, reply_to_id) values ('c1c1c1c1-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','x','00000000-0000-0000-0000-0000000000d1')$$, '%Invalid reply target%');
select tap.expect_err('B cannot reply to a non-existent message',
  $$insert into public.messages (couple_id, sender_id, body, reply_to_id) values ('c1c1c1c1-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','x','99999999-9999-9999-9999-999999999999')$$, '%Invalid reply target%');

-- read receipts
select tap.expect_rows('B can record own receipt for A''s message',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','bbbbbbbb-0000-0000-0000-00000000000b','c2c2c2c2-0000-0000-0000-000000000002')$$, 1);
select tap.check('couple_id of a receipt comes from the message, not from the client',
  (select couple_id = 'c1c1c1c1-0000-0000-0000-000000000001' and read_at > now() - interval '1 minute' from public.message_reads where message_id='00000000-0000-0000-0000-0000000000a2'));
select tap.expect_err('duplicate receipt is rejected by the primary key',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001')$$, '%duplicate key%');
select tap.expect_rows('duplicate receipt with ON CONFLICT DO NOTHING is silently ignored',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001') on conflict do nothing$$, 0);
select tap.expect_err('B cannot record a receipt for a message of couple 2',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000d1','bbbbbbbb-0000-0000-0000-00000000000b','c2c2c2c2-0000-0000-0000-000000000002')$$, '%Message not found%');
select tap.expect_err('receipts cannot be updated', $$update public.message_reads set read_at = now() - interval '1 day'$$, 'permission denied%');
select tap.expect_err('receipts cannot be deleted', $$delete from public.message_reads$$, 'permission denied%');

-- Bob's soft delete + dependent reply
select tap.expect_rows('B can soft-delete own message',
  $$update public.messages set deleted_at = '2000-01-01' where id='00000000-0000-0000-0000-0000000000b2'$$, 1);
select tap.check('soft delete KEEPS the text in the database and uses the server clock',
  (select body = 'replying' and deleted_at > now() - interval '1 minute' from public.messages where id='00000000-0000-0000-0000-0000000000b2'));
select tap.expect_err('deleted message cannot be edited', $$update public.messages set body='back' where id='00000000-0000-0000-0000-0000000000b2'$$, '%deleted message cannot be changed%');
select tap.expect_err('deleted message cannot be restored', $$update public.messages set deleted_at=null where id='00000000-0000-0000-0000-0000000000b2'$$, '%deleted message cannot be changed%');

-- A reply to a deleted message is still allowed and keeps its link (reply UI shows "deleted message")
select tap.expect_rows('B can still reply to a deleted message',
  $$insert into public.messages (id, couple_id, sender_id, body, reply_to_id) values ('00000000-0000-0000-0000-0000000000b3','c1c1c1c1-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','reply to deleted','00000000-0000-0000-0000-0000000000b2')$$, 1);

-- edit history (archive of old versions)
select tap.check('old version of an edited message is archived and visible to the partner',
  (select count(*) = 1 and min(old_body) = 'hello from A' from public.message_edits where message_id='00000000-0000-0000-0000-0000000000a2'));
select tap.expect_err('clients cannot write the archive', $$insert into public.message_edits (message_id, couple_id, old_body) values ('00000000-0000-0000-0000-0000000000a2','c1c1c1c1-0000-0000-0000-000000000001','forged')$$, 'permission denied%');
select tap.expect_err('clients cannot alter the archive', $$update public.message_edits set old_body='forged'$$, 'permission denied%');
select tap.expect_err('clients cannot delete from the archive', $$delete from public.message_edits$$, 'permission denied%');

-- partner visibility (new policy) stays inside the couple
select tap.expect_count('B sees both members of own couple (self + partner)', 'select 1 from public.couple_members', 2);
select tap.check('B can read partner display name', (select display_name = 'Alice' from public.couple_members where user_id='aaaaaaaa-0000-0000-0000-00000000000a'));
select tap.expect_err('members cannot be inserted by clients', $$insert into public.couple_members (couple_id,user_id,display_name) values ('c1c1c1c1-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-00000000000c','Mallory')$$, 'permission denied%');

-- Bob sees Alice's last seen
select tap.expect_count('B can read A''s last-seen row', $$select 1 from public.member_presence where user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
select tap.topic('presence:c1c1c1c1-0000-0000-0000-000000000001');
select tap.expect_count('B can listen to presence on own couple channel', $$select 1 from realtime.messages where extension='presence'$$, 1);
reset role;

-- ============================ CAROL (no couple) ===============================
set role authenticated;
select tap.login('cccccccc-0000-0000-0000-00000000000c');
select tap.expect_count('outsider sees 0 messages',  'select 1 from public.messages', 0);
select tap.expect_count('outsider sees 0 edit-history rows', 'select 1 from public.message_edits', 0);
select tap.expect_count('outsider sees 0 receipts',  'select 1 from public.message_reads', 0);
select tap.expect_count('outsider sees 0 last-seen rows', 'select 1 from public.member_presence', 0);
select tap.expect_count('outsider sees 0 couples', 'select 1 from public.couples', 0);
select tap.expect_count('outsider sees 0 couple members', 'select 1 from public.couple_members', 0);
select tap.expect_rows('outsider cannot edit', $$update public.messages set body='x'$$, 0);
select tap.expect_err('outsider cannot send into couple 1',
  $$insert into public.messages (couple_id, sender_id, body) values ('c1c1c1c1-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-00000000000c','hi')$$, '%row-level security%');
select tap.expect_err('outsider cannot record a receipt',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','cccccccc-0000-0000-0000-00000000000c','c1c1c1c1-0000-0000-0000-000000000001')$$, '%Message not found%');
select tap.expect_err('outsider cannot touch last seen', $$select public.touch_last_seen()$$, '%Not a member%');
select tap.topic('presence:c1c1c1c1-0000-0000-0000-000000000001');
select tap.expect_count('outsider cannot listen to couple-1 presence channel', $$select 1 from realtime.messages$$, 0);
select tap.expect_err('outsider cannot announce on couple-1 presence channel',
  $$insert into realtime.messages (topic, extension) values ('presence:c1c1c1c1-0000-0000-0000-000000000001','presence')$$, '%row-level security%');
reset role;

-- ====================== DANA (couple 2, a different pair) =====================
set role authenticated;
select tap.login('dddddddd-0000-0000-0000-00000000000d');
select tap.expect_count('other couple sees only its own message', 'select 1 from public.messages', 1);
select tap.expect_count('other couple sees only its own 2 members (not couple 1)', 'select 1 from public.couple_members', 2);
select tap.expect_rows('other couple cannot edit couple-1 message', $$update public.messages set body='x' where id='00000000-0000-0000-0000-0000000000a2'$$, 0);
select tap.expect_err('other couple cannot read-receipt couple-1 message',
  $$insert into public.message_reads (message_id, reader_id, couple_id) values ('00000000-0000-0000-0000-0000000000a2','dddddddd-0000-0000-0000-00000000000d','c2c2c2c2-0000-0000-0000-000000000002')$$, '%Message not found%');
select tap.expect_count('other couple sees none of couple-1 receipts', 'select 1 from public.message_reads', 0);
select tap.check('D touch_last_seen works', (select public.touch_last_seen() is not null));
select tap.expect_count('D sees only own last-seen row (not couple 1)', 'select 1 from public.member_presence', 1);
reset role;

-- ================================ ANONYMOUS ===================================
set role anon;
select tap.expect_err('anon cannot read messages', 'select 1 from public.messages', 'permission denied%');
select tap.expect_err('anon cannot read receipts', 'select 1 from public.message_reads', 'permission denied%');
select tap.expect_err('anon cannot read last-seen', 'select 1 from public.member_presence', 'permission denied%');
select tap.expect_err('anon cannot call touch_last_seen', 'select public.touch_last_seen()', 'permission denied%');
reset role;


-- ================= MIGRATION 002: media in chat + reactions =====================
set role authenticated;
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tap.expect_rows('A can send a photo-only message (no text) from own couple folder',
  $$insert into public.messages (id, couple_id, sender_id, body, media_path, media_type) values ('00000000-0000-0000-0000-0000000000a9','c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','c1c1c1c1-0000-0000-0000-000000000001/chat/x.jpg','image/jpeg')$$, 1);
select tap.expect_err('empty message without a file is rejected',
  $$insert into public.messages (couple_id, sender_id, body) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','')$$, '%messages_content_check%');
select tap.expect_err('A cannot attach a file from ANOTHER couple''s folder',
  $$insert into public.messages (couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','look','c2c2c2c2-0000-0000-0000-000000000002/chat/y.jpg','image/jpeg')$$, '%Invalid media path%');
select tap.expect_err('path tricks with .. are rejected',
  $$insert into public.messages (couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','look','c1c1c1c1-0000-0000-0000-000000000001/../c2c2c2c2-0000-0000-0000-000000000002/y.jpg','image/jpeg')$$, '%Invalid media path%');
select tap.expect_err('a malformed content type is rejected (any real type is allowed since 006)',
  $$insert into public.messages (couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','look','c1c1c1c1-0000-0000-0000-000000000001/chat/z.exe','application x-msdownload')$$, '%messages_media_check%');
select tap.expect_err('a file without type is rejected',
  $$insert into public.messages (couple_id, sender_id, body, media_path) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','look','c1c1c1c1-0000-0000-0000-000000000001/chat/z.jpg')$$, '%messages_media_check%');
select tap.expect_err('the attachment cannot be swapped afterwards',
  $$update public.messages set media_path='c1c1c1c1-0000-0000-0000-000000000001/chat/other.jpg' where id='00000000-0000-0000-0000-0000000000a9'$$, 'permission denied%');
select tap.expect_rows('the caption of a photo can be added later',
  $$update public.messages set body='our trip' where id='00000000-0000-0000-0000-0000000000a9'$$, 1);

-- reactions by A
select tap.expect_rows('A can react to B''s message',
  $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000b1','aaaaaaaa-0000-0000-0000-00000000000a','c2c2c2c2-0000-0000-0000-000000000002','❤️')$$, 1);
select tap.check('reaction couple_id comes from the message, not the client',
  (select couple_id = 'c1c1c1c1-0000-0000-0000-000000000001' from public.message_reactions where message_id='00000000-0000-0000-0000-0000000000b1' and user_id='aaaaaaaa-0000-0000-0000-00000000000a'));
select tap.expect_err('A cannot react in B''s name',
  $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000a2','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001','👍')$$, '%row-level security%');
select tap.expect_err('only the allowed emoji are accepted',
  $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000a2','aaaaaaaa-0000-0000-0000-00000000000a','c1c1c1c1-0000-0000-0000-000000000001','💩')$$, '%message_reactions_emoji_check%');
select tap.expect_err('A cannot react to a message of couple 2',
  $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000d1','aaaaaaaa-0000-0000-0000-00000000000a','c1c1c1c1-0000-0000-0000-000000000001','👍')$$, '%Message not found%');
select tap.expect_rows('A can change the emoji',
  $$update public.message_reactions set emoji='😂' where message_id='00000000-0000-0000-0000-0000000000b1' and user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
select tap.expect_rows('A can remove the reaction (it becomes empty, the row stays)',
  $$update public.message_reactions set emoji=null where message_id='00000000-0000-0000-0000-0000000000b1' and user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
select tap.expect_err('reaction rows cannot be deleted by clients', $$delete from public.message_reactions$$, 'permission denied%');
select tap.expect_err('reaction cannot be moved to another message',
  $$update public.message_reactions set message_id='00000000-0000-0000-0000-0000000000a2' where user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 'permission denied%');
select tap.expect_rows('A reacts again', $$update public.message_reactions set emoji='🔥' where message_id='00000000-0000-0000-0000-0000000000b1' and user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
reset role;

set role authenticated;
select tap.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tap.check('B sees A''s photo message and A''s reaction',
  (select count(*) = 1 from public.messages where id='00000000-0000-0000-0000-0000000000a9' and media_path is not null)
  and (select emoji = '🔥' from public.message_reactions where user_id='aaaaaaaa-0000-0000-0000-00000000000a'));
select tap.expect_rows('B cannot change A''s reaction', $$update public.message_reactions set emoji='👍' where user_id='aaaaaaaa-0000-0000-0000-00000000000a'$$, 0);
select tap.expect_rows('B can react to the same message', $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000b1','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001','👍')$$, 1);
select tap.expect_err('one reaction per person per message', $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000b1','bbbbbbbb-0000-0000-0000-00000000000b','c1c1c1c1-0000-0000-0000-000000000001','😂')$$, '%duplicate key%');
reset role;

set role authenticated;
select tap.login('cccccccc-0000-0000-0000-00000000000c');
select tap.expect_count('outsider sees no reactions', 'select 1 from public.message_reactions', 0);
select tap.expect_err('outsider cannot react (cannot even see the message)', $$insert into public.message_reactions (message_id, user_id, couple_id, emoji) values ('00000000-0000-0000-0000-0000000000b1','cccccccc-0000-0000-0000-00000000000c','c1c1c1c1-0000-0000-0000-000000000001','👍')$$, '%Message not found%');
reset role;
set role authenticated;
select tap.login('dddddddd-0000-0000-0000-00000000000d');
select tap.expect_count('other couple sees no reactions of couple 1', 'select 1 from public.message_reactions', 0);
reset role;
set role anon;
select tap.expect_err('anon cannot read reactions', 'select 1 from public.message_reactions', 'permission denied%');
reset role;

-- ====================== PROFILE + HOME PICTURE (migration 004) ======================
set role authenticated;
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tap.expect_rows('A can change her own name (trimmed)', $$update public.couple_members set display_name = '  Alicia  ' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
select tap.check('the name was trimmed by the database', (select display_name = 'Alicia' from public.couple_members where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'));
select tap.expect_err('empty name is refused', $$update public.couple_members set display_name = '   ' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, '%1 to 40%');
select tap.expect_err('a 41-character name is refused', $$update public.couple_members set display_name = repeat('x',41) where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, '%1 to 40%');
select tap.expect_rows('A cannot rename B (no row is touched)', $$update public.couple_members set display_name = 'Hacked' where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$, 0);
select tap.expect_err('A cannot move herself into another couple', $$update public.couple_members set couple_id = 'c2c2c2c2-0000-0000-0000-000000000002' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 'permission denied%');
select tap.expect_err('A cannot change her user_id', $$update public.couple_members set user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 'permission denied%');
select tap.expect_rows('A can set her profile photo inside her own folder', $$update public.couple_members set avatar_path = 'c1c1c1c1-0000-0000-0000-000000000001/avatars/a-1.jpg' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
select tap.expect_err('a photo path in another couple folder is refused', $$update public.couple_members set avatar_path = 'c2c2c2c2-0000-0000-0000-000000000002/avatars/a.jpg' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, '%Invalid photo path%');
select tap.expect_err('a photo path outside /avatars/ is refused', $$update public.couple_members set avatar_path = 'c1c1c1c1-0000-0000-0000-000000000001/chat/a.jpg' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, '%Invalid photo path%');
select tap.expect_err('a path with .. is refused', $$update public.couple_members set avatar_path = 'c1c1c1c1-0000-0000-0000-000000000001/avatars/../x.jpg' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, '%Invalid photo path%');
select tap.expect_rows('A can remove her photo again', $$update public.couple_members set avatar_path = null where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 1);
update public.couple_members set avatar_path = 'c1c1c1c1-0000-0000-0000-000000000001/avatars/a-1.jpg' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select tap.expect_rows('A can set the home picture', $$update public.couples set hero_path = 'c1c1c1c1-0000-0000-0000-000000000001/hero/h-1.jpg' where id = 'c1c1c1c1-0000-0000-0000-000000000001'$$, 1);
select tap.expect_err('home picture must live in the hero folder', $$update public.couples set hero_path = 'c1c1c1c1-0000-0000-0000-000000000001/avatars/h.jpg' where id = 'c1c1c1c1-0000-0000-0000-000000000001'$$, '%Invalid picture path%');
select tap.expect_err('A cannot rename the couple space', $$update public.couples set title = 'Mine' where id = 'c1c1c1c1-0000-0000-0000-000000000001'$$, 'permission denied%');
select tap.expect_rows('A cannot change the other couple picture', $$update public.couples set hero_path = 'c2c2c2c2-0000-0000-0000-000000000002/hero/x.jpg' where id = 'c2c2c2c2-0000-0000-0000-000000000002'$$, 0);
reset role;
set role authenticated;
select tap.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tap.check('B sees A''s new name and photo', (select count(*) = 1 from public.couple_members where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a' and display_name = 'Alicia' and avatar_path = 'c1c1c1c1-0000-0000-0000-000000000001/avatars/a-1.jpg'));
select tap.check('B sees the shared home picture', (select hero_path = 'c1c1c1c1-0000-0000-0000-000000000001/hero/h-1.jpg' from public.couples where id = 'c1c1c1c1-0000-0000-0000-000000000001'));
select tap.expect_rows('B can change the shared home picture too', $$update public.couples set hero_path = 'c1c1c1c1-0000-0000-0000-000000000001/hero/h-2.jpg' where id = 'c1c1c1c1-0000-0000-0000-000000000001'$$, 1);
reset role;
set role authenticated;
select tap.login('cccccccc-0000-0000-0000-00000000000c');
select tap.expect_rows('outsider cannot change any profile', $$update public.couple_members set display_name = 'x' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$, 0);
select tap.expect_rows('outsider cannot change the home picture', $$update public.couples set hero_path = 'c1c1c1c1-0000-0000-0000-000000000001/hero/evil.jpg' where id = 'c1c1c1c1-0000-0000-0000-000000000001'$$, 0);
reset role;
set role anon;
select tap.expect_err('anon cannot change a profile', $$update public.couple_members set display_name = 'x'$$, 'permission denied%');
select tap.expect_err('anon cannot change the home picture', $$update public.couples set hero_path = 'x'$$, 'permission denied%');
reset role;


-- ====================== EDIT / "DELETE" memories, gifts, dates (005) ======================
reset role;
set role authenticated;
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tap.expect_rows('A adds a memory', $$insert into public.posts(id,couple_id,author_id,caption,media_path,media_type) values ('55555555-0000-0000-0000-000000000001','c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','beach day','c1c1c1c1-0000-0000-0000-000000000001/memories/x.jpg','image/jpeg')$$, 1);
select tap.expect_rows('A adds a gift', $$insert into public.gifts(id,couple_id,sender_id,receiver_id,gift_type,title,message) values ('66666666-0000-0000-0000-000000000001','c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','bbbbbbbb-0000-0000-0000-00000000000b','letter','Letter','hello')$$, 1);
select tap.expect_rows('A adds a special date', $$insert into public.special_dates(id,couple_id,created_by,title,event_date,note) values ('77777777-0000-0000-0000-000000000001','c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','Anniversary','2027-02-14','')$$, 1);
select tap.expect_rows('A edits the caption of their memory', $$update public.posts set caption = 'beach day, sunset' where id = '55555555-0000-0000-0000-000000000001'$$, 1);
select tap.expect_rows('A edits title and message of their gift', $$update public.gifts set title = 'Longer letter', message = 'hello again' where id = '66666666-0000-0000-0000-000000000001'$$, 1);
select tap.expect_rows('A edits title, date and note of their date', $$update public.special_dates set title = 'Our anniversary', event_date = '2027-02-15', note = 'dinner' where id = '77777777-0000-0000-0000-000000000001'$$, 1);
select tap.expect_err('the photo of a memory cannot be swapped', $$update public.posts set media_path = 'c1c1c1c1-0000-0000-0000-000000000001/memories/other.jpg' where id = '55555555-0000-0000-0000-000000000001'$$, 'permission denied%');
select tap.expect_err('the author of a memory cannot be changed', $$update public.posts set author_id = 'bbbbbbbb-0000-0000-0000-00000000000b' where id = '55555555-0000-0000-0000-000000000001'$$, 'permission denied%');
select tap.expect_err('a gift title cannot be emptied', $$update public.gifts set title = '   ' where id = '66666666-0000-0000-0000-000000000001'$$, '%title must be%');
select tap.expect_err('the type of a gift cannot be changed', $$update public.gifts set gift_type = 'media' where id = '66666666-0000-0000-0000-000000000001'$$, 'permission denied%');
reset role;
set role authenticated;
select tap.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tap.expect_rows('B cannot edit A''s memory', $$update public.posts set caption = 'hacked' where id = '55555555-0000-0000-0000-000000000001'$$, 0);
select tap.expect_rows('B cannot edit A''s gift', $$update public.gifts set title = 'hacked' where id = '66666666-0000-0000-0000-000000000001'$$, 0);
select tap.expect_rows('B cannot edit A''s date', $$update public.special_dates set title = 'hacked' where id = '77777777-0000-0000-0000-000000000001'$$, 0);
select tap.expect_rows('B cannot hide A''s memory', $$update public.posts set deleted_at = now() where id = '55555555-0000-0000-0000-000000000001'$$, 0);
select tap.check('B still sees A''s edited memory text', (select caption = 'beach day, sunset' from public.posts where id = '55555555-0000-0000-0000-000000000001'));
select tap.check('B can read the edit history of A''s items (same couple)', (select count(*) >= 3 from public.item_edits));
reset role;
set role authenticated;
select tap.login('cccccccc-0000-0000-0000-00000000000c');
select tap.expect_rows('outsider cannot edit a memory', $$update public.posts set caption = 'x' where id = '55555555-0000-0000-0000-000000000001'$$, 0);
select tap.check('outsider sees no edit history', (select count(*) = 0 from public.item_edits));
reset role;
set role authenticated;
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tap.expect_err('there is still no real DELETE for the client', $$delete from public.posts where id = '55555555-0000-0000-0000-000000000001'$$, 'permission denied%');
select tap.expect_rows('A "deletes" the memory (hides it)', $$update public.posts set deleted_at = now(), caption = 'wiped!' where id = '55555555-0000-0000-0000-000000000001'$$, 1);
select tap.expect_rows('A "deletes" the gift', $$update public.gifts set deleted_at = now() where id = '66666666-0000-0000-0000-000000000001'$$, 1);
select tap.expect_rows('A "deletes" the date', $$update public.special_dates set deleted_at = now() where id = '77777777-0000-0000-0000-000000000001'$$, 1);
select tap.check('the hidden memory keeps its text (never wiped)', (select caption = 'beach day, sunset' and deleted_at is not null from public.posts where id = '55555555-0000-0000-0000-000000000001'));
select tap.check('the hidden date keeps its values', (select title = 'Our anniversary' and event_date = '2027-02-15' and deleted_at is not null from public.special_dates where id = '77777777-0000-0000-0000-000000000001'));
select tap.expect_err('a hidden item cannot be edited any more', $$update public.posts set caption = 'back' where id = '55555555-0000-0000-0000-000000000001'$$, '%deleted item%');
reset role;
select tap.check('every earlier version is archived', (select count(*) >= 6 from public.item_edits));
select tap.check('the archive keeps the original caption', exists (select 1 from public.item_edits where table_name = 'posts' and old_data->>'caption' = 'beach day'));
select tap.expect_err('the archive cannot be deleted', $$delete from public.item_edits$$, '%keeps everything forever%');
select tap.expect_err('even the owner cannot really delete a hidden memory', $$delete from public.posts$$, '%keeps everything forever%');
set role anon;
select tap.expect_err('anon cannot edit a memory', $$update public.posts set caption = 'x'$$, 'permission denied%');
reset role;

-- ============================ 006: ANY FILE TYPE ==============================
select tap.login('aaaaaaaa-0000-0000-0000-00000000000a');
set role authenticated;
select tap.expect_rows('member sends a PDF in chat', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type, media_name, media_size) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','', 'c1c1c1c1-0000-0000-0000-000000000001/chat/f1.pdf','application/pdf','Report 2026.pdf',123456)$$, 1);
select tap.expect_rows('member sends a Word file with a long type', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type, media_name) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','see attached','c1c1c1c1-0000-0000-0000-000000000001/chat/f2.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document','نامه.docx')$$, 1);
select tap.expect_rows('member sends a file whose type is unknown', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type, media_name) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','c1c1c1c1-0000-0000-0000-000000000001/chat/f3.bin','application/octet-stream','data.bin')$$, 1);
select tap.expect_err('a made-up content type is refused', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','c1c1c1c1-0000-0000-0000-000000000001/chat/f4.x','not a mime')$$, '%messages_media_check%');
select tap.expect_err('a file in another couple''s folder is still refused', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','other/chat/f5.pdf','application/pdf')$$, '%Invalid media path%');
select tap.expect_err('a name without a file is refused', $$insert into public.messages(couple_id, sender_id, body, media_name) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','hi','x.pdf')$$, '%messages_media_check%');
select tap.expect_err('an absurd file size is refused', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type, media_size) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','c1c1c1c1-0000-0000-0000-000000000001/chat/f6.zip','application/zip',-5)$$, '%messages_media_check%');
select tap.expect_err('the name of a sent file cannot be changed afterwards', $$update public.messages set media_name = 'evil.exe' where media_path like '%f1.pdf'$$, 'permission denied%');
select tap.expect_rows('memory with a document', $$insert into public.posts(couple_id, author_id, caption, media_path, media_type, media_name, media_size) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','our plan','c1c1c1c1-0000-0000-0000-000000000001/memories/m1.pdf','application/pdf','plan.pdf',2048)$$, 1);
select tap.expect_rows('gift with a music file', $$insert into public.gifts(couple_id, sender_id, receiver_id, gift_type, title, media_path, media_type, media_name, media_size) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','bbbbbbbb-0000-0000-0000-00000000000b','media','our song','c1c1c1c1-0000-0000-0000-000000000001/gifts/g1.mp3','audio/mpeg','song.mp3',4000000)$$, 1);
reset role;
select tap.check('the bucket accepts every content type', (select allowed_mime_types is null from storage.buckets where id = 'couple-media'));
select tap.check('the 50 MB per-file limit is still there', (select file_size_limit = 52428800 from storage.buckets where id = 'couple-media'));
select tap.check('older photo and video messages are untouched', (select count(*) >= 1 from public.messages where media_type like 'image/%' or body = 'old message one'));
set role anon;
select tap.expect_err('anon cannot send a file', $$insert into public.messages(couple_id, sender_id, body, media_path, media_type) values ('c1c1c1c1-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','','c1c1c1c1-0000-0000-0000-000000000001/chat/z.pdf','application/pdf')$$, 'permission denied%');
reset role;

-- ============================ FOREVER (superuser) =============================
select tap.expect_err('even the database owner cannot delete a message', $$delete from public.messages where id='00000000-0000-0000-0000-0000000000a1'$$, '%keeps everything forever%');
select tap.expect_err('nobody can delete a whole couple (cascade is refused)', $$delete from public.couples where id='c1c1c1c1-0000-0000-0000-000000000001'$$, '%keeps everything forever%');
select tap.expect_err('nobody can delete an account that owns messages', $$delete from auth.users where id='aaaaaaaa-0000-0000-0000-00000000000a'$$, '%keeps everything forever%');
select tap.expect_err('reactions cannot be deleted even by the owner', $$delete from public.message_reactions$$, '%keeps everything forever%');
select tap.expect_err('edit archive cannot be deleted', $$delete from public.message_edits$$, '%keeps everything forever%');
select tap.check('no policy lets clients delete stored photos/videos', (select count(*) = 0 from pg_policies where schemaname='storage' and tablename='objects' and cmd='DELETE'));
select tap.check('all messages still exist at the end', (select count(*) >= 5 from public.messages));

-- ================================= REPORT =====================================
\echo
select format('%s  %s%s', case when ok then 'PASS' else 'FAIL' end, label, case when ok then '' else '   <-- ' || coalesce(detail, '') end)
from tap.results order by n;
\echo
select format('TOTAL %s   PASSED %s   FAILED %s', count(*), count(*) filter (where ok), count(*) filter (where not ok)) from tap.results;
select case when count(*) filter (where not ok) = 0 then 'ALL DB TESTS PASSED' else 'DB TESTS FAILED' end from tap.results;
