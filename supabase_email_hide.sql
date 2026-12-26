-- E-posta gizliligi + admin profil karti (bir kez calistirin)
-- Supabase -> SQL Editor -> Run
-- DUZELTME: admin_profile_card(uuid) daha once "json" donduruyordu (supabase_complaints.sql).
-- Postgres dönüş tipi degistirilince "cannot change return type of existing function" verir.
-- Bu yuzden once DROP FUNCTION, sonra CREATE.

update public.profiles set show_email = false where show_email is distinct from false;
alter table public.profiles alter column show_email set default false;

do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles'
    and column_name not in ('email', 'phone_hash', 'signup_ip');
  execute 'revoke select on public.profiles from authenticated, anon';
  execute 'grant select (' || cols || ') on public.profiles to authenticated';
end $$;

drop function if exists public.admin_profile_card(uuid);

create function public.admin_profile_card(p_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select to_jsonb(p) - 'phone_hash' - 'signup_ip'
    into r from public.profiles p where p.id = p_id;
  return r;
end $$;
grant execute on function public.admin_profile_card(uuid) to authenticated;
