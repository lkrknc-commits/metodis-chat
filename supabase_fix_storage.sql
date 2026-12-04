-- ============================================================
--  P2P Smart Chat — Storage düzeltme (idempotent)
--  Supabase SQL Editor'de tek seferde çalıştırın.
--  Tablolar zaten kurulu; bu dosya YALNIZCA eksik bucket ve
--  storage politikalarını oluşturur. Tekrar çalıştırmak güvenlidir.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('status-media','status-media', true, 52428800,
   array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/webm','audio/ogg']),
  ('avatars','avatars', true, 5242880,
   array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------- status-media politikaları ----------
drop policy if exists "status_media_read"   on storage.objects;
drop policy if exists "status_media_insert" on storage.objects;
drop policy if exists "status_media_delete" on storage.objects;

create policy "status_media_read" on storage.objects
  for select using (bucket_id = 'status-media');

create policy "status_media_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'status-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "status_media_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'status-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- avatars politikaları ----------
drop policy if exists "avatars_read"   on storage.objects;
drop policy if exists "avatars_insert" on storage.objects;
drop policy if exists "avatars_update" on storage.objects;
drop policy if exists "avatars_delete" on storage.objects;

create policy "avatars_read" on storage.objects
  for select using (bucket_id = 'avatars');

create policy "avatars_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- doğrulama ----------
select id, public, file_size_limit from storage.buckets
 where id in ('status-media','avatars');
