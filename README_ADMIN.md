# YÖNETİM PANELİ — KURULUM (adım adım)

Panel adresi: **https://<kullanici>.github.io/<repo>/admin/**
Aynı Supabase projesini kullanır; ayrı şifre/hesap sistemi yoktur.

## 1. Veritabanı (zorunlu, önce bu)
1. Supabase → **SQL Editor** → **New query**
2. `supabase_admin.sql` dosyasının tamamını yapıştırın → **Run**
3. Sonuçta 5 satırlık tablo listesi görürsünüz (profiles, app_settings, app_versions, notifications, invites)
4. Hata alırsanız mesajı saklayın; büyük olasılıkla `handle_new_user` fonksiyonu zaten var ve imzası farklı

**Not:** Dosyanın 11. bölümü mevcut kullanıcıları `approved` yapar. Bu, uygulamanın kilitlenmemesi için gerekli. Panelden onaylamaya başladıktan sonra bu satırı bir daha çalıştırmayın.

## 2. Admin hesabı
1. Uygulamada **lkrknc@gmail.com** ile normal kayıt olun (e-posta + şifre)
2. SQL dosyası bu adresi otomatik `admin` + `approved` yapar
3. Hesap SQL'den önce açıldıysa bir kez daha çalıştırın; 10. bölüm tekrar güvenlidir

## 3. Giriş
1. `.../admin/` adresini açın
2. **lkrknc@gmail.com** + şifrenizle girin
3. Admin olmayan bir hesapla giriş denerseniz panel açılmaz (test edildi)

## 4. Sekmeler
- **Kullanıcılar:** onayla / reddet / admin yap / admin yetkisini al, arama, davet ekleme
- **Bildirim:** tüm kullanıcılara duyuru (uygulama açıkken anında, kapalıyken açılışta)
- **Sürüm:** yeni sürüm kaydı + zorunlu güncelleme bayrağı
- **Ayarlar:** görüşme süresi/katılımcı limiti, özellik aç-kapa, metinler, ek CSS

## 5. Sınırlar (dürüst)
- **Gerçek silme yok.** "Reddet" kullanıcıyı içeri almaz; `auth.users` kaydını silmek `service_role` gerektirir ve o anahtar ön uçta tutulmaz.
- **Kapalı uygulamaya sistem bildirimi gitmez.** FCM/APK gerekir. Duyuru, kullanıcı uygulamayı açtığında görünür.
- **"Kullanıcı ekleme" = davet.** Admin şifre belirleyip hesap açamaz; davet edilen kişi kendi kaydını yapar ve onaya düşer.
- **Ek CSS** tüm kullanıcılara uygulanır; hatalı CSS arayüzü bozabilir. Admin yazdığı için güvenlik riski düşüktür.
- Panel Türkçedir; kullanıcı arayüzü 5 dillidir (tr/en/de/ru/zh).

## 6. Sorun giderme
- "Veritabanı hazır değil" uyarısı → 1. adım çalıştırılmamış
- Panel açılıyor ama liste boş → `admin_list_users` RPC'si yok, 1. adımı tekrar çalıştırın
- Kullanıcı "Onay Bekleniyor" ekranında kalıyor → panelden **Onayla**'ya basın; ekran 15 saniye içinde kendiliğinden açılır
