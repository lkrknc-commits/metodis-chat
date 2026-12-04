-- =====================================================================
-- P2P Smart Chat — Supabase kurulum şeması (v2: OAuth + Telegram OTP)
-- Supabase Studio > SQL Editor içine TÜM dosyayı yapıştırıp bir kez çalıştırın.
-- Idempotent: tekrar çalıştırılabilir.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------
-- 1) ÖZEL YAPILANDIRMA (istemciye KAPALI) — telefon biberi
-- ---------------------------------------------------------------------
create table if not exists public.private_config (
  key text primary key, value text not null
);
alter table public.private_config enable row level security;
revoke all on public.private_config from anon, authenticated;
insert into public.private_config(key,value)
values ('phone_pepper','BURAYA-UZUN-RASTGELE-ANAHTAR')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 2) PROFİLLER
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          citext unique,
  username       citext unique,
  phone_hash     text unique,                 -- HMAC-SHA256(numara, sunucu biberi)
  phone_masked   text not null default '',
  telegram_id    bigint unique,
  auth_provider  text not null default 'email'
                 check (auth_provider in ('google','linkedin','telegram','email')),
  full_name      text not null default '',
  avatar_url     text not null default '',
  slogan         text not null default '',
  is_discoverable boolean not null default true,
  show_email     boolean not null default false,
  show_phone     boolean not null default false,
  allow_video_rec boolean not null default true,
  allow_screenshot boolean not null default true,
  allow_audio_rec boolean not null default true,
  is_online      boolean not null default false,
  presence       text not null default 'online' check (presence in ('online','offline','invisible')),
  last_seen      timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
-- eski kurulumdan gelen kolonlar
alter table public.profiles add column if not exists privacy jsonb;

create index if not exists profiles_username_idx on public.profiles (lower(username::text));
create index if not exists profiles_name_idx on public.profiles (lower(full_name));
create index if not exists profiles_tg_idx on public.profiles (telegram_id);

alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------
-- 3) TELEFON (biberli) — global tekillik
-- ---------------------------------------------------------------------
create or replace function public.phone_hmac(p_phone text)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare v_pepper text; v_norm text;
begin
  select value into v_pepper from public.private_config where key='phone_pepper';
  if v_pepper is null then raise exception 'phone_pepper tanimsiz'; end if;
  v_norm := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
  if length(v_norm) > 10 then v_norm := right(v_norm,10); end if;
  if length(v_norm) < 6 then raise exception 'gecersiz numara'; end if;
  return encode(hmac(v_norm, v_pepper, 'sha256'),'hex');
end $$;

create or replace function public.claim_phone(p_phone text)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare v_hash text; v_owner uuid; v_norm text;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  v_hash := public.phone_hmac(p_phone);
  select id into v_owner from public.profiles where phone_hash = v_hash;
  if v_owner is not null and v_owner <> auth.uid() then
    raise exception 'PHONE_TAKEN' using errcode='P0001';
  end if;
  v_norm := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
  update public.profiles
     set phone_hash = v_hash,
         phone_masked = case when length(v_norm)>=4
                          then '•••• '||right(v_norm,4) else '••••' end
   where id = auth.uid();
  return v_hash;
end $$;

-- ---------------------------------------------------------------------
-- 4) TELEGRAM OTP (6 haneli, 5 dakika)
-- ---------------------------------------------------------------------
create table if not exists public.otp_codes (
  id          uuid primary key default gen_random_uuid(),
  telegram_id bigint not null,
  code        text not null,
  purpose     text not null default 'login',
  expires_at  timestamptz not null default (now() + interval '5 minutes'),
  used        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists otp_tg_idx on public.otp_codes (telegram_id, created_at desc);
alter table public.otp_codes enable row level security;
-- istemci bu tabloya erişemez; yalnızca Edge Function (service role) yazar/okur

-- ---------------------------------------------------------------------
-- 5) ARKADAŞLIKLAR
-- ---------------------------------------------------------------------
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester <> addressee)
);
create unique index if not exists friendships_pair_uniq
  on public.friendships (least(requester,addressee), greatest(requester,addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee,status);
create index if not exists friendships_requester_idx on public.friendships (requester,status);
alter table public.friendships enable row level security;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql security definer stable set search_path=public,pg_temp as $$
  select exists (select 1 from public.friendships f
    where f.status='accepted'
      and ((f.requester=a and f.addressee=b) or (f.requester=b and f.addressee=a)));
$$;

-- ---------------------------------------------------------------------
-- 6) MESAJLAR (çevrimdışı kuyruk + okundu + canlı konum + herkesten silme)
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  group_id uuid,
  kind text not null default 'text' check (kind in ('text','file','loc','status-reply','system')),
  body text not null default '',
  meta jsonb not null default '{}'::jsonb,
  client_msg_id text,
  read_at timestamptz,
  deleted_for_all boolean not null default false,
  expires_at timestamptz,                     -- canlı konum kartı bitişi
  created_at timestamptz not null default now()
);
alter table public.messages add column if not exists expires_at timestamptz;
create unique index if not exists messages_client_uniq
  on public.messages (sender_id, client_msg_id) where client_msg_id is not null;
create index if not exists messages_recipient_idx on public.messages (recipient_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);
alter table public.messages enable row level security;

-- ---------------------------------------------------------------------
-- 7) DURUMLAR + izleyenler + reaksiyonlar
-- ---------------------------------------------------------------------
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  media_path text not null,
  media_type text not null check (media_type in ('image','video')),
  duration_sec numeric not null default 0,
  music_url text not null default '',
  caption text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists statuses_owner_idx on public.statuses (owner_id, created_at desc);
create index if not exists statuses_expiry_idx on public.statuses (expires_at);
alter table public.statuses enable row level security;

create table if not exists public.status_views (
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);
alter table public.status_views enable row level security;

create table if not exists public.status_reactions (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null default '',
  comment text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists status_reactions_status_idx on public.status_reactions (status_id);
alter table public.status_reactions enable row level security;

-- ---------------------------------------------------------------------
-- 8) RLS
-- ---------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (true);
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated with check (id=auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id=auth.uid()) with check (id=auth.uid());

drop policy if exists friendships_select on public.friendships;
create policy friendships_select on public.friendships for select to authenticated
  using (requester=auth.uid() or addressee=auth.uid());
drop policy if exists friendships_insert on public.friendships;
create policy friendships_insert on public.friendships for insert to authenticated
  with check (requester=auth.uid() and status='pending');
drop policy if exists friendships_update on public.friendships;
create policy friendships_update on public.friendships for update to authenticated
  using (requester=auth.uid() or addressee=auth.uid())
  with check (requester=auth.uid() or addressee=auth.uid());
drop policy if exists friendships_delete on public.friendships;
create policy friendships_delete on public.friendships for delete to authenticated
  using (requester=auth.uid() or addressee=auth.uid());

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (sender_id=auth.uid() or recipient_id=auth.uid());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id=auth.uid());
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (recipient_id=auth.uid() or sender_id=auth.uid())
  with check (recipient_id=auth.uid() or sender_id=auth.uid());

drop policy if exists statuses_select on public.statuses;
create policy statuses_select on public.statuses for select to authenticated
  using (owner_id=auth.uid() or public.are_friends(auth.uid(),owner_id));
drop policy if exists statuses_insert on public.statuses;
create policy statuses_insert on public.statuses for insert to authenticated
  with check (owner_id=auth.uid());
drop policy if exists statuses_delete on public.statuses;
create policy statuses_delete on public.statuses for delete to authenticated
  using (owner_id=auth.uid());

drop policy if exists status_views_select on public.status_views;
create policy status_views_select on public.status_views for select to authenticated
  using (viewer_id=auth.uid() or exists (select 1 from public.statuses s where s.id=status_id and s.owner_id=auth.uid()));
drop policy if exists status_views_insert on public.status_views;
create policy status_views_insert on public.status_views for insert to authenticated
  with check (viewer_id=auth.uid());

drop policy if exists status_reactions_select on public.status_reactions;
create policy status_reactions_select on public.status_reactions for select to authenticated
  using (user_id=auth.uid() or exists (select 1 from public.statuses s where s.id=status_id and s.owner_id=auth.uid()));
drop policy if exists status_reactions_insert on public.status_reactions;
create policy status_reactions_insert on public.status_reactions for insert to authenticated
  with check (user_id=auth.uid());

-- ---------------------------------------------------------------------
-- 9) YENİ KULLANICI -> PROFİL
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_provider text; v_tg bigint;
begin
  v_provider := coalesce(new.raw_app_meta_data->>'provider','email');
  if v_provider not in ('google','linkedin','telegram','email') then
    if v_provider like 'linkedin%' then v_provider := 'linkedin'; else v_provider := 'email'; end if;
  end if;
  begin v_tg := nullif(new.raw_user_meta_data->>'telegram_id','')::bigint; exception when others then v_tg := null; end;

  insert into public.profiles (id,email,username,full_name,avatar_url,auth_provider,telegram_id)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'username', null),
          coalesce(new.raw_user_meta_data->>'full_name',''),
          coalesce(new.raw_user_meta_data->>'avatar_url',''),
          v_provider, v_tg)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 10) ARAMA / REHBER EŞLEŞTİRME
-- ---------------------------------------------------------------------
create or replace function public.search_profiles(q text)
returns table (user_id uuid, username citext, full_name text, avatar_url text, email text)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_q text := lower(trim(coalesce(q,''))); v_hash text;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if length(v_q) < 2 then return; end if;
  begin v_hash := public.phone_hmac(q); exception when others then v_hash := null; end;
  return query
    select p.id,p.username,p.full_name,p.avatar_url,
           case when p.show_email then p.email::text else '' end
    from public.profiles p
    where p.id <> auth.uid() and p.is_discoverable
      and (lower(p.username::text) like '%'||v_q||'%'
        or lower(p.full_name) like '%'||v_q||'%'
        or lower(p.email::text) = v_q
        or (v_hash is not null and p.phone_hash = v_hash))
    limit 50;
end $$;

create or replace function public.match_contacts(p_phones text[])
returns table (user_id uuid, username citext, full_name text, avatar_url text, phone_masked text)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  return query
    select p.id,p.username,p.full_name,p.avatar_url,
           case when p.show_phone then p.phone_masked else '' end
    from (select public.phone_hmac(x) as h from unnest(p_phones) x where x is not null) t
    join public.profiles p on p.phone_hash = t.h
    where p.id <> auth.uid() and p.is_discoverable
    limit 500;
end $$;

create or replace function public.touch_presence(p_online boolean)
returns void language sql security definer set search_path=public,pg_temp as $$
  update public.profiles set is_online=p_online, last_seen=now() where id=auth.uid();
$$;

-- ---------------------------------------------------------------------
-- 11) STORAGE
-- ---------------------------------------------------------------------
insert into storage.buckets (id,name,public) values ('status-media','status-media',false)
on conflict (id) do nothing;

drop policy if exists "status_media_insert" on storage.objects;
create policy "status_media_insert" on storage.objects for insert to authenticated
  with check (bucket_id='status-media' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "status_media_select" on storage.objects;
create policy "status_media_select" on storage.objects for select to authenticated
  using (bucket_id='status-media' and ((storage.foldername(name))[1]=auth.uid()::text
    or public.are_friends(auth.uid(), ((storage.foldername(name))[1])::uuid)));
drop policy if exists "status_media_delete" on storage.objects;
create policy "status_media_delete" on storage.objects for delete to authenticated
  using (bucket_id='status-media' and (storage.foldername(name))[1]=auth.uid()::text);

-- avatar bucket (profil fotoğrafı)
insert into storage.buckets (id,name,public) values ('avatars','avatars',true)
on conflict (id) do nothing;
drop policy if exists "avatars_insert" on storage.objects;
create policy "avatars_insert" on storage.objects for insert to authenticated
  with check (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatars_update" on storage.objects;
create policy "avatars_update" on storage.objects for update to authenticated
  using (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);

-- ---------------------------------------------------------------------
-- 12) Realtime + temizlik
-- ---------------------------------------------------------------------
do $$ begin
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.statuses; exception when duplicate_object then null; end;
end $$;

create or replace function public.purge_expired_statuses()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v integer;
begin
  with d as (delete from public.statuses where expires_at < now() returning 1)
  select count(*) into v from d;
  return v;
end $$;

-- =====================================================================
-- ZORUNLU: biber anahtarını değiştirin (kimseye vermeyin)
--   update public.private_config
--      set value = encode(gen_random_bytes(32),'hex')
--    where key='phone_pepper';
-- =====================================================================

-- ===== YETKİLER (GRANT) — zorunlu =====
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
revoke all on table public.otp_codes from anon;
grant all on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated, anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
notify pgrst, 'reload schema';

-- ===== pgcrypto + search_path (zorunlu) =====
create extension if not exists pgcrypto with schema extensions;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname in ('phone_hmac','claim_phone','match_contacts')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
