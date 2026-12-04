-- =====================================================================
-- Metodis B2B Chat - ADMIN KATMANI
-- Supabase SQL Editor'e tek seferde yapistirilir. Idempotent (tekrar guvenli).
-- Admin: lkrknc@gmail.com   Sub-admin YOK.
-- =====================================================================

-- 0) Temel kolonlar ------------------------------------------------
alter table public.profiles add column if not exists status text not null default 'pending';
alter table public.profiles add column if not exists role   text not null default 'user';

do $$ begin
  alter table public.profiles drop constraint if exists profiles_status_chk;
  alter table public.profiles add constraint profiles_status_chk
    check (status in ('pending','approved','rejected'));
  alter table public.profiles drop constraint if exists profiles_role_chk;
  alter table public.profiles add constraint profiles_role_chk
    check (role in ('user','admin'));
exception when others then null; end $$;

create index if not exists profiles_status_idx on public.profiles(status);

-- 1) Admin kontrolu (RLS'i atlar: tablo sahibi tarafindan calisir) ---
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_approved()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

-- 2) Uygulama ayarlari (feature flag + metin + CSS) ---------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.app_settings(key, value) values
  ('calls',   '{"enabled":true,"max_minutes":60,"max_participants":8,"allow_record":true}'::jsonb),
  ('features','{"statuses":true,"live_translate":true,"file_share":true,"voice_call":true,"video_call":true,"qr_pairing":true}'::jsonb),
  ('texts',   '{"welcome":"","maintenance":"","footer":""}'::jsonb),
  ('theme',   '{"accent":"","custom_css":"","hide_onboarding":false}'::jsonb)
on conflict (key) do nothing;

-- 3) Surum yonetimi ----------------------------------------------
create table if not exists public.app_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  url text,
  notes text,
  force_update boolean not null default false,
  is_current boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists app_versions_version_uidx on public.app_versions(version);

-- 4) Duyurular / bildirimler (uygulama ici yayin) -----------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  audience text not null default 'all',
  kind text not null default 'info',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists notifications_created_idx on public.notifications(created_at desc);

-- 5) Davetler (admin "kullanici ekleme" = davet) ------------------
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  note text,
  created_by uuid,
  used_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists invites_email_uidx on public.invites(lower(email));

-- 6) YETKILER (GRANT - RLS'ten ONCE gerekir) ----------------------
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.app_settings, public.app_versions, public.notifications to authenticated;
grant insert, update, delete on public.app_settings, public.app_versions, public.notifications to authenticated;
grant select, insert, update, delete on public.invites to authenticated;

-- 7) RLS ----------------------------------------------------------
alter table public.app_settings  enable row level security;
alter table public.app_versions  enable row level security;
alter table public.notifications enable row level security;
alter table public.invites       enable row level security;

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings
  for select to authenticated using (true);

drop policy if exists settings_admin_write on public.app_settings;
create policy settings_admin_write on public.app_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists versions_read on public.app_versions;
create policy versions_read on public.app_versions
  for select to authenticated using (true);

drop policy if exists versions_admin_write on public.app_versions;
create policy versions_admin_write on public.app_versions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists notices_read on public.notifications;
create policy notices_read on public.notifications
  for select to authenticated using (true);

drop policy if exists notices_admin_write on public.notifications;
create policy notices_admin_write on public.notifications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists invites_admin_all on public.invites;
create policy invites_admin_all on public.invites
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Kendi satirini herkes okur (onay durumunu gormek icin sart)
-- (profiles_select politikasi zaten var; dokunmuyoruz.)

-- 8) Admin RPC'leri ----------------------------------------------
create or replace function public.admin_list_users()
returns table (id uuid, email text, username text, full_name text,
               status text, role text, is_online boolean, last_seen timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select p.id, u.email::text, p.username, p.full_name, p.status, p.role,
           p.is_online, p.last_seen, p.created_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by (p.status = 'pending') desc, p.created_at desc
    limit 500;
end $$;

create or replace function public.admin_set_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('pending','approved','rejected') then raise exception 'BAD_STATUS'; end if;
  update public.profiles set status = p_status where id = p_id;
end $$;

create or replace function public.admin_set_role(p_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_role not in ('user','admin') then raise exception 'BAD_ROLE'; end if;
  if p_id = auth.uid() then raise exception 'SELF'; end if;
  update public.profiles set role = p_role where id = p_id;
end $$;

create or replace function public.admin_stats()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select jsonb_build_object(
    'total', count(*),
    'pending', count(*) filter (where status = 'pending'),
    'approved', count(*) filter (where status = 'approved'),
    'rejected', count(*) filter (where status = 'rejected'),
    'online', count(*) filter (where is_online = true)
  ) into r from public.profiles;
  return r;
end $$;

grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_set_role(uuid, text) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.is_admin() to authenticated, anon;
grant execute on function public.is_approved() to authenticated, anon;

-- 9) Yeni kayitlar: varsayilan PENDING + davet eslesmesi ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare invited boolean := false;
begin
  select exists(select 1 from public.invites i where lower(i.email) = lower(new.email)) into invited;
  insert into public.profiles (id, email, username, full_name, status, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'username', ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    'pending',
    'user'
  )
  on conflict (id) do update set email = excluded.email;
  if invited then
    update public.invites set used_by = new.id where lower(email) = lower(new.email) and used_by is null;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 10) KURUCU ADMIN ------------------------------------------------
-- lkrknc@gmail.com hesabi kayit olduysa admin yap; yoksa kayit oldugunda
-- otomatik admin olmasi icin allowed_admins listesine ekle.
create table if not exists public.allowed_admins (email text primary key);
insert into public.allowed_admins(email) values ('lkrknc@gmail.com') on conflict do nothing;
grant select on public.allowed_admins to authenticated;

update public.profiles p
   set role = 'admin', status = 'approved'
  from auth.users u
 where u.id = p.id and lower(u.email) = 'lkrknc@gmail.com';

create or replace function public.bootstrap_admin()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from public.allowed_admins a where lower(a.email) = lower(new.email)) then
    update public.profiles set role = 'admin', status = 'approved' where id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created_admin on auth.users;
create trigger on_auth_user_created_admin
  after insert on auth.users
  for each row execute function public.bootstrap_admin();

-- 11) Mevcut kullanicilari onayla (uygulama kilitlenmesin) --------
-- DIKKAT: Bu satiri, panelden onaylamaya baslamadan once calistirin.
update public.profiles set status = 'approved' where status = 'pending' and role <> 'admin';

-- 12) Dogrulama ciktisi ------------------------------------------
select 'profiles' as tablo, count(*)::text as satir from public.profiles
union all select 'app_settings', count(*)::text from public.app_settings
union all select 'app_versions', count(*)::text from public.app_versions
union all select 'notifications', count(*)::text from public.notifications
union all select 'invites', count(*)::text from public.invites;
