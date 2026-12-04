-- otp_codes: e-posta OTP icin gerekli duzeltmeler
-- telegram_id NOT NULL ise email-otp insert'i patliyordu.
alter table public.otp_codes alter column telegram_id drop not null;
alter table public.otp_codes add column if not exists channel text default 'telegram';
alter table public.otp_codes add column if not exists identifier text;
alter table public.otp_codes add column if not exists code_hash text;
alter table public.otp_codes add column if not exists used_at timestamptz;
alter table public.otp_codes alter column used set default false;
create index if not exists otp_codes_lookup on public.otp_codes (channel, identifier, code_hash);
select column_name, is_nullable from information_schema.columns
 where table_schema='public' and table_name='otp_codes' order by ordinal_position;
