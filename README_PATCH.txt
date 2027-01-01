PATCH:
- PC QR ekranina 'Uygulamayi indir (APK)' butonu eklendi.
- PC QR-only modda #deskInstallBtn (cark yanindaki kur/indir) gizlendi.
- Davet linki (invite.js/app.js) -> https://lkrknc-commits.github.io/metodis-chat/apk.html
- Yeni sayfa: /apk.html (GitHub API ile latest release asset linkini bulur ve otomatik indirir)

Kurulum:
1) ZIP'i ac
2) Icindeki dosyalari repo kokune ayni yollarla kopyala (ustune yaz)
3) Commit + Push

Not:
- Bu cozum 'direct download' icin GitHub'in en stabil asset URL'sini (browser_download_url) kullanir.
- Release icinde 'app-release.apk' asset'i olmak zorunda.
