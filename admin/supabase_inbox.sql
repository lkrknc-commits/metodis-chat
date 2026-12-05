-- Metodis B2B Chat - Sikayet gelen kutusu v2 (dosya / ses / not / durum)
-- Supabase > SQL Editor. Tekrar calistirilabilir.

alter table public.complaints add column if not exists admin_note text;
alter table public.complaints add column if not exists read_at timestamptz;
alter table public.complaints add column if not exists solved_at timestamptz;
alter table public.complaints add column if not exists file_url text;
alter table public.complaints add column if not exists file_name text;
alter table public.complaints add column if not exists file_kind text;

update public.complaints set status = 'waiting' where status = 'answered';

alter table public.complaints drop constraint if exists complaints_status_check;
alter table public.complaints add constraint complaints_status_check
  check (status in ('open','waiting','solved','answered'));

create index if not exists complaints_reporter_idx on public.complaints (reporter_id);
create index if not exists complaints_status_idx on public.complaints (status);

-- admin tum profilleri duzenleyebilsin
alter table public.profiles enable row level security;
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- dosya deposu
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files','chat-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists chat_files_admin_insert on storage.objects;
create policy chat_files_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'chat-files' and public.is_admin());

drop policy if exists chat_files_read on storage.objects;
create policy chat_files_read on storage.objects
  for select to authenticated using (bucket_id = 'chat-files');

drop policy if exists chat_files_admin_delete on storage.objects;
create policy chat_files_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'chat-files' and public.is_admin());

-- kontrol
select 'kolonlar' as kontrol,
       string_agg(column_name, ',' order by column_name) as deger
  from information_schema.columns
 where table_schema='public' and table_name='complaints'
   and column_name in ('admin_note','read_at','solved_at','file_url','file_name','file_kind');

select 'chat-files bucket' as kontrol, count(*)::text as deger
  from storage.buckets where id = 'chat-files';
