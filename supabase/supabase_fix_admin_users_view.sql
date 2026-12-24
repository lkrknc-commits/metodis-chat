-- Metodis Chat — Supabase guvenlik uyarilarini giderir (admin_users_view)
-- Uyarilar:
--   1) View public.admin_users_view auth.users verisini anon/authenticated'a acabilir
--   2) View SECURITY DEFINER ozelligiyle tanimli (view sahibinin yetkisiyle calisir)
-- Cozum: gorunum tamamen kaldirilir. Yonetici listesi yalnizca
--   public.admin_list_users() RPC'sinden gelir (SECURITY DEFINER + is_admin() kontrolu,
--   yalnizca authenticated'e EXECUTE verilmis).
-- Supabase -> SQL Editor -> New query -> TAMAMINI yapistir -> Run.

-- 1) Gorunumu kaldir
drop view if exists public.admin_users_view;

-- 2) PostgREST onbellegini yenile
notify pgrst, 'reload schema';

-- 3) DOGRULAMA 1: public semasinda auth.users okuyan baska gorunum kalmis mi?
--    Beklenen: 0 satir
select c.oid::regclass as gorunum
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relkind in ('v', 'm')
   and pg_get_viewdef(c.oid) ilike '%auth.users%';

-- 4) DOGRULAMA 2: admin_users_view gercekten yok mu?
--    Beklenen: 0 satir
select table_name
  from information_schema.views
 where table_schema = 'public'
   and table_name = 'admin_users_view';

-- 5) DOGRULAMA 3: guvenli RPC yerinde mi?
--    Beklenen: 1 satir (admin_list_users, authenticated_calistirabilir = true)
select p.proname as fonksiyon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_calistirabilir
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('admin_list_users', 'is_admin')
 order by 1;
