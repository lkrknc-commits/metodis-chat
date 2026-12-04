# KURULUM ADIMLARI (GitHub Pages + Supabase)

Bu dosyadaki her adım sırayla yapılmalı. Atlanan adım bir sonrakini bozar.
Komutlar kopyalanıp terminale yapıştırılabilir. **Hiçbir gizli anahtar bu dosyaya yazılmaz.**

---

## BÖLÜM A — GitHub Pages'e yayınlama

### A1. Depo oluştur
1. github.com → sağ üst **+** → **New repository**
2. Repository name: `p2p-smart-chat`  (kendi `<kullanici>.github.io` adınızı kullanmazsanız site alt dizinde açılır; kod bunu destekler)
3. **Public** seçin (ücretsiz plan). Private depoda Pages ücretli.
4. **Create repository**

### A2. Dosyaları yükle
**Yol 1 — Tarayıcıdan (kolay):**
1. Depo sayfasında **Add file → Upload files**
2. ZIP'i bilgisayarda açın, içindeki **tüm dosya ve klasörleri** seçip sürükleyin
   (`index.html` depo kökünde olmalı, bir klasörün içinde değil)
3. **Commit changes**

**Yol 2 — Terminalden:**
```bash
cd p2p-smart-chat
git init
git branch -M main
git add .
git commit -m "GitHub Pages yayini"
git remote add origin https://github.com/<KULLANICI>/p2p-smart-chat.git
git push -u origin main
```

### A3. Pages'i aç
1. Depo → **Settings** → sol menü **Pages**
2. **Source:** `Deploy from a branch`
3. **Branch:** `main` · **Folder:** `/ (root)` → **Save**
4. 1-2 dakika bekleyin; sayfa yenilendiğinde üstte adres görünür:
   `https://<KULLANICI>.github.io/p2p-smart-chat/`

### A4. İlk kontrol
Adresi açın. Giriş ekranı gelmeli. Gelmiyorsa:
- **Ctrl+Shift+R** (mobilde tarayıcıyı kapat-aç) — eski servis çalışanı önbelleği olabilir
- Depo kökünde `index.html` var mı kontrol edin
- **Settings → Pages** ekranında hata mesajı var mı bakın

### A5. `.nojekyll`
ZIP içinde `.nojekyll` dosyası var; depo kökünde durmalı. Alt çizgi ile başlayan dosya/klasörlerin yok sayılmasını engeller. Silmeyin.

---

## BÖLÜM B — Supabase ayarları (site adresi değiştiği için ZORUNLU)

### B1. Redirect adreslerini ekle
**Supabase → Authentication → URL Configuration**
- **Site URL:** `https://<KULLANICI>.github.io/p2p-smart-chat/`
- **Redirect URLs** listesine ekleyin (her biri ayrı satır):
  - `https://<KULLANICI>.github.io/p2p-smart-chat/`
  - `https://<KULLANICI>.github.io/p2p-smart-chat/index.html`
  - Eski Cloudflare adresiniz: `https://blue-mode-869b.lkrknc.workers.dev/` (varsa)

Bu adım yapılmazsa onay e-postası ve Google/LinkedIn dönüşü **çalışmaz**.

### B2. Onay e-postası şablonu
**Authentication → Email Templates → Confirm signup** gövdesi:
```
{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email
```
`type=email` şart. Yoksa bağlantı şifre sıfırlama sanılır ve hata verir.

### B3. SMTP (gerçek e-posta göndermek için)
Supabase'in varsayılan SMTP'si saatte 2-4 e-posta ile sınırlıdır. Ücretsiz seçenekler:

| Sağlayıcı | Ücretsiz kota | Host / Port |
|---|---|---|
| Gmail (uygulama şifresi) | ~500/gün | `smtp.gmail.com` / `465` |
| Brevo | 300/gün | `smtp-relay.brevo.com` / `587` |
| Resend | 100/gün | `smtp.resend.com` / `465` |

**Authentication → SMTP Settings** → Enable custom SMTP → bilgileri girin → **Save**.
Gmail için: Google Hesabı → Güvenlik → 2 Adımlı Doğrulama **açık** → **Uygulama şifreleri** → yeni şifre → 16 haneli kodu SMTP şifresi olarak kullanın.

### B4. "Confirm email" kararı
- **Açık:** e-posta sahipliği kanıtlanır, sahte adresle kayıt olunamaz. (Önerilen)
- **Kapalı:** kayıt anında oturum verilir. Admin onayı gelecekse kapı orada tutulur; ancak biri sizin adresinizle kayıt açıp adresi işgal edebilir.

Şu an projenizde **kapalı** görünüyor (kayıt anında oturum dönüyor).

### B5. Edge Function'ı yeniden dağıt
```bash
supabase login
supabase link --project-ref uvzopmkttkcrtdlrkhmw
supabase functions deploy email-otp --no-verify-jwt
supabase secrets unset ALLOW_INSTANT_OTP
```
`UNSET` gerekli: eski sürüm "kodu ekranda göster" davranışını bu değişkenle açıyordu; yeni sürüm onu hiç okumuyor.

Doğrulama:
```bash
curl -s -X POST "https://uvzopmkttkcrtdlrkhmw.supabase.co/functions/v1/email-otp" \
  -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" \
  -d '{"action":"status"}'
```
Beklenen: `{"ok":true,"mode":"guard","version":3,...}`

---

## BÖLÜM C — Cloudflare'de kalmak isterseniz (alternatif)

GitHub Pages yerine mevcut Workers projesine yüklemek için:
1. Cloudflare → **Workers & Pages** → `blue-mode-869b`
2. **Deployments** → **Upload** (veya Edit code → dosyaları değiştir)
3. ZIP içeriğini kök olarak yükleyin, **Deploy**
4. B1'deki Redirect URLs listesine Workers adresinin kalması yeterli

---

## BÖLÜM D — Bu sürümde ne değişti

1. **Alt dizin desteği:** `cloud.js` içine `siteBase()` eklendi. E-posta onayı ve şifre sıfırlama bağlantıları artık `https://kullanici.github.io/repo/` gibi alt dizinlerde de doğru adrese döner. (Önceden kök adrese dönüyordu → "giriş ekranına düşüyor" hatası.)
2. **Servis çalışanı v3:** HTML istekleri artık **önce ağdan** okunur. Yeni sürüm yüklediğinizde kullanıcı eski arayüzde takılmaz; çevrimdışıyken önbellek devreye girer.
3. **`.nojekyll`** eklendi.
4. **Anlık kod yolu tamamen kaldırıldı** (bkz. Bölüm B5).
5. **E-posta bekçisi:** `email-otp` fonksiyonu artık oturum açmıyor; yalnızca format + tek kullanımlık alan adı + MX kaydı denetliyor.

---

## BÖLÜM E — Sık karşılaşılan sorunlar

| Belirti | Sebep | Çözüm |
|---|---|---|
| Sayfa boş / 404 | `index.html` kökte değil | Dosyaları depo köküne taşıyın |
| Değişiklik görünmüyor | Servis çalışanı önbelleği | Ctrl+Shift+R, veya `sw.js` içindeki `CACHE` sürümünü artırın |
| Giriş bağlantısı kök adrese dönüyor | Supabase Site URL eski | B1'i yapın |
| "Bağlantının süresi doldu" | Şablon `type=email` içermiyor | B2'yi yapın |
| E-posta hiç gelmiyor | SMTP yok / kota dolu | B3'ü yapın |
| QR / kamera çalışmıyor | HTTPS zorunlu | GitHub Pages HTTPS verir; yerel testte `localhost` kullanın |

---

## BÖLÜM F — Güvenlik kuralları

- Depoya **asla** `service_role` anahtarı, bot tokeni veya SMTP şifresi koymayın. Bunlar yalnızca Supabase Secrets'ta durur.
- `config.js` içindeki `anon` anahtarı herkese açık olacak şekilde tasarlanmıştır; tek başına yetki vermez, RLS korur.
- Telegram bot tokeniniz bir sohbette paylaşıldıysa BotFather → `/revoke` ile yenileyin.
