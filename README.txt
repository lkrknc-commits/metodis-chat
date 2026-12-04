P2P SMART CHAT — kurulum notları
================================
Sunucusuz (peer-to-peer) mesajlaşma, dosya transferi, grup sohbeti,
sesli/görüntülü toplantı ve canlı konum paylaşımı.
PeerJS (WebRTC DataChannel) + localStorage + IndexedDB üzerinde çalışır.

ÇALIŞTIRMA
----------
Kamera/mikrofon ve pano erişimi için sayfanın "güvenli bağlam"da açılması gerekir:
  • Yerel test:  python3 -m http.server 8080  →  http://localhost:8080
  • Yayın:       herhangi bir statik hosting (HTTPS) — Netlify/Vercel/GitHub Pages
  file:// ile açılırsa mesajlaşma çalışır, kamera/mikrofon kısıtlanabilir.

KİMLİK VE QR
------------
• Telefon numarası girildiği anda kimlik (peer ID) numaranın SHA-256 özetinden
  türetilir ve QR kod bu kimlikten üretilir. Numara ağ üzerinden ASLA gönderilmez;
  QR kodda da düz metin olarak yer almaz.
• Aynı numarayı bilen kişi "＋ Yeni Kişi Ekle" penceresine numarayı yazarak veya
  QR'ı okutarak istek gönderebilir.
• Numara sonradan değiştirilirse kimlik de değişir; bağlı kişilere otomatik
  "idchg" bildirimi gider ve kayıtları güncellenir.

AĞ / TURN
---------
app.js içindeki ICE listesinde yalnızca STUN sunucuları vardır. Farklı ağlar
(kurumsal NAT, mobil ağ) arasında bağlantı kurulamazsa kendi TURN sunucunuzu ekleyin:
  { urls: "turn:SUNUCU:3478", username: "kullanici", credential: "sifre" }

ÖZELLİKLER
----------
1  WhatsApp tarzı tek ekran; kişi/grup ekleme yalnızca üst bar ikonlarında
2  Profil fotoğrafı, slogan, 4 durumlu anlık durum (P2P ile senkron)
3  Telefon tabanlı gizli QR kimliği
4  Opsiyonel canlı konum (17 sn'de bir, OSM/Google/Yandex)
5  Her dosya türü: blob indirme + görsel/ses/video önizleme + medya çekmecesi
6  Çoklu grup sohbeti (üye ekle/çıkar, grup dosyaları)
7  Zamanlanmış mesaj (düzenle / şimdi gönder / iptal)
8  Sesli arama + Zoom tarzı görüntülü toplantı (mesh, ekran paylaşımı, el kaldırma)
9  Olay bazlı bildirim/zil sesleri (Web Audio ile üretilir, DND'de susar)
10 Yanıtla / sabitle / süreli mesaj / 4 haneli PIN kilidi

DOSYALAR
--------
index.html  style.css  app.js  i18n.js  sw.js  manifest.json  icons/
