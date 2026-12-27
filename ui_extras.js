/* ui_extras.js — v7
   1) Alt sekme cubugu OLUSTURULMAZ (uygulamanin kendi #tabBar'i kullanilir).
   2) Eski surumlerin biraktigi kalinti cubuklar temizlenir.
   3) Sohbet satirlarina "sabitle / sabitlemeyi kaldir / sil" menusu.
   4) Ust bardaki aksiyon butonlari (+, grup, tema, kilit, Davet Et ...) profil
      penceresinin ISIM SATIRINA (#profTopBar) tasinir; "Cikis Yap" en sagda kalir.
      Butonlar DOM'da tasindigi icin mevcut tiklama isleyicileri korunur.
*/
(function () {
  "use strict";
  var G = window;
  var K_PIN = "p2p_chat_pins", K_HIDE = "p2p_chat_hidden";
  var LS = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  function injectCss() {
    if (document.getElementById("ueCss")) return;
    var s = document.createElement("style");
    s.id = "ueCss";
    s.textContent =
      ".prof-topbar{flex-wrap:nowrap!important;gap:6px!important}" +
      ".prof-topbar-me{flex:0 1 auto!important;min-width:0!important}" +
      ".prof-quick{display:flex;align-items:center;gap:3px;flex:1 1 auto;justify-content:flex-end;flex-wrap:nowrap;min-width:0;overflow:visible}" +
      ".prof-quick .icon-btn{width:26px!important;height:26px!important;min-width:26px;border-radius:7px;background:var(--surface-3,#1b2942);border:1px solid var(--stroke,rgba(255,255,255,.12));color:var(--fg,#e6edf7);font-size:13px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;line-height:1}" +
      ".prof-quick .icon-btn:hover{background:rgba(255,255,255,.08)}" +
      ".prof-quick .invite-top{height:26px!important;padding:0 8px!important;border-radius:7px!important;border:1px solid var(--stroke,rgba(255,255,255,.12))!important;background:linear-gradient(135deg,#6366f1,#8b5cf6)!important;color:#fff!important;font-size:11.5px!important;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:4px}" +
      ".prof-quick .rowmenu{position:static}";
    document.head.appendChild(s);
  }

  function killBars() {
    ["sideTabs", "callList"].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll(".side-tabs, .side-tabbar"), function (e) { e.remove(); });
  }

  function decorate() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var pins = LS.get(K_PIN, []) || [], hid = LS.get(K_HIDE, []) || [];
    Array.prototype.forEach.call(ul.querySelectorAll(".chat-item"), function (li) {
      var cid = li.dataset.cid || "";
      if (!cid) return;
      if (hid.indexOf(cid) >= 0) { if (li.parentNode) li.remove(); return; }
      var pin = pins.indexOf(cid) >= 0;
      li.classList.toggle("pinned", pin);
      var m = li.querySelector(".rowmenu");
      if (!m) {
        m = document.createElement("div");
        m.className = "rowmenu";
        m.innerHTML = '<button data-act="pin"></button><button data-del></button>';
        li.appendChild(m);
      }
      var pm = m.querySelector('[data-act="pin"]');
      if (pm) { pm.textContent = "\uD83D\uDCCC"; pm.title = pin ? "Sabitlemeyi kald\u0131r" : "Sabitle"; pm.onclick = function (e) { e.stopPropagation(); e.preventDefault(); togglePin(cid); }; }
      var db = m.querySelector("[data-del]");
      if (db) { db.textContent = "\uD83D\uDDD1"; db.title = "Sohbeti sil"; db.onclick = function (e) { e.stopPropagation(); e.preventDefault(); delChat(cid); }; }
    });
    var live = Array.prototype.slice.call(ul.querySelectorAll(".chat-item"));
    var want = live.slice().sort(function (a, b) {
      var pa = pins.indexOf(a.dataset.cid) >= 0, pb = pins.indexOf(b.dataset.cid) >= 0;
      if (pa !== pb) return pb - pa; return 0;
    });
    for (var i = 0; i < want.length; i++) {
      if (live[i] !== want[i]) { want.forEach(function (n) { ul.appendChild(n); }); break; }
    }
  }
  function togglePin(cid) {
    var pins = LS.get(K_PIN, []) || [], i = pins.indexOf(cid);
    if (i >= 0) pins.splice(i, 1); else pins.push(cid);
    LS.set(K_PIN, pins); decorate();
  }
  function delChat(cid) {
    if (!confirm("Bu sohbet listeden silinsin mi?")) return;
    var hid = LS.get(K_HIDE, []) || [];
    if (hid.indexOf(cid) < 0) hid.push(cid);
    LS.set(K_HIDE, hid); decorate();
  }

  /* ---- butonlari ISIM SATIRINA tasi ---- */
  function moveActions() {
    var bar = document.getElementById("profTopBar");
    if (!bar) return false;
    var q = document.getElementById("profQuick");
    if (!q) { q = document.createElement("div"); q.id = "profQuick"; q.className = "prof-quick"; }
    var lo = document.getElementById("logoutBtn");
    if (q.parentNode !== bar) {
      if (lo && lo.parentNode === bar) bar.insertBefore(q, lo);
      else bar.appendChild(q);
    }
    /* a) ust bar ikonlari — grup kur / yeni kisi ekle tasinmaz, kaldirilir */
    var box = document.querySelector(".side-head .side-actions");
    if (box) {
      Array.prototype.slice.call(box.querySelectorAll("button")).forEach(function (b) {
        var id = b.id || "";
        if (id === "gearBtn" || id === "cloudBackupBtn") return; /* ayar carki + bulut (yedek) baslikta kalir, profile tasinmaz */
        if (id === "newGroupBtn" || id === "addContactBtn") { b.style.display = "none"; b.setAttribute("aria-hidden", "true"); b.tabIndex = -1; return; }
        q.appendChild(b);
      });
      if (!Array.prototype.some.call(box.querySelectorAll("button"), function (x) { return x.style.display !== "none"; })) box.style.display = "none";
    }
    /* davet dugmeleri profil ust barina tasinmaz, kaldirilir */
    var side0 = document.querySelector(".sidebar");
    if (side0) {
      Array.prototype.forEach.call(side0.querySelectorAll("button"), function (b) {
        var t = (b.textContent || "").trim();
        if (/Davet/i.test(t) && !b.closest(".modal") && !b.closest(".sheet")) b.remove();
      });
    }
    /* b) davet / arkadaslar dugmeleri profile tasinmaz */
    return !!q.children.length;
  }

  function boot() {
    injectCss();
    killBars();
    decorate();
    moveActions();
    if (typeof G.renderChatList === "function" && !G.__ueWrapped) {
      G.__ueWrapped = 1;
      var orig = G.renderChatList;
      G.renderChatList = function () {
        var r = orig.apply(this, arguments);
        try { killBars(); decorate(); } catch (e) {}
        return r;
      };
    }
  }
  var n = 0;
  function retry() { boot(); if (++n < 20) setTimeout(retry, 500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry); else retry();

  G.UiExtras = { decorate: decorate, killBars: killBars, moveActions: moveActions, togglePin: togglePin, delChat: delChat };
})();
