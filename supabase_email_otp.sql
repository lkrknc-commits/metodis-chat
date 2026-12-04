alter table public.otp_codes alter column telegram_id drop not null;
-- =====================================================================
-- P2P Smart Chat — email-otp Edge Function için şema eklemeleri
-- SQL Editor'de bir kez çalıştırın (idempotent).
-- =====================================================================

alter table public.otp_codes add column if not exists channel     text default 'telegram';
alter table public.otp_codes add column if not exists identifier  text;
alter table public.otp_codes add column if not exists code_hash   text;
alter table public.otp_codes add column if not exists used_at     timestamptz;

-- e-posta kodları için arama indeksi
create index if not exists otp_codes_email_idx
  on public.otp_codes (channel, identifier, code_hash);

-- süresi geçmiş kodları temizleme yardımcısı (isteğe bağlı, cron ile çağrılabilir)
create or replace function public.purge_expired_otps()
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.otp_codes where expires_at < now() - interval '1 day';
$$;

-- Doğrulama: kolonlar eklendi mi?
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'otp_codes'
order by ordinal_position;
