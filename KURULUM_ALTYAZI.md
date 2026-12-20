# Canli Altyazi + Ceviri Kurulumu (son surum)

## Yeni / degisen dosyalar
- `speechCaptions.js` (yeni): Capacitor native `SpeechCaptions` koprusu (`isAvailable/start/stop`, `onPartial/onFinal/onState/onError`). Web `webkitSpeechRecognition` yedegi YOKTUR. `start({lang, pcm})` gonderir.
- `captions.js` (yeni): Opak panel (rgba(12,12,16,.96)), 500 segment bellegi + TAMAMI kaydirilabilir liste, otomatik kaydirma + "Yeni altyazilar" dugmesi, "Altyazilari kaydet" (UTF-8 BOM TXT), CC aktarimi, otomatik acma.
  - Ceviri yalnizca final segmentte, mevcut `P2PTranslate.translate()` ile yapilir; ara sonuclar cevrilmez.
  - Gelen CC paketi tekrar cevrilmez (oldugu gibi gosterilir).
  - Panel basliginda **"Oto ceviri: Acik/Kapali"** dugmesi vardir; tercih IndexedDB `p2p_settings/kv` (`cap_auto`) + localStorage yansimasinda saklanir. Kapaliyken arama basinda otomatik acilmaz.
  - Kullanici gorusme sirasinda CC dugmesiyle altyaziyi kapatirsa ayni gorusmede otomatik tekrar acilmaz.
- `plugins/android/SpeechCaptionsPlugin.java` (yeni): Native SpeechRecognizer eklentisi.
- `plugins/android/MainActivity.java`: `registerPlugin(SpeechCaptionsPlugin.class);`
- `android/app/src/main/java/com/metodis/chat/SpeechCaptionsPlugin.java`: ayni dosyanin referans kopyasi.
- `index.html`: `speechCaptions.js?v=1` + `captions.js?v=1`, `translate.js` sonrasina eklendi.
- `call_v2.js`: sinyallesme paketlerine `lang` alani eklendi; gelen `lang` -> `__p2pCapPeerLang`, arama yapan/aranan kimligi -> `__p2pCapPeerId`.
- `call_grp.js`: giden tum grup sinyallerine `lang` eklendi; gelen `lang`/`from` -> `__p2pCapPeerLang`/`__p2pCapPeerId`; `CC` paketi grupta iletiliyor.
- `.github/workflows/build-apk.yml`: APK derlemesinde plugin Java dosyasini kopyalar ve MainActivity'ye kaydi ekler.
- `apk-hazir/package.json`: `@capacitor/filesystem` eklendi (TXT kaydi icin).
- `cloud/worker/worker.js`: canlida calisan 14.008 B surum ile esitlendi (`/media` rotasi, R2 `MEDIA`, `ownerDir` kurali).

## Native eklenti davranisi
- Android 12+ (API 31): once `createOnDeviceSpeechRecognizer` denenir.
- Android 13+ (API 33): `checkRecognitionSupport` ile on-device dil paketi kontrol edilir; paket yoksa `triggerModelDownload` tetiklenir ve normal `createSpeechRecognizer`a dusulur.
- Kesintisiz dongu eklenti icindedir: onResults sonrasi 220 ms, `NO_MATCH`/`SPEECH_TIMEOUT` 180 ms, `RECOGNIZER_BUSY` 500 ms; `ERROR_CLIENT`, izin ve ag hatalarinda durur. Art arda 5 hatadan sonra `paused` + panelde "Tekrar Baslat".
- `handleOnPause`: uygulama arka plana gecince tanima durdurulur ve kaynaklar bırakılır; `onDestroy` ayni sekilde.

## Mikrofon cakismasi (C2)
- Android 13+ cihazlarda varsayilan olarak `RecognizerIntent.EXTRA_AUDIO_SOURCE` + `EXTRA_AUDIO_SOURCE_SAMPLING_RATE=16000` + `EXTRA_AUDIO_SOURCE_ENCODING=PCM_16BIT` + `EXTRA_AUDIO_SOURCE_CHANNEL_COUNT=1` ile `AudioRecord` (`VOICE_RECOGNITION`) PCM'i pipe uzerinden tanıyıcıya beslenir; boylece WebRTC ile tanıyıcının kendi mikrofon oturumu cakismaz.
- Taniyici PCM kaynagini reddederse (ERROR_CLIENT/ERROR_AUDIO) eklenti bir kez standart mikrofon tanimasina duser; lane 12/13 (dil paketi yok) durumunda cevrimici tanimaya duser.
- Android 12 ve altinda PCM yolu yoktur; standart tanima kullanilir (WebRTC ile cakisma bu cihazlarda gorulebilir).

## Izinler
- `android.permission.RECORD_AUDIO` (uygulamada zaten mevcut). Eklenti izin yoksa Capacitor izin akisiyla ister; reddedilirse `permission_denied` olayi + cokme yok.
- TXT kaydi: `@capacitor/filesystem` sirasi DOCUMENTS -> DOWNLOADS -> CACHE; web'de blob indirme. Android 10+ ek izin gerekmez; Android 9 ve altinda Documents basarisiz olursa Downloads/Cache denenir.

## Dosya bicimi
```
[2026-12-20 14:32:05] Ahmet (tr): orijinal cumle
[2026-12-20 14:32:05] Ceviri (en): translated sentence
```
UTF-8 + BOM, satir sonu CRLF, ad: `p2p-altyazi-<kisi>-<YYYYMMDD-HHmm>.txt`.

## Dogrulama durumu
- Kod seviyesi: tum JS dosyalari `node --check` ile temiz; captions.js davranis testi (tarayici) asagida raporda.
- Gercek Android cihaz testi (izin akisi, on-device tanima, 2 dk kesintisizlik, iki cihaz arasi CC, TXT'in Documents'a yazilmasi, PCM mic cakismasi) bu ortamda yapilamadi; APK derlenip cihazda denenmelidir.
