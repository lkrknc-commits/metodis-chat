-- =====================================================================
-- ADMIN: tam telefon numarasi + profil duzenleme RPC'leri
-- Supabase -> SQL Editor -> yapistir -> Run (bir kez, idempotent)
-- =====================================================================

create table if not exists public.profile_phones (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  phone      text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.profile_phones enable row level security;
revoke all on table public.profile_phones from anon, authenticated;
grant all on table public.profile_phones to service_role;

-- claim_phone: tam numarayi da sakla (mevcut imza ayni)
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
         phone_masked = case when length(v_norm)>=4 then '•••• '||right(v_norm,4) else '••••' end
   where id = auth.uid();
  insert into public.profile_phones(user_id, phone, updated_at)
  values (auth.uid(), v_norm, now())
  on conflict (user_id) do update set phone = excluded.phone, updated_at = now();
  return v_hash;
end $$;

create or replace function public.admin_get_phone(p_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v text;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select phone into v from public.profile_phones where user_id = p_id;
  if v is null or v = '' then
    select phone_masked into v from public.profiles where id = p_id;
  end if;
  return coalesce(v, '');
end $$;

create or replace function public.admin_set_phone(p_id uuid, p_phone text)
returns void language plpgsql security definer set search_path=public as $$
declare v_norm text; v_hash text; v_owner uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  v_norm := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
  if length(v_norm) = 0 then
    delete from public.profile_phones where user_id = p_id;
    update public.profiles set phone_hash = null, phone_masked = '' where id = p_id;
    return;
  end if;
  if length(v_norm) < 6 then raise exception 'BAD_PHONE'; end if;
  v_hash := public.phone_hmac(v_norm);
  select id into v_owner from public.profiles where phone_hash = v_hash and id <> p_id;
  if v_owner is not null then raise exception 'PHONE_TAKEN'; end if;
  update public.profiles
     set phone_hash = v_hash,
         phone_masked = '•••• '||right(v_norm,4)
   where id = p_id;
  insert into public.profile_phones(user_id, phone, updated_at)
  values (p_id, v_norm, now())
  on conflict (user_id) do update set phone = excluded.phone, updated_at = now();
end $$;

create or replace function public.admin_update_profile(
  p_id uuid, p_full_name text, p_username text, p_avatar_url text, p_status text, p_role text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.profiles set
    full_name = coalesce(p_full_name, full_name),
    username = nullif(trim(coalesce(p_username,'')), ''),
    avatar_url = coalesce(p_avatar_url, ''),
    status = case when p_status in ('pending','approved','rejected') then p_status else status end,
    role = case when p_role in ('user','admin') then p_role else role end
  where id = p_id;
end $$;

create or replace function public.admin_set_email(p_id uuid, p_email text)
returns void language plpgsql security definer set search_path=public, auth as $$
declare v_email text := nullif(trim(coalesce(p_email,'')), '');
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if v_email is null then return; end if;
  begin
    update auth.users set email = v_email where id = p_id;
  exception when others then null;
  end;
  update public.profiles set email = v_email where id = p_id;
end $$;

grant execute on function public.claim_phone(text) to authenticated;
grant execute on function public.admin_get_phone(uuid) to authenticated;
grant execute on function public.admin_set_phone(uuid, text) to authenticated;
grant execute on function public.admin_update_profile(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_set_email(uuid, text) to authenticated;

select proname from pg_proc where proname in
 ('claim_phone','admin_get_phone','admin_set_phone','admin_update_profile','admin_set_email');
