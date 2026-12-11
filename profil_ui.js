/* profil_ui.js — v2
   1) Basliktaki "Cikis yap" YAZISI yerine klasik POWER ikonu (pencere kapatmanin solunda, 4ch bosluk).
   2) Alttaki ESKI "Cikis Yap" dugmesi kalici olarak gizlenir (CSS !important — JS tekrar uretse bile).
   3) Dugme/ikon satirlari tek sirada kalir; parmakla saga-sola kayar (ust uste binme biter).
   4) Profil penceresi ekrana sigar, icerigi kendi icinde kayar.
   5) Giris yapilmis cihazda acilista DIL EKRANI cikmaz.
*/
(function () {
  "use strict";
  var G = window;

  var CSS =
    /* --- duzen --- */
    ".modal>.sheet>.sheet-body{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important}" +
    "#profileModal .sheet-head{display:flex!important;align-items:center!important;gap:0!important}" +
    "#profileModal .sheet-head h2{flex:1 1 auto;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    /* --- eski cikis dugmesi: kalici gizle --- */
    "#logoutBtn{display:none!important;width:0!important;height:0!important;padding:0!important;margin:0!important;border:0!important;overflow:hidden!important}" +
    /* --- yatay kayan satirlar --- */
    ".pf-scroll{display:flex!important;flex-wrap:nowrap!important;gap:6px!important;" +
    "overflow-x:auto!important;overflow-y:hidden!important;max-width:100%!important;" +
    "touch-action:pan-x;-webkit-overflow-scrolling:touch;scrollbar-width:none;-ms-overflow-style:none}" +
    ".pf-scroll::-webkit-scrollbar{display:none!important;height:0!important;width:0!important}" +
    ".pf-scroll>*{flex:0 0 auto!important;white-space:nowrap!important}" +
    /* --- power ikonu --- */
    "#pfPower{width:36px;height:36px;min-width:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;" +
    "background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.5);color:#ef4444;cursor:pointer;padding:0;margin-right:4ch;" +
    "transition:transform .12s,background .15s}" +
    "#pfPower:hover{background:rgba(239,68,68,.26)}" +
    "#pfPower:active{transform:scale(.92)}" +
    "#pfPower svg{width:19px;height:19px;display:block}" +
    /* --- kimlik blogu: baslikta ad + @kullanici adi --- */
    "#profileModal .sheet-head h2{display:none!important}" +
    ".pf-id{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:1px;line-height:1.15;margin-right:8px}" +
    ".pf-id-name{font-size:15px;font-weight:600;color:#e8eef4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}" +
    ".pf-id-user{font-size:12px;font-weight:500;color:#9aa9c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}" +
    /* --- sol menude isim kaldirildi (grup kur ikonunu kapatiyordu) --- */
    ".side-head{display:flex!important;align-items:center!important;gap:8px!important;flex-wrap:nowrap!important}" +".side-head .pfp{flex:0 0 auto!important}" +".side-head .me-info{display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:flex-start!important;gap:1px!important;min-width:0!important;flex:1 1 auto!important;overflow:hidden!important;position:static!important;text-align:left!important}" +".side-head #meName{font-size:13.5px!important;font-weight:600!important;line-height:1.18!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important;display:block!important}" +".side-head .me-user{font-size:11px!important;font-weight:500!important;line-height:1.15!important;color:#9aa9c2!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important}" +".side-head #meSlogan{font-size:11px!important;line-height:1.15!important;opacity:.75!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important}" +".side-head .me-net{display:none!important}" +".side-head .side-actions{margin-left:auto!important;flex:0 0 auto!important;display:flex!important;gap:6px!important}" +".side-head .side-actions .icon-btn{flex:0 0 auto!important}" +
    /* --- profil penceresi: isim satirindaki ad/@kullanici adi kaldirildi, dugmeler sola kaydi --- */
    "#profTopBar .prof-topbar-me{display:none!important}" +
    "#profTopBar{justify-content:flex-start!important}" +
    "#profQuick{justify-content:flex-start!important;margin-left:0!important}" +
    /* --- dil ekrani --- */
    "html.p2p-has-lang #langScreen{display:none!important}";

  function css() {
    if (document.getElementById("pfCss")) return;
    var s = document.createElement("style");
    s.id = "pfCss"; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------- oturum / dil tespiti ---------- */
  function hasSession() {
    try {
      for (var k in localStorage) {
        if (/^sb-.*auth-token/.test(k) || k === "p2p_account" || k === "p2p_session") return true;
      }
    } catch (e) {}
    return false;
  }

  function ensureScreen() {
    if (!document.documentElement.classList.contains("p2p-has-lang")) return;
    var secs = document.querySelectorAll("section.screen");
    var on = [], i;
    for (i = 0; i < secs.length; i++) if (secs[i].classList.contains("active")) on.push(secs[i]);
    var onlyLang = (on.length === 1 && on[0].id === "langScreen");
    /* baska bir ekran zaten aciksa dokunma */
    if (on.length && !onlyLang) return;
    if (onlyLang || !on.length) {
      var app = document.getElementById("appScreen");
      if (app && hasSession()) {
        app.classList.add("active");
        if (onlyLang) on[0].classList.remove("active");
        return;
      }
      /* oturum yok / uygulama ekrani yok -> dili geri goster */
      document.documentElement.classList.remove("p2p-has-lang");
    }
  }

  /* ---------- eski cikis dugmesi ---------- */
  function findLogout() {
    var i, e;
    var sels = ['#logoutBtn', '[data-act="logout"]', '[data-logout]', '[id*="logout" i]', '[id*="signout" i]'];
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

  /* ---------- power ikonu ---------- */
  function addPower() {
    var m = document.getElementById("profileModal");
    if (!m) return false;
    var head = m.querySelector(".sheet-head");
    if (!head) return false;
    var close = head.querySelector("[data-close]") || head.querySelector("button");
    if (!close) return false;

    if (!document.getElementById("pfPower")) {
      var b = document.createElement("button");
      b.id = "pfPower"; b.type = "button";
      b.title = "Çıkış yap"; b.setAttribute("aria-label", "Çıkış yap");
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 3.2v8.6"/>' +
        '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6.4 6.9a8 8 0 1 0 11.2 0"/></svg>';
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); doLogout(); });
      close.parentNode.insertBefore(b, close);
    }

    /* eski dugmeyi her turda gizle (CSS yetmezse diye) */
    var old = document.getElementById("logoutBtn");
    if (old) { old.style.setProperty("display", "none", "important"); }
    var bar = document.getElementById("profTopBar");
    if (bar) {
      var btns = bar.querySelectorAll("button");
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].id === "logoutBtn") btns[i].style.setProperty("display", "none", "important");
      }
    }
    return true;
  }

  /* ---------- yatay kayan satirlar ---------- */
  var TARGETS = [
    "#profileModal .status-picker", "#profileModal .sound-row", "#profileModal .pin-set-row",
    "#profileModal .confirm-row", "#profileModal .prof-topbar", "#profileModal .row-between",
    "#profileModal .status-row", "#profileModal .btn-row", "#profileModal .pf-actions",
    ".side-head .side-actions", "#profQuick"
  ];
  var SKIP = ["seg", "pf-scroll"];

  function scrollRows() {
    var n = 0, i, j;
    for (i = 0; i < TARGETS.length; i++) {
      var list;
      try { list = document.querySelectorAll(TARGETS[i]); } catch (e) { continue; }
      for (j = 0; j < list.length; j++) {
        var el = list[j];
        if (SKIP.some(function (c) { return el.classList.contains(c); })) continue;
        if (el.children.length < 2) continue;
        if (!el.classList.contains("pf-scroll")) { el.classList.add("pf-scroll"); n++; }
      }
    }
    /* 2+ dugme iceren baska satir kaldiysa onu da al */
    var m = document.getElementById("profileModal");
    if (m) {
      var cand = m.querySelectorAll("div");
      for (j = 0; j < cand.length; j++) {
        var d = cand[j];
        if (d.classList.contains("pf-scroll")) continue;
        if (d.id === "profTabs" || d.classList.contains("seg") || d.classList.contains("tabs")) continue;
        var kb = 0;
        for (i = 0; i < d.children.length; i++) {
          var tg = d.children[i].tagName;
          if (tg === "BUTTON" || tg === "SELECT") kb++;
        }
        if (kb >= 2) { d.classList.add("pf-scroll"); n++; }
      }
    }
    return n;
  }

  /* ---------- kimlik: pencere basligi ---------- */
  var ID = { name: "", user: "", loaded: false, busy: false };

  function renderId() {
    try { sideId(); } catch (e) {}
    var m = document.getElementById("profileModal");
    if (!m) return false;
    var head = m.querySelector(".sheet-head");
    if (!head) return false;
    var box = document.getElementById("pfId");
    if (!box) {
      box = document.createElement("div");
      box.id = "pfId"; box.className = "pf-id";
      var h2 = head.querySelector("h2");
      if (h2 && h2.parentNode === head) head.insertBefore(box, h2);
      else head.insertBefore(box, head.firstChild);
    }
    var nm = box.querySelector(".pf-id-name");
    if (!nm) { nm = document.createElement("div"); nm.className = "pf-id-name"; box.appendChild(nm); }
    var us = box.querySelector(".pf-id-user");
    if (!us) { us = document.createElement("div"); us.className = "pf-id-user"; box.appendChild(us); }
    var n = ID.name || "\u2014";
    if (nm.textContent !== n) nm.textContent = n;
    var u = ID.user ? "@" + ID.user : "";
    if (us.textContent !== u) us.textContent = u;
    us.style.display = u ? "" : "none";
    sideId();
    return true;
  }

  /* sol menu: avatarin hemen saginda ad + @kullanici adi */
  function sideId() {
    var si = document.querySelector(".side-head .me-info");
    if (!si) return false;
    var un = si.querySelector(".me-user");
    if (!un) {
      un = document.createElement("div"); un.className = "me-user";
      var nmEl = si.querySelector("#meName");
      if (nmEl && nmEl.parentNode === si) nmEl.parentNode.insertBefore(un, nmEl.nextSibling);
      else si.appendChild(un);
    }
    var uu = ID.user ? "@" + ID.user : "";
    if (un.textContent !== uu) un.textContent = uu;
    un.style.display = uu ? "" : "none";
    var mn = si.querySelector("#meName");
    if (mn && ID.name && mn.textContent !== ID.name) mn.textContent = ID.name;
    return true;
  }

  function loadId() {
    var el = document.getElementById("meName");
    var t = el ? (el.textContent || "").trim() : "";
    if (t && t !== "\u2014") ID.name = t;
    renderId();
    if (ID.loaded || ID.busy) return;
    var C = G.P2PCloud;
    if (!C || typeof C.myProfile !== "function") return;
    ID.busy = true;
    try {
      C.myProfile().then(function (p) {
        ID.busy = false; ID.loaded = true;
        if (!p) return;
        if (p.full_name) ID.name = String(p.full_name).trim();
        if (p.username) ID.user = String(p.username).trim().replace(/^@+/, "");
        renderId();
      }, function () { ID.busy = false; });
    } catch (e) { ID.busy = false; }
  }


  /* ---------- avatar: yesil halka + tiklayinca kendi durumu / profil resmi ---------- */
  var AV = { list: [], busy: false };
  function avMyId() { try { return (JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}).id || ""; } catch (e) { return ""; } }
  function avAlive(x) {
    var now = Date.now();
    if (x.expiresAt && x.expiresAt <= now) return false;
    var t = x.ts || 0;
    if (t && now - t > 86400000) return false;
    return true;
  }
  function avCss() {
    if (document.getElementById("pfAvCss")) return;
    var s = document.createElement("style"); s.id = "pfAvCss";
    s.textContent =
      ".side-head .pfp.pf-has-st{border-color:transparent!important}" +
      "#pfRing{position:absolute;left:-3px;top:-3px;width:52px;height:52px;pointer-events:none;z-index:1}" +
      "#pfRing svg{width:52px;height:52px;display:block}" +
      ".side-head .pfp .pfp-dot{z-index:3}" +
      ".side-head .pfp.pf-has-st .pfp-dot{border:0!important;right:0;bottom:0}" +
      ".avatar-edit{display:block!important}" +
      ".avatar-edit>img,.avatar-edit>.avatar-fallback{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;margin:0!important;border-radius:50%!important;object-fit:cover!important;max-width:none!important}" +
      ".avatar-edit>img:not([src]),.avatar-edit>img[src=\"\"]{display:none!important}" +
      ".avatar-edit.pf-hasimg>.avatar-fallback{display:none!important}" +
      ".avatar-edit>.avatar-plus{z-index:2}" +
      ".side-head .me-info{cursor:pointer}" +
      "#pfPhotoView{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;gap:14px;padding:20px}" +
      "#pfPhotoView img{max-width:92vw;max-height:78vh;border-radius:14px;object-fit:contain}" +
      "#pfPhotoView .pv-ini{width:180px;height:180px;border-radius:50%;background:#2a3b5c;color:#fff;font-size:72px;" +
      "font-weight:700;display:flex;align-items:center;justify-content:center}" +
      "#pfPhotoView .pv-name{color:#fff;font-size:17px;font-weight:600}" +
      "#pfPhotoView .pv-x{position:absolute;top:14px;right:14px;background:rgba(255,255,255,.12);color:#fff;border:0;" +
      "width:40px;height:40px;border-radius:50%;font-size:18px;cursor:pointer}";
    document.head.appendChild(s);
  }
  function avRing() {
    var b = document.getElementById("profileBtn"); if (!b) return;
    var F = G.P2PFeat, n = AV.list.length, r = document.getElementById("pfRing");
    if (!n || !F || !F.ringSVG) { if (r) r.remove(); b.classList.remove("pf-has-st"); return; }
    if (!r) { r = document.createElement("span"); r.id = "pfRing"; b.appendChild(r); }
    if (r.dataset.k !== String(n)) { r.innerHTML = F.ringSVG(n, 0, 52); r.dataset.k = String(n); }
    b.classList.add("pf-has-st");
  }
  function avLoad() {
    var F = G.P2PFeat;
    if (!F || typeof F.listMyStatuses !== "function") return Promise.resolve(AV.list);
    if (AV.busy) return Promise.resolve(AV.list);
    AV.busy = true;
    return Promise.resolve().then(function () { return F.listMyStatuses(); }).then(function (arr) {
      var me = avMyId();
      AV.list = (arr || []).filter(function (x) { return (!x.owner || x.owner === me) && avAlive(x); })
        .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      avRing();
      return AV.list;
    }).catch(function () { return AV.list; }).then(function (l) { AV.busy = false; return l; });
  }
  function avPhoto() {
    var old = document.getElementById("pfPhotoView"); if (old) old.remove();
    var img = document.getElementById("meAvatar"), src = "";
    if (img && img.getAttribute("src") && img.naturalWidth !== 0) src = img.getAttribute("src");
    if (!src) { try { src = (JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}).avatar || ""; } catch (e) {} }
    var nm = (document.getElementById("meName") || {}).textContent || "";
    var v = document.createElement("div"); v.id = "pfPhotoView";
    v.innerHTML = '<button class="pv-x" type="button">✕</button>' +
      (src ? '<img alt="">' : '<div class="pv-ini"></div>') + '<div class="pv-name"></div>';
    if (src) v.querySelector("img").src = src;
    else v.querySelector(".pv-ini").textContent = (nm.trim().charAt(0) || "?").toUpperCase();
    v.querySelector(".pv-name").textContent = nm.trim();
    v.onclick = function () { v.remove(); };
    document.body.appendChild(v);
  }
  function avClick() {
    avLoad().then(function (list) {
      var F = G.P2PFeat;
      if (!(list && list.length && F && typeof F.openStatusViewer === "function" && typeof F.getStatusRec === "function")) { avPhoto(); return; }
      Promise.all(list.map(function (x) { return F.getStatusRec(x.id).catch(function () { return null; }); })).then(function (recs) {
        var full = (recs || []).filter(function (r) { return r && r.blob; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        if (!full.length) { avPhoto(); return; }
        try { F.openStatusViewer(avMyId(), full); } catch (e) { avPhoto(); }
      });
    });
  }
  function avOpenProfile() {
    var b = document.getElementById("profileBtn");
    if (b && typeof b.__pfOrig === "function") { try { b.__pfOrig.call(b); } catch (e) {} }
  }
  function avHook() {
    avCss();
    var b = document.getElementById("profileBtn");
    if (b && typeof b.onclick === "function" && !b.onclick.__pf) {
      b.__pfOrig = b.onclick;
      var h = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } avClick(); };
      h.__pf = 1; b.onclick = h; b.title = "Durumum";
    }
    var mi = document.querySelector(".side-head .me-info");
    if (mi && !mi.__pf) {
      mi.__pf = 1; mi.title = "Profil & Ayarlar";
      mi.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); avOpenProfile(); });
    }
  }
  function avEditFix() {
    var a = document.querySelectorAll(".avatar-edit");
    for (var i = 0; i < a.length; i++) {
      var im = a[i].querySelector(":scope>img"), ok = !!(im && im.getAttribute("src"));
      a[i].classList.toggle("pf-hasimg", ok);
    }
  }
  setInterval(function () { try { avEditFix(); } catch (e) {} }, 700);
  setInterval(function () { try { avHook(); avLoad(); } catch (e) {} }, 5000);

  function boot() {
    try { css(); ensureScreen(); addPower(); loadId(); scrollRows(); } catch (e) {}
    try { avHook(); } catch (e) {}
  }

  var tries = 0;
  function retry() { boot(); if (tries === 3) { try { avLoad(); } catch (e) {} } if (++tries < 20) setTimeout(retry, 600); }

  /* dil secimi yapilirsa bir daha sormayalim */
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t && t.closest && t.closest(".lang-btn,[data-lang]")) {
      try { localStorage.setItem("p2p_lang_saved", "1"); } catch (x) {}
    }
  }, true);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry);
  else retry();

  try {
    new MutationObserver(function () { boot(); });
    document.addEventListener("DOMContentLoaded", function () {
      try { new MutationObserver(function () { boot(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    });
  } catch (e) {}

  G.ProfilUI = { avatar: avClick, photo: avPhoto, openProfile: avOpenProfile, power: addPower, logout: doLogout, scroll: scrollRows, boot: boot, identity: loadId, side: sideId };
})();
