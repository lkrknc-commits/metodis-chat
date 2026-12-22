/* Metodis P2P - oturum ve medya duzeltmesi
   1) Cikis: yalniz BU cihazin oturumu kapanir; sunucuya global signOut GITMEZ.
      QR ile giren bilgisayarda cikis yapilinca telefondaki oturum yasamaya devam eder.
   2) Alicida gorunmeyen r2 medyalari icin kendini onaran yukleyici + indirme. */
(function () {
  "use strict";
  if (window.__p2pOturumMedyaFix) return;
  window.__p2pOturumMedyaFix = true;
  var G = window;

  function isQrComp() { try { return !!localStorage.getItem("p2p_qr_comp"); } catch (e) { return false; } }
  function clearAuthKeys() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^sb-.*-auth-token/.test(k)) keys.push(k);
      }
      keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      return keys.length;
    } catch (e) { return 0; }
  }
  function accessToken() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k)) {
          var v = JSON.parse(localStorage.getItem(k) || "null");
          if (v && v.access_token) return v.access_token;
          if (v && v.currentSession && v.currentSession.access_token) return v.currentSession.access_token;
        }
      }
    } catch (e) {}
    return "";
  }

  /* ---- 1) P2PCloud.signOut: yalniz yerel temizlik ---- */
  function wrapCloud() {
    var C = G.P2PCloud; if (!C || C.__omSignOutWrapped) return !!C;
    C.signOut = function () {
      clearAuthKeys();
      if (isQrComp()) { try { localStorage.removeItem("p2p_qr_comp"); localStorage.removeItem("p2p_qr_phone"); } catch (e) {} }
      return Promise.resolve();
    };
    C.__omSignOutWrapped = true;
    return true;
  }

  /* ---- 2) r2 medya: alicida kendini onaran yukleyici ---- */
  var URLMAP = {};

  var MISS_KEY = "p2p_media_miss_v1", MISS_TTL = 24 * 60 * 60 * 1000, MISS = null;
  function missLoad() {
    if (MISS) return MISS;
    try { MISS = JSON.parse(localStorage.getItem(MISS_KEY) || "{}") || {}; } catch (e) { MISS = {}; }
    return MISS;
  }
  function missSave() {
    try {
      var m = missLoad(), ks = Object.keys(m);
      if (ks.length > 1500) { ks.sort(function (a, b) { return m[a] - m[b]; }); for (var i = 0; i < ks.length - 1200; i++) delete m[ks[i]]; }
      localStorage.setItem(MISS_KEY, JSON.stringify(m));
    } catch (e) {}
  }
  function missIs(mp) { var m = missLoad(), tt = m[String(mp)]; return !!(tt && Date.now() - tt < MISS_TTL); }
  function missAdd(mp) { var m = missLoad(); m[String(mp)] = Date.now(); missSave(); }
  function findBtns(mp) {
    var out = [], all = document.querySelectorAll(".dl-btn[data-mp]");
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute("data-mp") === mp) out.push(all[i]);
    return out;
  }
  async function fetchMedia(mp) {
    if (URLMAP[mp]) return URLMAP[mp];
    if (missIs(mp)) return "";
    var C = G.P2PCloud; if (!C || typeof C.chatMediaUrl !== "function") return "";
    var url = "";
    var hard = false;
    try { url = await C.chatMediaUrl(mp); } catch (e) { url = ""; }
    if (!url) { missAdd(mp); return ""; }
    try {
      var resp = await fetch(url);
      if (resp && resp.ok) {
        var blob = await resp.blob();
        if (blob && blob.size) { URLMAP[mp] = URL.createObjectURL(blob); return URLMAP[mp]; }
      } else if (resp && (resp.status === 404 || resp.status === 400 || resp.status === 403)) hard = true;
    } catch (e) {}
    var tok = accessToken();
    if (tok) {
      try {
        var r2 = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
        if (r2.ok) {
          var b2 = await r2.blob();
          if (b2 && b2.size) { URLMAP[mp] = URL.createObjectURL(b2); return URLMAP[mp]; }
        } else if (r2.status === 404 || r2.status === 400 || r2.status === 403) hard = true;
      } catch (e) {}
    }
    if (hard) missAdd(mp);
    return "";
  }
  function heal(root) {
    var els = (root || document).querySelectorAll('img.media[data-mp], video.media[data-mp], audio[data-mp]');
    for (var i = 0; i < els.length; i++) {
      (function (el) {
        var mp = el.getAttribute("data-mp"); if (!mp) return;
        var cur = el.getAttribute("src") || "";
        if (cur && cur.indexOf("blob:") === 0) return;
        if (missIs(mp)) return;
        if (el.__omBusy) return; el.__omBusy = 1;
        fetchMedia(mp).then(function (u) {
          if (!u) { el.__omBusy = 0; return; }
          el.src = u;
          if (el.tagName !== "IMG") { try { el.load(); } catch (e) {} }
          findBtns(mp).forEach(function (b) {
            b.setAttribute("href", u);
            try { if (!b.getAttribute("download")) b.setAttribute("download", "dosya"); } catch (e) {}
          });
        });
      })(els[i]);
    }
  }

  /* ---- 3) APK (Capacitor) icinde indirme: Downloader eklentisi / Filesystem ---- */
  function capNative() { try { return !!(G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function capPlugin(n) { try { return (G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins[n]) || null; } catch (e) { return null; } }
  function isHttp(u) { return /^https?:\/\//i.test(String(u || "")); }
  function safeName(n) { n = String(n || "").trim() || "dosya"; return n.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120); }
  function blobB64(blob) {
    return new Promise(function (res, rej) {
      try {
        var fr = new FileReader();
        fr.onload = function () { var s = String(fr.result || ""); var i = s.indexOf(","); res(i >= 0 ? s.slice(i + 1) : s); };
        fr.onerror = function () { rej(new Error("okunamadi")); };
        fr.readAsDataURL(blob);
      } catch (e) { rej(e); }
    });
  }
  /* APK icinde kaydet: once DownloadManager (https URL), olmazsa base64 ile cihaza yaz */
  function saveNative(url, blob, name) {
    name = safeName(name);
    var D = capPlugin("Downloader"), F = capPlugin("Filesystem");
    if (D && typeof D.saveAs === "function" && isHttp(url)) {
      return Promise.resolve(D.saveAs({ url: url, name: name })).then(function (r) { if (r && r.cancelled) return "cancelled"; return "downloader"; }).catch(function () { return ""; });
    }
    if (D && typeof D.saveBase64As === "function" && blob && blob.size) {
      return blobB64(blob).then(function (b64) { return D.saveBase64As({ data: b64, name: name }); }).then(function (r) { if (r && r.cancelled) return "cancelled"; return "downloader"; }).catch(function () { return ""; });
    }
    if (D && typeof D.download === "function" && isHttp(url)) {
      return Promise.resolve(D.download({ url: url, name: name })).then(function () { return "downloader"; }).catch(function () { return ""; });
    }
    if (D && typeof D.saveBase64 === "function" && blob && blob.size) {
      return blobB64(blob).then(function (b64) { return D.saveBase64({ data: b64, name: name }); }).then(function () { return "downloader"; }).catch(function () { return ""; });
    }
    if (F && typeof F.writeFile === "function" && blob && blob.size) {
      return blobB64(blob).then(function (b64) {
        return F.writeFile({ path: name, data: b64, directory: "DOCUMENTS", recursive: true });
      }).then(function () { return "filesystem"; }).catch(function () { return ""; });
    }
    return Promise.resolve("");
  }

  /* indirme dugmesi: APK'da yerel indirme, tarayicida eskisi gibi */
  function bindDl() {
    if (G.__omDlBound) return; G.__omDlBound = true;
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest(".dl-btn") : null;
      if (!a) return;
      var href = a.getAttribute("href") || "";
      var mp = a.getAttribute("data-mp") || "";
      var name = a.getAttribute("download") || "dosya";

      if (capNative() && (capPlugin("Downloader") || capPlugin("Filesystem"))) {
        ev.preventDefault(); ev.stopPropagation();
        (async function () {
          var url = "";
          if (mp && G.P2PCloud && typeof G.P2PCloud.chatMediaUrl === "function") {
            try { url = await G.P2PCloud.chatMediaUrl(mp); } catch (e) { url = ""; }
          }
          if (!isHttp(url) && isHttp(href)) url = href;
          var blob = null;
          if (!(capPlugin("Downloader") && isHttp(url))) {
            try {
              var src = URLMAP[mp] || (href.indexOf("blob:") === 0 ? href : "");
              if (!src && mp) src = await fetchMedia(mp);
              if (src) { var rr = await fetch(src); if (rr && rr.ok) blob = await rr.blob(); }
            } catch (e) { blob = null; }
          }
          var how = await saveNative(url, blob, name);
          if (!how) { try { alert("Dosya indirilemedi."); } catch (e) {} }
        })();
        return;
      }

      if (href) return;
      if (!mp) return;
      ev.preventDefault(); ev.stopPropagation();
      fetchMedia(mp).then(function (u) {
        if (!u) { try { alert("Dosya bulunamadi veya silinmis."); } catch (e) {} return; }
        var tmp = document.createElement("a");
        tmp.href = u; tmp.download = name; document.body.appendChild(tmp); tmp.click(); tmp.remove();
        a.setAttribute("href", u);
      });
    }, true);
  }

  function tick() {
    try { wrapCloud(); } catch (e) {}
    try { heal(document); } catch (e) {}
  }
  function boot() {
    bindDl();
    tick();
    setInterval(tick, 10000);
    try {
      var box = document.getElementById("messages") || document.body;
      if (window.MutationObserver && box) new MutationObserver(function () { heal(box); }).observe(box, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
