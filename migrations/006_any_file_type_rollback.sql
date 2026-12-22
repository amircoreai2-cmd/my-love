-- Rollback of 006. Columns and every stored file are KEPT (nothing is lost); only the rules go back to "photos and videos".
alter table public.messages drop constraint if exists messages_media_check;
alter table public.messages add constraint messages_media_check check (
  (media_path is null and media_type is null)
  or (media_path is not null and media_type is not null and media_type ~ '^(image|video)/[a-z0-9.+-]+$' and char_length(media_path) <= 300)
) not valid;   -- NOT VALID: files sent while 006 was active stay in the chat, only new ones must be photos or videos
alter table public.posts drop constraint if exists posts_media_meta_check;
alter table public.gifts drop constraint if exists gifts_media_meta_check;
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','video/quicktime'] where id = 'couple-media';
