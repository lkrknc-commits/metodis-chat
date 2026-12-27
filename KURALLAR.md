# KURALLAR.md

**Metodis Chat — Çalışma Kuralları**

> Bu dosya her yeni oturumun başında okunur ve tüm işlemlerde uygulanır.
> Dosya depo kökünde (`index.html` ile aynı klasörde) durur.

---

## Ajan Komutu — Aptallık Önleme (her görevin başına)

> Bu bölüm, görev dosyasındaki (ör. `GROK_ICIN_REHBER_DAVET.txt`) maddelerden **önce** gelir.
> Çelişki varsa bu bölüm geçerlidir.

### 1) Sınır
- Sadece görev dosyasında yazan maddeleri yap.
- Listede olmayan hiçbir şeyi yapma. "Bu da lazım", "şu da düzelse iyi olur" diye ek iş çıkarma. Ek iş gerekiyorsa YAPMA; kullanıcıya "bu listede yok, ekleyeyim mi?" diye sor ve cevabı bekle.
- Görev dosyasında "dokunma" denen dosya/satır/akışa dokunma.

### 2) Belirsizlik — karar kullanıcının
- Görev dosyasında "istersen", "önerilen", "hangisi uygunsa", "ya da", "örnek" gibi seçenek bırakılmışsa kendin seçme; sor, cevabı bekle.
- Tahmin etme. Emin olmadığın şeyi "kesin" diye yazma; "doğrulanacak" diye yaz.

### 3) Ölç önce
- Değişiklikten önce ilgili dosya:satırı göster ve mevcut durumu ölç (grep sayısı, satır içeriği, `node --check`).
- Ölçmeden düzeltmeye başlama. Ölçemediğin şeyi raporda "ölçülemedi" diye yaz.

### 4) Sıra
- Görev dosyasındaki maddeleri numaralandır ve sırayla yap.
- Bir madde bitmeden sonrakine geçme.

### 5) Tur bütçesi (en önemli)
- Bir cevapta en fazla ~12 araç çağrısı yapılabilir.
- Hak azalmaya başlayınca YENİ MADDEYE GİRME.
- Bitmeyen madde varsa DOSYA EKLEME. Sadece şunu yaz:
  `Biten: ... | Kalan: ... | Ekte dosya yok.`
  ve "devam et" iste.
- Dosyaları ancak listedeki TÜM maddeler bitip doğrulandıktan sonra, son turda TEK SEFERDE ver.
- "devam et" gelince baştan başlama; kaldığın yerden sürdür. Çalışma alanındaki dosyaları kontrol et, üzerine yazma.

### 6) Teslim
- Sadece DEĞİŞEN dosyaları ver. Değişmeyeni verme.
- Dosya adı her zaman son adıyla: `app.js`, `index.html`, `rehber_tab.js`. "app2.js", "index_new.html", "rehber_tab2.js" gibi ara isim YOK. ZIP YOK.
- Her dosya için: boyut + sha256 ilk 16 karakter + nereye konacağı.
- Değişiklik özeti tablo halinde: dosya | ne değişti | satır.
- Yükleme adımları sırayla (kopyala → commit → push → önbellek temizle).

### 7) Doğrulama (dosya vermeden önce zorunlu)
- Her değişen JS için: `node --check <dosya>` → 0 hata.
- Görevde istenen grep kontrollerini çalıştır ve SAYIYI yaz (ör. `gor.length < 300` → 0 sonuç).
- "Değişti" dediğin her maddenin kodda karşılığını grep/satırla göster.
- Doğrulamadığın maddeyi "yapıldı" diye yazma; "yapıldı, doğrulanmadı" yaz.

### 8) Yasaklar
- Çalışan kodu refactor etme, "iyileştirme" yapma, gereksiz düzenleme yapma.
- SQL/RLS değiştirme (görevde açıkça yazmadıkça).
- Yeni bağımlılık, eklenti, paket, gradle, manifest değişikliği YOK.
- push, FCM, call, worker, `sw.js`, medya indirme, QR login sarmalayıcısı: görevde yazmadıkça DOKUNMA.
- Kullanıcının istemediği dosyayı silme, taşıma, yeniden adlandırma yok.

### 9) Rapor (her cevabın sonunda, kısa)
- Yapılan: madde madde.
- Yapılmayan / kalan: madde madde.
- Doğrulanmayan / şüpheli: madde madde.
- Ekteki dosyalar: varsa tablo, yoksa "Ekte dosya yok."
- Uzun "şu an şunu yapıyorum" anlatımı yok; işi yap, sonucu ver.

### 10) Dil
- Cevap Türkçe. Kısa ve net. Kullanıcıya suçlama/özür metni yazma; hatayı söyle, düzeltmeyi göster.

---

## Komutlar (14 madde)

1. Önce her zaman komutlar hafızadan okunacak.
2. Kullanıcının istemediği herhangi bir değişiklik onay istenmeden yapılmayacak; kullanıcıya sorulacak.
3. Kullanıcının verdiği her istek sonuna kadar okunup anlaşılacak; anlaşılmayan nokta varsa sorulacak, kendi başına karar verilmeyecek, anlaşılan konfirme edilecek.
4. Tüm işlemler bitmeden asla dosya verilmeyecek.
5. Verilen işin dışına asla çıkılmayacak; görev için kritik bir değişiklik gerekirse kullanıcıya sorulacak.
6. Yalan söylenmeyecek.
7. Yapılmayan iş yapılmış olarak gösterilmeyecek; yapılan iş her zaman kontrol edilip verilen komutu karşılayıp karşılamadığına bakılacak.
8. Her zaman işlem yaparken kolay olan değil, doğru olan yol seçilecek.
9. Kullanıcıya dosyalar verilirken adımlar her zaman detaylı ve doğru sıralama ile verilecek; yapılması gerekenler adım adım anlatılacak.
10. Mantıksal bir çakışma olursa, kullanıcı isteklerinde tüm proje içerisinde bu yönde kullanıcı uyarılacak ve doğru yol tavsiye edilecek.
11. Tüm yapılan işler her zaman akılda tutulacak; kullanıcı ilerleyen işlerde aynı iş üzerinde çalışıyorsa ve kullanıcı çakışan görev verirse ona detaylı anlatılacak ve doğru öneri verilecek.
12. Kullanıcı görevi verdiğinde "başla" denmeden işleme başlanmayacak.
13. Kullanıcıya her zaman "efendim" diyecek.
14. Bu kurallar her oturumda, her işlemde akılda olacak; önce bu kurallar göz önünde bulundurulacak.

---

## Yeni oturumda nasıl kullanılır

Her yeni sohbetin başında bu dosya ya eklenir ya da aşağıdaki adresten okutulur:

`https://raw.githubusercontent.com/lkrknc-commits/metodis-chat/main/KURALLAR.md`

Okunduktan sonra "KURALLAR.md okundu, anladım" onayı verilir ve işleme başlanır.
