# KURULUM — QR Telefon Doğrulama + Şifreli Bulut Yedekleme

Bu paket 4 modül ekler:
1. QR + SIM/Phone Number Hint ile telefon doğrulama (profilde kilitli)
2. Uçtan uca şifreli GitHub özel depo yedeği (Cloudflare Worker köprüsü)
3. Format/yeni cihaz sonrası geri yükleme
4. Onay kapısının normal kullanıcılar için kaldırılması, admin muafiyeti

## 1. Supabase — SQL (bir kez)
Supabase → SQL Editor → `supabase/phone_verify.sql` içeriğini yapıştır → **Run**.
Bu: `scan_sessions`, `phone_claims` tablolarını, `p2p_cleanup_scan_sessions()` temizleme
fonksiyonunu ekler ve mevcut kullanıcıları `approved` yapar.

## 2. Supabase — Edge Functions (2 adet)
Supabase → Edge Functions → New function:
- `verify_scan` → `supabase/functions/verify_scan/index.ts` içeriğini yapıştır → Deploy.
- `bind_phone`  → `supabase/functions/bind_phone/index.ts` içeriğini yapıştır → Deploy.
`deno.json` gerekmez (kod yalnız `@supabase/supabase-js`'i CDN'den alır).

Opsiyonel (önerilir) secret'lar — Edge Functions → Secrets:
- `SCAN_SECRET` = rastgele uzun metin (QR imzası)
- `PHONE_PEPPER` = rastgele uzun metin (numara hash'i)
Verilmezse `SUPABASE_SERVICE_ROLE_KEY` kullanılır. `SUPABASE_URL` ve `SERVICE_ROLE_KEY` otomatik vardır.

QR token üretimi (web sayfasından): oturum açmış sayfa `POST /functions/v1/verify_scan`
gövde `{"action":"issue"}` çağırır; dönen `token` JSON'u QR'a basılır (`{v:1,nonce,exp,sig}`, 120 sn).
Uygulama aynı QR'ı okur ve `{"action":"verify","token":...}` ile doğrular.

## 3. GitHub — private depo + PAT
1. GitHub → New repository → **Private** (ör. `kullanici/metodis-backups`).
2. Settings → Developer settings → Fine-grained tokens → Generate new token:
   yalnız bu depo, izin: **Contents: Read and write**. Başka izin verme.
3. Token yalnız Worker secret'ına yazılır; APK'ya/siteye konmaz.

## 4. Cloudflare Worker
`cloud/worker/` klasöründeki README adımlarını izle:
```bash
cd cloud/worker
npm i -g wrangler && wrangler login
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put GITHUB_TOKEN
wrangler secret put GITHUB_REPO      # kullanici/metodis-backups
wrangler secret put GH_PEPPER        # openssl rand -hex 32
wrangler deploy
```
Deploy adresini `config.js` içindeki `backupWorker: ""` alanına yaz → Commit → Push.
(Boş kalırsa bulut yedeği "WORKER_URL" hatası verir; uygulamanın geri kalanı etkilenmez.)

## 5. Telefon eklentisi (yalnız APK; isteğe bağlı)
SIM okuma ve Phone Number Hint için `cloud/phone-plugin/README.md` adımlarını izle
(Java dosyası + `play-services-identity` + `READ_PHONE_NUMBERS`/`READ_PHONE_STATE` izinleri).
Yeni APK gerekir. Eklenti olmadan da akış çalışır: QR → elle numara girişi ("manual").

## 6. Site dosyaları
Kök klasördeki tüm dosyaları depoya koy (zip içeriği zaten böyledir). Zorunlu yeni dosyalar:
`phone_verify.js`, `cloud_backup.js`. Değişenler: `index.html`, `sw.js` (v27), `auth_pair.js`,
`config.js`. Supabase klasörü (`supabase/`) ve `cloud/` site kökünde dursa da yüklenmez; zararsızdır.

## 7. Admin
Admin rolü mevcut `profiles.role = 'admin'` yöntemiyle belirlenir. Admin hesabında:
QR ekranı açılmaz, telefon zorunlu değildir, `bind_phone` sunucuda `skipped:"admin"` döner,
onay kapısı zaten yoktur. Admin paneli ve kullanıcı silme yetkileri değiştirilmedi.

## 8. Test özeti
- QR: geçerli token → `verify_scan` ok; süresi dolmuş → `expired`; ikinci kullanım → `used`.
- Numara: SIM bulunursa `sim`, yoksa hint, o da yoksa elle `manual` (ekranda uyarı).
- Kilit: doğrulanan numara `profPhone`/`onboardPhone` alanlarında readOnly+disabled.
- Yedek: P2PB1 zarfı (PBKDF2 600k + AES-256-GCM + deflate-raw), yanlış şifre → `BAD_PASSWORD`,
  15 MB üstü parçalama, değişmeyen parça tekrar yüklenmez, değişiklik yoksa hiç PUT yok.
- Worker: oturumsuz → 401, büyük gövde → 413.
