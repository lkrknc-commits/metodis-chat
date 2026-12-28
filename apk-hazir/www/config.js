/* Supabase yapılandırması — kendi projenizin değerleriyle doldurun. */
window.P2P_CONFIG = {
  backupWorker: "https://metodis-backup.lkrknc.workers.dev",
  url: "https://uvzopmkttkcrtdlrkhmw.supabase.co",
  anonKey: "sb_publishable_1v5ZT00uGpJ7j444aDWkBw_PlMfAThF",
  telegramBot: "metodis_p2p_2026_bot",
  pushEnabled: false,

  /* ---- TURN (mobil veride arama icin gerekli) ----
     metered.ca -> TURN Server: 3 deger. Bos ise yalnizca STUN kullanilir.
     Örnek:
       turnUrl : "turn:global.relay.metered.ca:443",
       turnUrl2: "turn:global.relay.metered.ca:80",
       turnUser: "kullanici",
       turnPass: "sifre"
  */
  /* ---- Firebase Phone Auth (SMS OTP) ----
     Firebase Console -> Proje ayarlari -> Web app -> config degerlerini buraya yazin.
     Bos (null) ise telefon ile kayit adimi yerine eski kayit formu acilir. */
  firebase: {
    apiKey: "AIzaSyDBiWgYaDUVH0fBl-LlMslPQJgIXhUEgHU",
    authDomain: "metodis-chat-8dce5.firebaseapp.com",
    projectId: "metodis-chat-8dce5",
    storageBucket: "metodis-chat-8dce5.firebasestorage.app",
    messagingSenderId: "8260016608",
    appId: "1:8260016608:web:273e91ddd1a0dd37527385"
  },

  turnUrl: "",
  turnUrl2: "",
  turnUser: "",
  turnPass: ""
};
