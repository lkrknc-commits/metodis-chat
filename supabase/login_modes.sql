-- =====================================================================
-- GİRİŞ MODLARI (admin panel -> Giriş Modları sekmesi)
-- Supabase -> SQL Editor -> bu dosyanın tamamını yapıştır -> Run
-- =====================================================================

-- 1) Varsayılan kayıt: hepsi açık
insert into public.app_settings (key, value)
values ('login_modes', '{"email":true,"phone":true,"google":true,"linkedin":true,"telegram":true,"qr":true}'::jsonb)
on conflict (key) do nothing;

-- 2) Giriş yapmamış kullanıcı da okuyabilsin
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='app_settings' and policyname='app_settings_public_read') then
    execute 'create policy app_settings_public_read on public.app_settings for select using (true)';
  end if;
end $$;

grant select on public.app_settings to anon, authenticated;

-- 3) Yalnızca admin yazabilsin (varsa dokunmaz)
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='app_settings' and policyname='app_settings_admin_write') then
    execute 'create policy app_settings_admin_write on public.app_settings for all to authenticated using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = ''admin'')) with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = ''admin''))';
  end if;
end $$;

-- Kontrol
select key, value from public.app_settings where key = 'login_modes';
