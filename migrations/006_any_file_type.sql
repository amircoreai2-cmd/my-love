-- 006: send ANY kind of file (documents, audio, archives ...) in chat, memories and gifts.
-- Additive and safe to run twice. Nothing is deleted; every existing message, photo and video stays exactly as it is.

-- 1. The original file name and size travel with the file, so the other person sees "Contract.pdf · 2.3 MB".
alter table public.messages add column if not exists media_name text, add column if not exists media_size bigint;
alter table public.posts    add column if not exists media_name text, add column if not exists media_size bigint;
alter table public.gifts    add column if not exists media_type text, add column if not exists media_name text, add column if not exists media_size bigint;

-- 2. Chat: any content type is accepted (it only has to look like "type/subtype"); the folder rules stay as they are.
alter table public.messages drop constraint if exists messages_media_check;
alter table public.messages add constraint messages_media_check check (
  (media_path is null and media_type is null and media_name is null and media_size is null)
  or (media_path is not null and media_type is not null
      and media_type ~ '^[a-z0-9.+_-]+/[a-z0-9.+_-]+$' and char_length(media_type) <= 120
      and char_length(media_path) <= 300
      and (media_name is null or char_length(media_name) between 1 and 200)
      and (media_size is null or media_size between 0 and 524288000))
);

-- 3. Memories and gifts: same sanity limits for the new columns.
alter table public.posts drop constraint if exists posts_media_meta_check;
alter table public.posts add constraint posts_media_meta_check check (
  (media_name is null or char_length(media_name) between 1 and 200)
  and (media_size is null or media_size between 0 and 524288000)
  and (media_type is null or (media_type ~ '^[a-z0-9.+_-]+/[a-z0-9.+_-]+$' and char_length(media_type) <= 120))
);
alter table public.gifts drop constraint if exists gifts_media_meta_check;
alter table public.gifts add constraint gifts_media_meta_check check (
  (media_name is null or char_length(media_name) between 1 and 200)
  and (media_size is null or media_size between 0 and 524288000)
  and (media_type is null or (media_type ~ '^[a-z0-9.+_-]+/[a-z0-9.+_-]+$' and char_length(media_type) <= 120))
);

-- 4. Storage: the private bucket no longer restricts the content type (the 50 MB per-file limit stays).
update storage.buckets set allowed_mime_types = null where id = 'couple-media';
