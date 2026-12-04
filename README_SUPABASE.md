# P2P Smart Chat — Supabase Kurulum Rehberi

Proje: `https://uvzopmkttkcrtdlrkhmw.supabase.co`
Bot: **@metodis_p2p_2026_bot** → https://t.me/metodis_p2p_2026_bot

> ⚠️ Bot tokenini hiçbir dosyaya, repoya veya sohbete yazmayın. Yalnızca Supabase Secrets içinde tutun.

---

## 1. Veritabanı ve Storage

Supabase Dashboard → SQL Editor → **New query** → dosyayı yapıştır → **Run**.
Sıra önemlidir, her dosyayı ayrı çalıştırın:

| # | Dosya | Ne yapar |
|---|-------|----------|
| 1 | `supabase_setup.sql` | Tablolar, RLS, fonksiyonlar, bucket'lar, GRANT'lar |
| 2 | `supabase_fix_grants.sql` | Tablo yetkileri (sıfırdan kurulumda gerekmez) |
| 3 | `supabase_fix_hmac.sql` | `pgcrypto` şema yolu (`hmac` düzeltmesi) |
| 4 | `supabase_fix_storage.sql` | `status-media` + `avatars` bucket politikaları |
| 5 | `supabase_fix_realtime.sql` | `statuses` tablosunu Realtime yayınına ekler |

Doğrulama (SQL Editor):

```sql
-- bucket'lar: 2 satır dönmeli
select id, public from storage.buckets where id in ('status-media','avatars');

-- realtime yayını: statuses, messages, friendships görünmeli
select schemaname, tablename from pg_publication_tables
 where pubname = 'supabase_realtime';

-- fonksiyonlar: search_path 'public, extensions, pg_temp' olmalı
select proname, proconfig from pg_proc
 where proname in ('phone_hmac','claim_phone','match_contacts','search_profiles');
```

**Biber anahtarını değiştirin** (kurulum sonrası, bir kez):

```sql
update public.private_config
   set value = encode(gen_random_bytes(32), 'hex')
 where key = 'phone_pepper';
```

---

## 2. Authentication ayarları

**Authentication → Sign In / Providers → Email**
- *Confirm email* → **kapalı** (test için; üretimde açın + SMTP bağlayın)

**Authentication → URL Configuration**
- *Site URL*: uygulamanın yayın adresi
- *Redirect URLs*: aynı adres + `/**`

**OAuth sağlayıcıları** (Google / LinkedIn — Supabase'de varsayılan olarak KAPALI):

- Google: https://console.cloud.google.com → OAuth client → Yetkili yönlendirme:
  `https://uvzopmkttkcrtdlrkhmw.supabase.co/auth/v1/callback`
- LinkedIn: https://developer.linkedin.com → Redirect:
  `https://uvzopmkttkcrtdlrkhmw.supabase.co/auth/v1/callback`

Client ID/Secret'i Supabase → Authentication → Providers altına girin.

---

## 3. Telegram Edge Function

### 3.1 CLI kurulumu ve giriş

```bash
npm install -g supabase
supabase login
cd p2p-smart-chat
supabase link --project-ref uvzopmkttkcrtdlrkhmw
```

### 3.2 Secrets

```bash
supabase secrets set TELEGRAM_BOT_TOKEN="<BotFather'dan aldığınız token>"
supabase secrets set TELEGRAM_WEBHOOK_SECRET="<WEBHOOK_SECRETINIZ>"
supabase secrets list
```

`SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` Supabase tarafından otomatik sağlanır, elle eklemeyin.

### 3.3 Fonksiyonu dağıt

```bash
supabase functions deploy telegram-otp --no-verify-jwt
```

`--no-verify-jwt` **zorunlu**: Telegram webhook'u JWT göndermez.

### 3.4 Webhook'u aktive et

```bash
curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{
           "url": "https://uvzopmkttkcrtdlrkhmw.supabase.co/functions/v1/telegram-otp",
           "secret_token": "<WEBHOOK_SECRETINIZ>",
           "allowed_updates": ["message"]
         }'
```

Beklenen yanıt: `{"ok":true,"result":true,"description":"Webhook was set"}`

### 3.5 Doğrulama

```bash
# webhook kayıtlı mı?
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"

# fonksiyon ayakta mı?
curl -X POST "https://uvzopmkttkcrtdlrkhmw.supabase.co/functions/v1/telegram-otp" \
     -H "Content-Type: application/json" -d '{"action":"status"}'
# → {"ok":true,"bot":"metodis_p2p_2026_bot"}
```

Sonra Telegram'da `@metodis_p2p_2026_bot` → **/start** → 6 haneli kod gelir.

### 3.6 Akış

1. Kullanıcı bota `/start` yazar
2. Fonksiyon 6 haneli kod üretir → `otp_codes` (5 dk geçerli, tek kullanım)
3. Kodu bota mesaj olarak atar
4. Uygulamada kodu girer → `action:"verify"`
5. Fonksiyon `admin.createUser` ile kullanıcıyı açar/bulur, deterministik parola üretir
6. İstemci `signInWithPassword` ile oturum açar

### 3.7 Webhook'u kaldırma (geliştirme sırasında)

```bash
curl "https://api.telegram.org/bot<TOKEN>/deleteWebhook?drop_pending_updates=true"
```

---

## 4. Üretim için SMTP

Varsayılan Supabase SMTP'si saatte **2-4 e-posta** gönderir; OTP girişi için yetersizdir.

**Authentication → SMTP Settings** → ücretsiz Resend/Brevo hesabı bağlayın,
ardından *Confirm email*'i tekrar açın.

---

## 5. Test hesapları temizliği

```sql
-- Dikkat: geri alınamaz
delete from auth.users where email like 'reg%@gmail.com';
```

---

## 6. Bilinen sınırlar

- **Rehber toplu okuma** yalnızca Capacitor APK + `@capacitor/contacts` ile mümkündür. Web'de Contact Picker API tek tek seçim yapar.
- **Uygulama kapalıyken bildirim** FCM + Edge Function gerektirir; bu paket yalnızca istemci köprüsünü içerir.
- **Ekran görüntüsü engelleme** tarayıcıda teknik olarak mümkün değildir; izin anahtarı yalnızca uygulama içi kayıt akışını kısıtlar.
- **Telegram OTP** yalnızca 6 haneli kodla doğrulanır (10⁶ uzay, 5 dk). Deneme sınırı eklenmedi.


---

## 7. Özel e-posta OTP (`email-otp` Edge Function)

Supabase'in varsayılan Magic Link şablonu kilitli olduğu için 6 haneli kodu
doğrudan gönderen kendi fonksiyonumuz kullanılır.

### 7.1 Şema

SQL Editor → `supabase_email_otp.sql` dosyasını çalıştırın.
`otp_codes` tablosuna `channel`, `identifier`, `code_hash`, `used_at` kolonları eklenir.

### 7.2 Secrets ve dağıtım

```bash
supabase secrets set RESEND_API_KEY="re_xxxxxxxx"
supabase secrets set SMTP_FROM="P2P Smart Chat <kod@alanadiniz.com>"
supabase functions deploy email-otp --no-verify-jwt
```

`RESEND_API_KEY` yoksa fonksiyon `503 NO_MAIL_KEY` döner; istemci bu durumda
Supabase'in yerleşik OTP'sine düşer.

### 7.3 Doğrulama

```bash
curl -X POST "https://uvzopmkttkcrtdlrkhmw.supabase.co/functions/v1/email-otp" \
     -H "Content-Type: application/json" \
     -d '{"action":"status"}'
# → {"ok":true,"provider":"resend","from":"..."}
```

### 7.4 Akış

1. `action:"send"` → 6 haneli kod üretilir, `SHA-256(email:kod)` hash'i 10 dk geçerlilikle saklanır, Resend ile e-posta gider.
2. `action:"verify"` → hash karşılaştırılır, `used_at` işaretlenir, kullanıcı oluşturulur/bulunur.
3. Fonksiyon `token_hash` döndürür; istemci `auth.verifyOtp({token_hash, type:'magiclink'})` ile oturum açar.

Kod düz metin olarak da yazılır (`code` kolonu) — RLS kapalı olduğu için yalnızca
service_role ve `SECURITY DEFINER` fonksiyonlar okuyabilir.


---

## 7) UCRETSIZ E-POSTA OTP (Google Apps Script Gmail koprusu)

`email-otp` fonksiyonu artik **ucretli SMTP zorunlu degil**. Sirasiyla denenir:
`GOOGLE_SCRIPT_MAIL_URL` → `RESEND_API_KEY` → (ikisi de yoksa) **anlik kod ekranda**.

### 7a) 10 satirlik ucretsiz Gmail gonderici
1. https://script.google.com → **New project**
2. `Code.gs` icine yapistir:

```javascript
function doPost(e) {
  var b = JSON.parse(e.postData.contents);
  GmailApp.sendEmail(b.to, b.subject, "Kod: " + b.code, { htmlBody: b.html, name: "P2P Smart Chat" });
  return ContentService.createTextOutput('{"ok":true}').setMimeType(ContentService.MimeType.JSON);
}
```
3. **Deploy → New deployment → Web app**, *Execute as: Me*, *Who has access: **Anyone***
4. Cikan URL'yi kaydet, sonra:

```bash
supabase secrets set GOOGLE_SCRIPT_MAIL_URL="https://script.google.com/macros/s/AKfy.../exec"
supabase functions deploy email-otp --no-verify-jwt
curl -s -X POST "https://uvzopmkttkcrtdlrkhmw.supabase.co/functions/v1/email-otp" \
  -H "apikey: <ANON>" -H "Content-Type: application/json" -d '{"action":"status"}'
```

### 7b) Anlik kod (posta servisi hic yoksa)
`send`, kod uretir + `otp_codes`'a yazar; mail gonderilemezse **kodu istemciye** doner
(`instant_otp: true`, `demo_code`). Istemci kodu kutuda gosterir ve otomatik doldurur.

> **GUVENLIK UYARISI:** bu mod e-posta sahipligini KANITLAMAZ; e-postasini bilen herkes
> o hesaba girebilir. Test/demo icin varsayilan aciktir.
> Uretimde kapatmak icin: `supabase secrets set ALLOW_INSTANT_OTP=false`


---

## 9. E-posta Onay Bağlantısı (Magic Link) — Türkçe metin ve doğru dönüş adresi

Uygulama e-posta girişinde **onay bağlantısı** gönderir. Bağlantının uygulamaya geri dönebilmesi için panelde iki ayar şart:

**a) Authentication → URL Configuration → Site URL / Redirect URLs**
```
https://blue-mode-869b.lkrknc.workers.dev/
https://blue-mode-869b.lkrknc.workers.dev/**
```

**b) Authentication → Email Templates → Magic Link** (gövdeyi Türkçeleştirin)
```html
<h2>Giriş bağlantınız</h2>
<p>Merhaba,</p>
<p>Aşağıdaki bağlantıya tıklayarak <b>P2P Smart Chat</b> uygulamasına giriş yapabilirsiniz.
Bağlantı kısa süre geçerlidir ve yalnızca bir kez kullanılabilir.</p>
<p><a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email"
      style="display:inline-block;padding:12px 22px;border-radius:10px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600">
      Uygulamaya Giriş Yap</a></p>
<p style="color:#666;font-size:12px">Bu e-postayı siz istemediyseniz dikkate almayın.</p>
```
> `type=email` **şart**. Uygulama bu parametreye bakarak bağlantıyı giriş olarak doğrular;
> `type=recovery` yalnızca şifre sıfırlama akışında kullanılır.
> `{{ .Token }}` eklerseniz aynı e-postada **6 haneli kod** da gösterilir (kod kutusu için).

**c) Android'de "Sununla aç" listesi**
Bağlantı Gmail'den açılınca çıkan liste cihazın **tarayıcı seçimi** listesidir, uygulama listesi değil.
Uygulamanın o listede çıkması için cihazda `com.metodis.chat` paketli **imzalı bir APK kurulu**
ve `https://<alanadi>/.well-known/assetlinks.json` içinde APK'nın SHA-256 parmak izi yayınlı olmalıdır:

```json
[{ "relation": ["delegate_permission/common.handle_all_urls"],
   "target": { "namespace": "android_app",
               "package_name": "com.metodis.chat",
               "sha256_cert_fingerprints": ["AA:BB:..."] } }]
```
APK yoksa listeye eklenemez; o durumda uygulama **PWA olarak ana ekrana eklenir** (Chrome → ⋮ →
"Uygulamayı yükle"), kullanıcı da tarayıcı listesinde bir kez **Chrome + "Her zaman"** seçerek
soruyu kalıcı olarak kapatır. Bu ipucu uygulama içinde tek seferlik kart olarak gösterilir.
