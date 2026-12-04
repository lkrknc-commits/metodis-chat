-- ============================================================
--  P2P Smart Chat — hmac() düzeltmesi + e-posta kolon gizliliği
--  Supabase SQL Editor'de tek seferde çalıştırın. İdempotenttir.
-- ============================================================

-- 1) pgcrypto genelde 'extensions' şemasındadır; hmac() orada aranmıyordu.
create extension if not exists pgcrypto with schema extensions;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('phone_hmac','claim_phone','match_contacts')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.sig);
    raise notice 'search_path düzeltildi: %', f.sig;
  end loop;
end $$;

-- 2) e-posta kolonu doğrudan SELECT ile okunamasın.
--    (search_profiles SECURITY DEFINER olduğu için show_email kontrolünü yapmaya devam eder)
revoke select on public.profiles from anon, authenticated;

grant select (
  id, username, full_name, avatar_url,
  phone_masked, telegram_id, auth_provider,
  is_discoverable, show_email, show_phone,
  allow_video_rec, allow_screenshot, allow_audio_rec,
  is_online, last_seen
) on public.profiles to authenticated;

-- 3) şema önbelleğini yenile
notify pgrst, 'reload schema';

-- doğrulama
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       coalesce(array_to_string(p.proconfig,', '),'(yok)') as ayarlar
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('phone_hmac','claim_phone','match_contacts');
