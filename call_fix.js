
/* ==========================================================
   call_fix.js  (10.12.2026)
   Amac: sesli/goruntulu arama ve sesli mesajlarin karsi tarafa
         ulasmamasini duzeltmek.

   IKİ KOK NEDEN (statik olarak kanitlandi):
   1) app.js icindeki ICE yalnizca STUN iceriyor. Iki telefon
      mobil veride (CGNAT) ise STUN ile eslesme bulunamaz,
      medya akisi kurulamaz -> arama baglanmaz.
   2) app.js medya aramasini "PREFIX + uid" ile ariyor, ama
      gercek peer kimligi "PREFIX + uid ~ cihazAnahtari".
      PeerJS boyle bir peer bulamaz -> peer-unavailable.

   Bu dosya app.js'ten ONCE yuklenir ve window.Peer'i sarar.
   ========================================================== */
(function () {
  "use strict";

  var TURN = [
    { urls: "turn:openrelay.metered.ca:80",  username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ];

  function turnEkle(opts) {
    opts = opts || {};
    var cfg = opts.config || {};
    var list = (cfg.iceServers || []).slice();
    TURN.forEach(function (t) {
      var var_mi = list.some(function (x) {
        var u = Array.isArray(x.urls) ? x.urls : [x.urls];
        return u.indexOf(t.urls) > -1;
      });
      if (!var_mi) list.push(t);
    });
    var yeni = {};
    for (var k in cfg) if (Object.prototype.hasOwnProperty.call(cfg, k)) yeni[k] = cfg[k];
    yeni.iceServers = list;
    var out = {};
    for (var k2 in opts) if (Object.prototype.hasOwnProperty.call(opts, k2)) out[k2] = opts[k2];
    out.config = yeni;
    return out;
  }

  /* ---- cihaz peer kimligi onbellegi ---- */
  var CACHE = {};
  var UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function isit(uid) {
    try {
      if (!uid || !window.P2PCloud || typeof window.P2PCloud.devicePeers !== "function") return;
      Promise.resolve(window.P2PCloud.devicePeers(uid)).then(function (l) {
        if (!l || !l.length) return;
        for (var i = 0; i < l.length; i++) {
          var p = l[i];
          if (p && String(p).indexOf("~") > -1) { CACHE[uid] = String(p); return; }
        }
      }).catch(function () {});
    } catch (e) {}
  }

  function cozum(peer) {
    try {
      if (typeof peer !== "string") return peer;
      if (peer.indexOf("~") > -1) return peer;      /* zaten cihaz kimligi */
      var m = peer.match(UUID);
      if (!m) return peer;
      var uid = m[0];
      if (CACHE[uid]) return CACHE[uid];
      isit(uid);                                     /* arka planda tazele */
      return peer;
    } catch (e) { return peer; }
  }

  /* ---- onbellegi sicak tut ---- */
  function sicak() {
    try {
      var uidler = {};
      var els = document.querySelectorAll("[data-cid],[data-peer],[data-prof],[data-uid]");
      for (var i = 0; i < els.length && i < 60; i++) {
        var e = els[i];
        var v = e.getAttribute("data-cid") || e.getAttribute("data-peer") ||
                e.getAttribute("data-prof") || e.getAttribute("data-uid");
        var mu = v && v.match(UUID);
        if (mu) uidler[mu[0]] = 1;
      }
      /* localStorage'daki kişi kayitlarindan da topla */
      try {
        for (var j = 0; j < localStorage.length && j < 40; j++) {
          var val = localStorage.getItem(localStorage.key(j)) || "";
          var all = val.match(new RegExp(UUID.source, "gi")) || [];
          for (var k = 0; k < all.length && k < 20; k++) uidler[all[k]] = 1;
        }
      } catch (e2) {}
      var n = 0;
      for (var u in uidler) { if (n++ > 40) break; if (!CACHE[u]) isit(u); }
    } catch (e) {}
  }

  /* ---- Peer sinifini sar ---- */
  var Gercek = null;

  function sar(P) {
    if (!P || !P.prototype || P.prototype.__cfx) return P;
    P.prototype.__cfx = true;

    var oc = P.prototype.call;
    if (typeof oc === "function") {
      P.prototype.call = function (peer, stream, options) {
        return oc.call(this, cozum(peer), stream, options);
      };
    }
    var on = P.prototype.connect;
    if (typeof on === "function") {
      P.prototype.connect = function (peer, options) {
        return on.call(this, cozum(peer), options);
      };
    }
    return P;
  }

  try {
    Object.defineProperty(window, "Peer", {
      configurable: true,
      get: function () { return Gercek; },
      set: function (v) { Gercek = sar(v); }
    });
  } catch (e) {}

  /* yapici seceneklerine TURN ekle (Peer cagrilari icin) */
  var sariliyor = false;
  function kur() {
    var P = window.Peer;
    if (!P || sariliyor) return;
    sariliyor = true;
    var Sarmal = function (id, opts) {
      return new P(id, turnEkle(opts));
    };
    Sarmal.prototype = P.prototype;
    try { Sarmal.__proto__ = P; } catch (e) {}
    try { window.Peer = Sarmal; } catch (e) {}
  }

  var bekle = setInterval(function () {
    if (window.Peer) { kur(); sicak(); clearInterval(bekle); baslat(); }
  }, 200);

  function baslat() {
    setInterval(sicak, 10000);
    try {
      document.addEventListener("visibilitychange", function () { if (!document.hidden) sicak(); });
    } catch (e) {}
    window.P2PCagriOnbellek = { temizle: function () { CACHE = {}; }, sicak: sicak, bak: function () { return CACHE; } };
  }
})();
