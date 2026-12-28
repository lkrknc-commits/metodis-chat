/* Bulut yedek: gruplar, kişiler ve sohbetler cihazda "Tüm verileri sil" yapılsa bile Supabase'den geri gelir.
   Gereken tablo: supabase_backup.sql (Supabase -> SQL Editor -> Run). Tablo yoksa sessizce bekler. */
(function () {
  if (window.__p2pBackup) return; window.__p2pBackup = true;
  var TABLE = "p2p_backups";
  var cfg = window.P2P_CONFIG || {};
  var sb = null;
  try { if (window.supabase && cfg.url && cfg.anonKey) sb = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) {}
  if (!sb) return;
  var uid = null, busy = false, last = "";
  var SKIP = { p2p_device_key: 1, p2p_backup_try: 1, p2p_tr_cache_v1: 1, p2p_ui_live_v1: 1, p2p_tr_speak: 1, p2p_call_tr_on: 1, p2p_upd_seen: 1 };
  var _set = Storage.prototype.setItem;
  function snap() {
    var o = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf("p2p_") !== 0 || SKIP[k]) continue;
        o[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return o;
  }
  function hasLocal() {
    try { return !!(localStorage.getItem("p2p_groups") || localStorage.getItem("p2p_contacts")); } catch (e) { return true; }
  }
  function kaydet() {
    if (!uid || busy) return;
    var data = snap();
    var js = JSON.stringify(data);
    if (js === last || js === "{}") return;
    if (js.length > 600000) return;
    var __now = Date.now();
    if (window.__bkLastTry && __now - window.__bkLastTry < 60000) return;
    window.__bkLastTry = __now;
    busy = true;
    try {
      sb.from(TABLE).upsert({ user_id: uid, data: data, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
        .then(function (r) { busy = false; if (r && r.error) { console.warn("yedek:", r.error.message); } else { last = js; } })
        .catch(function () { busy = false; });
    } catch (e) { busy = false; }
  }
  function geriYukle() {
    if (!uid || hasLocal()) return;
    var flag = null;
    try { flag = sessionStorage.getItem("p2p_backup_try"); } catch (e) {}
    if (flag === "1") return;
    try { sessionStorage.setItem("p2p_backup_try", "1"); } catch (e) {}
    try {
      sb.from(TABLE).select("data").eq("user_id", uid).maybeSingle().then(function (r) {
        var d = r && r.data && r.data.data;
        if (!d || typeof d !== "object") return;
        var n = 0;
        Object.keys(d).forEach(function (k) {
          if (k.indexOf("p2p_") !== 0 || SKIP[k]) return;
          if (typeof d[k] === "string") { try { _set.call(localStorage, k, d[k]); n++; } catch (e) {} }
        });
        if (n > 0) { try { sessionStorage.removeItem("p2p_backup_try"); } catch (e) {} location.reload(); }
      }).catch(function () {});
    } catch (e) {}
  }
  function auth() {
    try {
      sb.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        var u = s && s.user;
        if (u && u.id && u.id !== uid) { uid = u.id; geriYukle(); }
      }).catch(function () {});
    } catch (e) {}
  }
  try {
    Storage.prototype.setItem = function (k, v) {
      var r = _set.apply(this, arguments);
      try { if (typeof k === "string" && k.indexOf("p2p_") === 0 && !SKIP[k]) setTimeout(kaydet, 2500); } catch (e) {}
      return r;
    };
  } catch (e) {}
  try { sb.auth.onAuthStateChange(function () { auth(); }); } catch (e) {}
  auth();
  setInterval(function () { kaydet(); }, 180000);
  window.addEventListener("beforeunload", function () { try { kaydet(); } catch (e) {} });
  window.P2PBackup = { kaydet: kaydet, geriYukle: geriYukle };
})();
