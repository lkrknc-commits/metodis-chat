-- ============================================================
--  P2P Smart Chat — Yetki (GRANT) düzeltmesi
--  Sorun: tablolar oluştu, RLS politikaları var, ancak
--  anon/authenticated rollerine tablo yetkisi verilmemiş.
--  Belirti: 403 "permission denied for table profiles" (GRANT ... TO authenticated)
--  Bu dosya Supabase SQL Editor'de tek seferde çalıştırılır. İdempotenttir.
-- ============================================================

grant usage on schema public to anon, authenticated;

-- Tablo yetkileri (RLS satır seviyesinde ayrıca kısıtlar)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;

-- otp_codes anon'a ASLA açılmasın (savunma katmanı)
revoke all on table public.otp_codes from anon;
revoke all on table public.otp_codes from authenticated;
grant select, insert, update on table public.otp_codes to service_role;

-- sequence ve fonksiyonlar
grant all on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated, anon;

-- gelecekte eklenecek tablolar için varsayılanlar
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant select on tables to anon;
alter default privileges in schema public
  grant execute on functions to authenticated, anon;

-- PostgREST şema önbelleğini yenile
notify pgrst, 'reload schema';

-- doğrulama: bu sorgu tüm tablolar için true dönmeli
select tablename,
       has_table_privilege('authenticated', 'public.'||tablename, 'SELECT') as auth_select
  from pg_tables
 where schemaname='public'
 order by tablename;
