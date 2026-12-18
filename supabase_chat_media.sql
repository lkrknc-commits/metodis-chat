-- Metodis Chat: gecici medya kutusu (chat-media)
-- Supabase -> SQL Editor -> yapistir -> Run (bir kez)

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-media', 'chat-media', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "cm upload kendi klasoru" on storage.objects;
create policy "cm upload kendi klasoru" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "cm oku girisli" on storage.objects;
create policy "cm oku girisli" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-media');

drop policy if exists "cm sil girisli" on storage.objects;
create policy "cm sil girisli" on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-media');

-- 7 gun sonra indirilmemis dosyalari sil (zamanlayici ile cagrilabilir)
create or replace function public.p2p_cleanup_chat_media()
returns integer language plpgsql security definer set search_path = public, storage as $$
declare n integer;
begin
  delete from storage.objects where bucket_id = 'chat-media' and created_at < (now() - interval '7 days');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.p2p_cleanup_chat_media() from public;
grant execute on function public.p2p_cleanup_chat_media() to authenticated;
