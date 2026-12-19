# Metodis yedek köprüsü (Cloudflare Worker)

Supabase JWT'yi doğrular, `x-p2p-phone` başlığındaki numarayı normalize edip
`HMAC-SHA256(GH_PEPPER, numara)` ile `backup_id` üretir (numara diske/URL'e/loga yazılmaz).
Dosyaları GitHub private depoya Git Data API ile tek commit'te (parents: []) tutar:
`backups/<backup_id>.json` (manifest) ve `backups/<backup_id>.p2pb.NNN` (parçalar).

## Uçlar
- `GET  /backup/manifest`  → manifest (yoksa 404)
- `PUT  /backup/manifest`  → manifest yaz (en fazla 1 MB)
- `GET  /backup/part?name=NNN` → parça
- `PUT  /backup/part?name=NNN` → parça yükle (en fazla MAX_PART, varsayılan 16 MB; aşılırsa 413)
- `DELETE /backup/part?name=NNN` → eski parçayı sil

## Kurulum
```bash
cd cloud/worker
npm i -g wrangler
wrangler login
wrangler secret put SUPABASE_URL        # https://uvzopmkttkcrtdlrkhmw.supabase.co
wrangler secret put SUPABASE_ANON_KEY   # config.js içindeki anonKey
wrangler secret put GITHUB_TOKEN        # fine-grained PAT: yalnız bu depoya Contents: Read and write
wrangler secret put GITHUB_REPO         # ornek: kullanici/metodis-backups  (PRIVATE depo)
wrangler secret put GH_PEPPER           # rastgele uzun gizli metin (ornek: openssl rand -hex 32)
wrangler deploy
```
Deploy sonrası çıkan adresi (`https://metodis-backup.<alt>.workers.dev`) uygulamada
`config.js` → `backupWorker: "..."` alanına yaz (veya uygulama içinde `P2PCloudBackup._setWorker(url)`).

Notlar: Her istek oturum ister (401). Parça adları `[0-9A-Za-z_-]{1,32}` ile sınırlıdır.
Başarısız istekte otomatik tekrar döngüsü yoktur.
