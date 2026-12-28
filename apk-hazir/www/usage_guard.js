/* Metodis — Supabase kullanımını azaltan ayar (egress_fix.js bunu okur)
   pullQueue / pullNotifies yoklamasını 15 sn yerine 60 sn'ye çıkarır.
   Mesajlar Realtime kanalından anında gelmeye devam eder; bu sadece yedek yoklamadır. */
(function () {
  try { window.__EGRESS_Q_TTL = 60000; } catch (e) {}
})();
