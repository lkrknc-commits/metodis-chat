-- Metodis P2P - MODUL 1 (QR telefon dogrulama) + MODUL 4 (onay kapisi kaldirma)
-- Supabase -> SQL Editor -> yapistir -> Run (bir kez, idempotent)

create table if not exists public.scan_sessions (
  nonce text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  exp timestamptz not null,
  used boolean not null default false,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.scan_sessions add column if not exists used_at timestamptz;
create index if not exists scan_sessions_exp_idx on public.scan_sessions (exp);
alter table public.scan_sessions enable row level security;
revoke all on table public.scan_sessions from anon, authenticated;

create table if not exists public.phone_claims (
  phone_hash text primary key,
  user_id uuid references auth.users(id) on delete set null,
  device_pubkey text not null,
  bound_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.phone_claims enable row level security;
revoke all on table public.phone_claims from anon, authenticated;

create or replace function public.p2p_cleanup_scan_sessions()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.scan_sessions
   where exp < now() - interval '1 minute'
      or (used = true and coalesce(used_at, created_at) < now() - interval '10 minutes');
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.p2p_cleanup_scan_sessions() to anon, authenticated;

-- MODUL 4: normal kullanicilar icin onay kapisi kaldirildi. status kolonu kalabilir.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='status') then
    execute 'update public.profiles set status = ' || quote_literal('approved') || ' where status is distinct from ' || quote_literal('approved');
  end if;
end $$;

select 'phone_claims' as t, count(*) as n from public.phone_claims
union all select 'scan_sessions', count(*) from public.scan_sessions;
