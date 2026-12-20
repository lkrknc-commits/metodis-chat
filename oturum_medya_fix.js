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
  function findBtns(mp) {
    var out = [], all = document.querySelectorAll(".dl-btn[data-mp]");
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute("data-mp") === mp) out.push(all[i]);
    return out;
  }
  async function fetchMedia(mp) {
    if (URLMAP[mp]) return URLMAP[mp];
    var C = G.P2PCloud; if (!C || typeof C.chatMediaUrl !== "function") return "";
    var url = "";
    try { url = await C.chatMediaUrl(mp); } catch (e) { url = ""; }
    if (!url) return "";
    try {
      var resp = await fetch(url);
      if (resp && resp.ok) {
        var blob = await resp.blob();
        if (blob && blob.size) { URLMAP[mp] = URL.createObjectURL(blob); return URLMAP[mp]; }
      }
    } catch (e) {}
    var tok = accessToken();
    if (tok) {
      try {
        var r2 = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
        if (r2.ok) {
          var b2 = await r2.blob();
          if (b2 && b2.size) { URLMAP[mp] = URL.createObjectURL(b2); return URLMAP[mp]; }
        }
      } catch (e) {}
    }
    return "";
  }
  function heal(root) {
    var els = (root || document).querySelectorAll('img.media[data-mp], video.media[data-mp], audio[data-mp]');
    for (var i = 0; i < els.length; i++) {
      (function (el) {
        var mp = el.getAttribute("data-mp"); if (!mp) return;
        var cur = el.getAttribute("src") || "";
        if (cur && cur.indexOf("blob:") === 0) return;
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

  /* indirme dugmesi: href yoksa medyayi cek, sonra indir */
  function bindDl() {
    if (G.__omDlBound) return; G.__omDlBound = true;
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest(".dl-btn") : null;
      if (!a) return;
      var href = a.getAttribute("href") || "";
      if (href) return;
      var mp = a.getAttribute("data-mp") || ""; if (!mp) return;
      ev.preventDefault(); ev.stopPropagation();
      fetchMedia(mp).then(function (u) {
        if (!u) { try { alert("Dosya bulunamadi veya silinmis."); } catch (e) {} return; }
        var name = a.getAttribute("download") || "dosya";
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
    setInterval(tick, 1500);
    try {
      var box = document.getElementById("messages") || document.body;
      if (window.MutationObserver && box) new MutationObserver(function () { heal(box); }).observe(box, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
