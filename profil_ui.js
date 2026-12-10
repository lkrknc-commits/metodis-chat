/* profil_ui.js — v1
   1) Profil & Ayarlar basligindaki "Cikis yap" YAZISI yerine klasik POWER ikonu.
      Ikon, pencere kapatma dugmesinin SOLUNA, arada 4 karakter bosluk olacak sekilde girer.
   2) Alt dugme satirlari tek sirada kalir; sagdan sola parmakla kaydirilir (yatay kayan menu).
*/
(function () {
  "use strict";
  var G = window;

  var CSS =
    "#pfPower{width:36px;height:36px;min-width:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;" +
    "background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.5);color:#ef4444;cursor:pointer;padding:0;margin-right:4ch;" +
    "transition:transform .12s,background .15s}" +
    "#pfPower:hover{background:rgba(239,68,68,.26)}" +
    "#pfPower:active{transform:scale(.92)}" +
    "#pfPower svg{width:19px;height:19px;display:block}" +
    "#profileModal .sheet-head{display:flex!important;align-items:center!important;gap:0!important}" +
    "#profileModal .sheet-head h2{flex:1 1 auto;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".pf-scroll{display:flex!important;flex-wrap:nowrap!important;gap:6px!important;overflow-x:auto!important;overflow-y:hidden!important;" +
    "max-width:100%;scrollbar-width:none;-ms-overflow-style:none;-webkit-overflow-scrolling:touch}" +
    ".pf-scroll::-webkit-scrollbar{display:none;height:0;width:0}" +
    ".pf-scroll>*{flex:0 0 auto!important}";

  function css() {
    if (document.getElementById("pfCss")) return;
    var s = document.createElement("style");
    s.id = "pfCss";
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* --- eski "Cikis yap" yazi dugmesini bul --- */
  function findLogout() {
    var i, e;
    var sels = ['#logoutBtn', '[data-act="logout"]', '[data-logout]', '[id*="logout" i]', '[id*="signout" i]', '[id*="cikis" i]'];
    for (i = 0; i < sels.length; i++) { try { e = document.querySelector(sels[i]); if (e) return e; } catch (x) {} }
    var all = document.querySelectorAll("button,a");
    for (i = 0; i < all.length; i++) {
      var t = (all[i].textContent || "").trim();
      if (t.length > 0 && t.length < 30 && /^(Çıkış|Cikis|Log\s?out|Sign\s?out|Выйти)/i.test(t)) return all[i];
    }
    return null;
  }

  function doLogout() {
    var b = findLogout();
    if (b) { try { b.click(); return; } catch (e) {} }
    try {
      var c = G.P2PCloud;
      if (c && typeof c.signOut === "function") { c.signOut(); setTimeout(function () { location.reload(); }, 700); return; }
      var sb = (c && (c.sb || c.client || c.supabase)) || G.sb || G.supabase;
      if (sb && sb.auth && sb.auth.signOut) {
        sb.auth.signOut().then(function () { location.reload(); }, function () { location.reload(); });
        return;
      }
    } catch (e) {}
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
    location.reload();
  }

  /* --- power ikonunu baslige yerlestir --- */
  function addPower() {
    var m = document.getElementById("profileModal");
    if (!m) return false;
    if (document.getElementById("pfPower")) return true;
    var head = m.querySelector(".sheet-head");
    if (!head) return false;
    var close = head.querySelector("[data-close]") || head.querySelector("button");
    if (!close) return false;

    var b = document.createElement("button");
    b.id = "pfPower";
    b.type = "button";
    b.title = "Çıkış yap";
    b.setAttribute("aria-label", "Çıkış yap");
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 3.2v8.6"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6.4 6.9a8 8 0 1 0 11.2 0"/></svg>';
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); doLogout(); });

    close.parentNode.insertBefore(b, close);

    /* eski yazi dugmesini gizle */
    var old = findLogout();
    if (old && old !== b) {
      var t = (old.textContent || "").trim();
      if (/^(Çıkış|Cikis|Log\s?out|Sign\s?out|Выйти)/i.test(t)) old.style.display = "none";
    }
    return true;
  }

  /* --- dugme satirlarini yatay kayan seride cevir --- */
  var SKIP_ID = { profTabs: 1 };
  var SKIP_CLS = ["status-picker", "seg", "tabs", "pf-scroll"];

  function scrollRows() {
    var n = 0, i, k;
    var m = document.getElementById("profileModal");
    if (m) {
      var els = m.querySelectorAll("div,nav,header,section");
      for (i = 0; i < els.length; i++) {
        var el = els[i];
        if (SKIP_ID[el.id]) continue;
        var skip = false;
        for (k = 0; k < SKIP_CLS.length; k++) { if (el.classList.contains(SKIP_CLS[k])) { skip = true; break; } }
        if (skip) continue;
        var direct = 0;
        for (k = 0; k < el.children.length; k++) { if (el.children[k].tagName === "BUTTON") direct++; }
        if (direct >= 3) { el.classList.add("pf-scroll"); n++; }
      }
    }
    var q = document.getElementById("profQuick");
    if (q && !q.classList.contains("pf-scroll")) { q.classList.add("pf-scroll"); n++; }
    var sa = document.querySelector(".side-head .side-actions");
    if (sa && !sa.classList.contains("pf-scroll")) { sa.classList.add("pf-scroll"); n++; }
    return n;
  }

  function boot() { try { css(); addPower(); scrollRows(); } catch (e) {} }

  var tries = 0;
  function retry() { boot(); if (++tries < 24) setTimeout(retry, 500); }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry);
  else retry();

  try {
    var mo = new MutationObserver(function () { boot(); });
    document.addEventListener("DOMContentLoaded", function () {
      mo.observe(document.body, { childList: true, subtree: true });
    });
  } catch (e) {}

  G.ProfilUI = { power: addPower, logout: doLogout, scroll: scrollRows, boot: boot };
})();
