/* ==========================================================
   sohbet_medya_fix.js
   1) "Kendi kendine sohbet" (sender_id === recipient_id) satirlarini
      buluttan cekimde ve yerel kayitta engeller.
   2) "Adminle Chat" girisinin sohbet listesi her yeniden cizildiginde
      kaybolmamasi (iki cihazda ayni gorunmesi) icin listeye geri koyar.
   3) Gelen dosya/medya "Indir" dugmesine basinca calisan indirici:
      once media URL (R2 / chat-media), olmazsa IndexedDB blob'u. Indirme bitince
      tekil sohbette medya R2'den silinir (gecici tutma).
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pSohbetMedyaFix) return;
  window.__p2pSohbetMedyaFix = 1;

  function meId() {
    try { return String((JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}).id || ""); }
    catch (e) { return ""; }
  }
  function toast(m, k) { try { if (typeof window.toast === "function") window.toast(m, k || "ok"); } catch (e) {} }

  /* --- 1) yerel kayittaki kendi kendine sohbeti temizle --- */
  function cleanLocal() {
    var me = meId(); if (!me) return false;
    var changed = false;
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf("p2p_msgs") !== 0 && k.indexOf("p2p_contacts") !== 0 && k.indexOf("p2p_unread") !== 0) return;
        try {
          var v = JSON.parse(localStorage.getItem(k) || "null");
          if (!v || typeof v !== "object" || Array.isArray(v)) return;
          var ch = false;
          if (Object.prototype.hasOwnProperty.call(v, me)) { delete v[me]; ch = true; }
          if (k.indexOf("p2p_contacts") === 0) {
            Object.keys(v).forEach(function (kk) {
              var c = v[kk];
              if (c && typeof c === "object" && (String(c.id) === me || String(c.profileId) === me)) { delete v[kk]; ch = true; }
            });
          }
          if (ch) { localStorage.setItem(k, JSON.stringify(v)); changed = true; }
        } catch (e) {}
      });
    } catch (e) {}
    return changed;
  }

  /* --- 1b) buluttan cekimde kendi kendine yazilmis satirlari ele --- */
  var tries = 0;
  var wrapTimer = setInterval(function () {
    tries++;
    var C = window.P2PCloud;
    if (C && !C.__smWrapped && typeof C.pullQueue === "function") {
      clearInterval(wrapTimer);
      var orig = C.pullQueue;
      C.pullQueue = async function (sinceIso) {
        var rows = [];
        try { rows = (await orig.call(this, sinceIso)) || []; } catch (e) { return []; }
        var me = meId();
        return rows.filter(function (r) {
          if (!r) return false;
          var s = String(r.sender_id || ""), t = String(r.recipient_id || "");
          if (s && t && s === t) return false;
          if (me && s === me && t === me) return false;
          return true;
        });
      };
      C.__smWrapped = 1;
    }
    if (tries > 80) clearInterval(wrapTimer);
  }, 250);

  /* --- 2) Adminle Chat girisi her cizimden sonra yerinde kalsin --- */
  function addAdminEntry() {
    try {
      var list = document.getElementById("chatList"); if (!list) return;
      if (document.getElementById("admChatEntry")) return;
      if (!window.P2PAdminChat || typeof window.P2PAdminChat.open !== "function") return;
      var li = document.createElement("li");
      li.id = "admChatEntry"; li.className = "chat-item";
      li.innerHTML = '<div class="ci-avatar" style="display:flex;align-items:center;justify-content:center;font-size:20px">\uD83D\uDEE1\uFE0F</div>' +
        '<div class="ci-main"><div class="ci-top"><span class="ci-name">Adminle Chat</span></div>' +
        '<div class="ci-sub">\u015Eikayet, istek ve y\u00F6netici cevaplar\u0131</div></div>';
      li.addEventListener("click", function () { try { window.P2PAdminChat.open(); } catch (e) {} });
      list.insertBefore(li, list.firstChild);
    } catch (e) {}
  }
  function watchList() {
    var list = document.getElementById("chatList");
    if (list && window.MutationObserver && !list.__admObs) {
      list.__admObs = 1;
      try { new MutationObserver(function () { setTimeout(addAdminEntry, 0); }).observe(list, { childList: true }); } catch (e) {}
    }
    addAdminEntry();
  }

  /* --- 3) medya / dosya indirme --- */
  function triggerDownload(url, name) {
    try {
      var a = document.createElement("a");
      a.href = url; a.download = name || ""; a.style.display = "none";
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} }, 3000);
    } catch (e) { try { window.open(url, "_blank"); } catch (e2) {} }
  }
  function isGroupFid(fid) {
    if (!fid) return false;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i); if (!k || k.indexOf("p2p_msgs") !== 0) continue;
        var o = JSON.parse(localStorage.getItem(k) || "null"); if (!o || typeof o !== "object") continue;
        for (var kk in o) {
          if (kk.indexOf("g:") === 0 && Array.isArray(o[kk]) && o[kk].some(function (x) { return x && x.fileId === fid; })) return true;
        }
      }
    } catch (e) {}
    return false;
  }
  async function doDownload(a) {
    var mp = a.getAttribute("data-mp") || "";
    var fid = a.getAttribute("data-fid") || "";
    var tmpKey = "";
    var name = a.getAttribute("download") || ("dosya" + (fid ? ("_" + fid) : ""));
    try {
      if (mp && window.P2PCloud && typeof P2PCloud.chatMediaUrl === "function") {
        var url = await P2PCloud.chatMediaUrl(mp);
        if (url) {
          var r = await fetch(url);
          if (!r.ok) throw new Error("HTTP " + r.status);
          var b = await r.blob();
          var bu = URL.createObjectURL(b);
          triggerDownload(bu, name);
          setTimeout(function () { URL.revokeObjectURL(bu); }, 20000);
          /* teslim tamam -> medya R2'de gecici; tekil sohbette hemen sil */
          if (mp && !isGroupFid(fid) && window.P2PCloud && typeof P2PCloud.deleteChatMedia === "function") {
            try { P2PCloud.deleteChatMedia(mp); } catch (e) {}
          }
          return;
        }
      }
      if (fid && typeof window.__p2pGetFileBlob === "function") {
        var blob = await window.__p2pGetFileBlob(fid);
        if (blob) {
          var u2 = URL.createObjectURL(blob);
          triggerDownload(u2, name);
          setTimeout(function () { URL.revokeObjectURL(u2); }, 20000);
          return;
        }
      }
      if (a.getAttribute("href")) { triggerDownload(a.getAttribute("href"), name); return; }
      toast("Dosya ba\u011Flant\u0131s\u0131 bulunamad\u0131", "err");
    } catch (e) {
      console.warn("indir", e);
      toast("\u0130ndirme ba\u015Far\u0131s\u0131z: " + ((e && e.message) || e), "err");
    }
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var a = t.closest(".dl-btn"); if (!a) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    doDownload(a);
  }, true);

  /* --- baslat --- */
  function boot() {
    if (cleanLocal()) { try { if (window.P2PRefresh) window.P2PRefresh(); } catch (e) {} }
    watchList();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  setInterval(watchList, 900);
  setInterval(function () { try { if (cleanLocal() && window.P2PRefresh) window.P2PRefresh(); } catch (e) {} }, 8000);
})();
