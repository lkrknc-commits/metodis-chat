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
    try { sessionStorage.setItem("p2p_logged_out", "1"); } catch (e) {}
    try { if (G.P2PCloud && typeof G.P2PCloud.leavePresence === "function") G.P2PCloud.leavePresence(); } catch (e) {}
    try { if (G.__p2pPeer && G.__p2pPeer.destroy) G.__p2pPeer.destroy(); } catch (e) {}
    var once = false;
    function finish() {
      if (once) return; once = true;
      try { if (G.P2PAuth && typeof G.P2PAuth.signOut === "function") { G.P2PAuth.signOut(); return; } } catch (e) {}
      try {
        Object.keys(localStorage).forEach(function (k) {
          if (/^sb-/.test(k) || /auth-token/.test(k) || /supabase\.auth/.test(k)) localStorage.removeItem(k);
        });
        localStorage.removeItem("p2p_account");
        localStorage.removeItem("p2p_profile_v2");
        localStorage.removeItem("p2p_session");
      } catch (e) {}
      try { location.replace(location.origin + location.pathname); } catch (e) { location.reload(); }
    }
    try {
      if (G.P2PCloud && typeof G.P2PCloud.signOut === "function") {
        Promise.resolve(G.P2PCloud.signOut()).then(finish, finish);
        setTimeout(finish, 2500);
        return;
      }
    } catch (e) {}
    finish();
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
      "#profileBtn{position:relative!important;overflow:visible!important}" +
      "#pfRing{position:absolute;left:-3px;top:-3px;right:-3px;bottom:-3px;pointer-events:none;z-index:1;display:flex;align-items:center;justify-content:center}" +
      "#pfRing svg{width:100%!important;height:100%!important;display:block}" +
      ".side-head .pfp .pfp-dot{z-index:3}" +
      ".side-head .pfp.pf-has-st .pfp-dot{border:0!important;right:0;bottom:0}" +
      ".avatar-edit,#profAvatar,.pfp{position:relative!important}" +
      ".avatar-edit{overflow:hidden!important;border-radius:50%!important;display:block!important;aspect-ratio:1/1!important}" +
      ".avatar-edit>img,.avatar-edit>.avatar-fallback,#profAvatar>img{max-width:100%!important;max-height:100%!important;overflow:hidden!important}" +
      "#profAvatar{overflow:hidden!important;border-radius:50%!important}" +
      ".pfp-dot.p2p-dot-off{background:#9ca3af!important}" +
      ".pfp-dot.p2p-dot-bg{background:#f59e0b!important}" +
      ".pfp-dot.p2p-dot-av{background:#22c55e!important}" +
      ".pfp-dot.p2p-dot-busy{background:#eab308!important}" +
      ".pfp-dot.p2p-dot-occ{background:#f97316!important}" +
      ".pfp-dot.p2p-dot-dnd{background:#ef4444!important}" +
      ".st-opt .dot{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:6px}" +
      ".st-opt .dot.green{background:#22c55e}" +
      ".st-opt .dot.yellow{background:#eab308}" +
      ".st-opt .dot.orange{background:#f97316}" +
      ".st-opt .dot.red{background:#ef4444}" +
      ".pfp>img,#meAvatar{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:cover!important;border-radius:50%!important;display:block!important}" +".pfp{overflow:hidden!important;border-radius:50%!important}" +".pfp.pf-has-st{overflow:visible!important}" +".st-avatar-wrap{position:relative!important;overflow:hidden!important;border-radius:50%!important}" +".st-avatar-wrap>img{width:100%!important;height:100%!important;object-fit:cover!important;border-radius:50%!important;display:block!important}" +".chat-item .pfp>img{width:100%!important;height:100%!important;object-fit:cover!important;border-radius:50%!important}" +".avatar-edit{display:block!important}" +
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
    b.style.position = "relative"; b.style.overflow = "visible";
    b.style.setProperty("position", "relative", "important");
    if (!r) { r = document.createElement("span"); r.id = "pfRing"; b.appendChild(r); }
    r.style.cssText = "position:absolute;left:-3px;top:-3px;right:-3px;bottom:-3px;pointer-events:none;z-index:1;display:flex;align-items:center;justify-content:center";
    if (r.dataset.k !== String(n)) { r.innerHTML = F.ringSVG(n, 0, 100); var sv0 = r.querySelector("svg"); if (sv0) { sv0.setAttribute("width","100%"); sv0.setAttribute("height","100%"); sv0.style.width="100%"; sv0.style.height="100%"; } r.dataset.k = String(n); }
    b.classList.add("pf-has-st");
    var dots = b.querySelectorAll(".pfp-dot,.dot,.online-dot");
    for (var di = 0; di < dots.length; di++) { dots[di].style.display = (di === 0 ? "" : "none"); }
  }
  function avLoad() {
    var F = G.P2PFeat;
    if (!F || typeof F.listMyStatuses !== "function") return Promise.resolve(AV.list);
    if (AV.busy) return Promise.resolve(AV.list);
    AV.busy = true;
    return Promise.resolve().then(function () { return F.listMyStatuses(); }).then(function (arr) {
      var me = avMyId();
      var contacts = {};
      try { contacts = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {}; } catch (e) {}
      function srt(a, b) { return (a.ts || 0) - (b.ts || 0); }
      AV.list = (arr || []).filter(function (x) { return (!x.owner || x.owner === me) && avAlive(x) && (x.blob || x.media_path || x.url); }).sort(srt);
      if (!AV.list.length) {
        /* sahip alani farkli yazilmis olabilir: baskasinin durumlari rehberde vardir, benimki yoktur */
        AV.list = (arr || []).filter(function (x) { return avAlive(x) && !contacts[x.owner]; }).sort(srt);
      }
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
  function avHasAvatar() {
    var img = document.getElementById("meAvatar");
    var s = img && img.getAttribute("src");
    if (s && String(s).trim() && s !== "null" && s !== "undefined") return true;
    try { return !!((JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}).avatar); } catch (e) { return false; }
  }
  function avClick(strict) {
    avLoad().then(function (list) {
      var F = G.P2PFeat;
      if (!(list && list.length && F && typeof F.openStatusViewer === "function" && typeof F.getStatusRec === "function")) { if (!strict || avHasAvatar()) avPhoto(); return; }
      Promise.all(list.map(function (x) { return F.getStatusRec(x.id).catch(function () { return null; }); })).then(function (recs) {
        var full = (recs || []).filter(function (r) { return r && (r.blob || r.media_path || r.url); }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        if (!full.length) { if (!strict || avHasAvatar()) avPhoto(); return; }
        try { F.openStatusViewer(avMyId(), full); } catch (e) { if (!strict || avHasAvatar()) avPhoto(); }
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
      mi.__pf = 1; mi.title = "Durumum";
      mi.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); avClick(true); });
    }
    var gb = document.getElementById("gearBtn");
    if (gb && !gb.__pf) {
      gb.__pf = 1; gb.title = "Profil & Ayarlar";
      gb.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); avOpenProfile(); });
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

/* ================= v10 emniyet katmani =================
   - kendi durumun bulutta ise de avatar halkasi cikar
   - Durum sekmesindeki "Durumum +" alani her durumda bulunur
   - durum izleyici hata verirse sessiz kalmaz
   Hicbir mevcut fonksiyon degistirilmez; yalnizca sarmalar/ekler. */
(function () {
  "use strict";
  var G = window, done = {}, lastItems = [], busy = false;

  function meProf() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function toast(t, k) { try { if (typeof G.toast === "function") G.toast(t, k || "err"); } catch (e) {} }

  function wrapFeature() {
    var F = G.P2PFeat; if (!F || done.list) return false;
    done.list = 1;

    /* kendi durumlari: once yerel, bos ise bulut (arkadas durumlari icinde kendi id'm) */
    if (typeof F.listMyStatuses === "function") {
      var orig = F.listMyStatuses;
      F.listMyStatuses = function () {
        return Promise.resolve().then(function () { return orig.apply(F, arguments); }).then(function (arr) {
          arr = arr || [];
          var me = meProf().id || "";
          if (arr.length || !me || !G.P2PCloud || !G.P2PCloud.configured()) return arr;
          return Promise.resolve().then(function () { return G.P2PCloud.friendStatuses(); }).then(function (rows) {
            var out = [], seen = {};
            (rows || []).forEach(function (r) {
              if (r.owner_id !== me || seen[r.id]) return; seen[r.id] = 1;
              out.push({ id: r.id, kind: r.media_type, name: "", ts: new Date(r.created_at).getTime(),
                         expiresAt: new Date(r.expires_at).getTime(), cloud: true });
            });
            return out.length ? out : arr;
          }).catch(function () { return arr; });
        }).catch(function () { return []; });
      };
    }

    /* izleyici hata verirse gorunur olsun */
    if (typeof F.openStatusViewer === "function") {
      var ov = F.openStatusViewer;
      F.openStatusViewer = function () {
        try { return ov.apply(F, arguments); }
        catch (e) { toast("Durum acilamadi: " + (e && e.message ? e.message : e)); }
      };
    }
    return true;
  }

  function fullRecs(ids) {
    var F = G.P2PFeat;
    if (!F || typeof F.getStatusRec !== "function") return Promise.resolve([]);
    return Promise.all(ids.map(function (id) { return Promise.resolve().then(function () { return F.getStatusRec(id); }).catch(function () { return null; }); }))
      .then(function (a) { return a.filter(Boolean); });
  }

  function isStatusPanel(p) {
    if (!p) return false;
    if (p.querySelector(".st-row[data-owner]")) return true;
    var t = p.querySelector(".st-section-title");
    return !!(t && /Son Güncellemeler|Durumum/i.test(t.textContent || ""));
  }

  function ownRow() {
    var prof = meProf(), F = G.P2PFeat;
    var h = '<div class="st-row mine" id="stMine" data-p2p-own="1">' +
      '<div class="st-avatar-wrap" style="position:relative;width:46px;height:46px;flex:none">' +
      '<div class="st-avatar st-add" data-p2p-add="1" style="position:absolute;inset:0;border-radius:50%;background:#25d366;color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;line-height:1;font-weight:600;overflow:hidden;cursor:pointer">+</div>' +
      '</div>' +
      '<div class="st-info" style="flex:1;min-width:0"><div class="st-name">Yeni durum</div>' +
      '<div class="st-sub">Metin, fotoğraf veya video ekleyin</div></div></div>';
    return h;
  }

  function wireMine(row) {
    if (!row || row.__wired) return; row.__wired = 1;
    row.addEventListener("click", function (ev) {
      var F = G.P2PFeat; if (!F) return;
      if (ev.target.closest("[data-p2p-add],[data-p2p-manage]")) return;
      ev.stopPropagation();
      var ids = lastItems.map(function (x) { return x.id; });
      if (!ids.length) { if (F.openAddStatusMenu) F.openAddStatusMenu(); return; }
      fullRecs(ids).then(function (recs) {
        if (!recs.length) { if (F.openAddStatusMenu) F.openAddStatusMenu(); return; }
        var me = meProf().id || "";
        F.openStatusViewer(me, recs.sort(function (a, b) { return a.ts - b.ts; }));
        setTimeout(function () { try { if (G.StatusRow) G.StatusRow.refresh(); } catch (e) {} }, 900);
      });
    }, true);
    var add = row.querySelector("[data-p2p-add]");
    if (add) add.addEventListener("click", function (ev) { ev.stopPropagation(); ev.preventDefault(); if (G.P2PFeat.openAddStatusMenu) G.P2PFeat.openAddStatusMenu(); }, true);
  }

  function ensure(panel) {
    var F = G.P2PFeat;
    if (!F || typeof F.listMyStatuses !== "function") return;
    if (busy) return; busy = true;
    Promise.resolve().then(function () { return F.listMyStatuses(); }).then(function (arr) {
      busy = false; lastItems = arr || [];
      var p = panel || document.getElementById("tabPanel");
      if (!p || !isStatusPanel(p)) return;
      if (p.querySelector("#stMine")) { wireMine(p.querySelector("#stMine")); return; }
      var anchor = null;
      var titles = p.querySelectorAll(".st-section-title");
      for (var i = 0; i < titles.length; i++) if (/Son Güncellemeler/i.test(titles[i].textContent || "")) { anchor = titles[i]; break; }
      p.insertBefore(ownRow(), anchor || p.firstChild);
      wireMine(p.querySelector("#stMine"));
    }).catch(function () { busy = false; });
  }

  function boot() {
    if (!wrapFeature()) { setTimeout(boot, 500); return; }
    var obs = new MutationObserver(function (m) {
      for (var i = 0; i < m.length; i++) {
        if (m[i].target && m[i].target.id === "tabPanel") { ensure(m[i].target); return; }
      }
      ensure(document.getElementById("tabPanel"));
    });
    var p = document.getElementById("tabPanel");
    if (p) obs.observe(p, { childList: true });
    setTimeout(function () { try { obs.observe(document.body, { childList: true, subtree: false }); } catch (e) {} }, 1000);
    setInterval(function () { try { ensure(null); } catch (e) {} }, 2500);
    ensure(null);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();

/* ---- varlik noktasi: musaitlik secimi + uygulama durumu ile senkron ---- */
(function () {
  var MAP = { available: "av", busy: "busy", occupied: "occ", dnd: "dnd" };
  function sinif(status, hidden) {
    if (hidden) return "p2p-dot-bg";
    if (status === "dnd") return "p2p-dot-dnd";
    return "p2p-dot-" + (MAP[status] || "av");
  }
  function boya(el, status, hidden) {
    if (!el) return;
    var cls = ["p2p-dot-off", "p2p-dot-bg", "p2p-dot-av", "p2p-dot-busy", "p2p-dot-occ", "p2p-dot-dnd"];
    for (var i = 0; i < cls.length; i++) el.classList.remove(cls[i]);
    el.classList.add(sinif(status, hidden));
  }
  function kendiDurumu() {
    try {
      if (window.__p2pAutoAvail) return window.__p2pAutoAvail();
      return "available";
    } catch (e) { return "available"; }
  }
  function tazele() {
    var hidden = !!document.hidden;
    var st = kendiDurumu();
    var _el = document.getElementById("meStatusDot");
    if (navigator.onLine === false) {
      if (_el) { ["p2p-dot-av","p2p-dot-busy","p2p-dot-occ","p2p-dot-dnd","p2p-dot-bg","p2p-dot-off"].forEach(function(c){ _el.classList.remove(c); }); _el.classList.add("p2p-dot-off"); }
    } else {
      boya(_el, st, hidden && st !== "dnd");
    }
    window.__p2pDotRenk = function (status) { return sinif(status, false); };
    window.__p2pDotRenkUzak = function (online, status) {
      if (!online) return "p2p-dot-off";
      return sinif(status || "available", false);
    };
  }
  document.addEventListener("visibilitychange", tazele);
  setInterval(tazele, 2000);
  if (document.readyState !== "loading") tazele();
  else document.addEventListener("DOMContentLoaded", tazele);
  window.P2PDot = { tazele: tazele, sinif: sinif, boya: boya, kendiDurumu: kendiDurumu };
})();

/* ==========================================================
   EK: Musaitlik/presence SUNUCUYA yazma + nokta renkleri + DND arama kilidi
   - Ekleyici (additive). Mevcut hicbir fonksiyon silinmedi.
   - Sunucu: p2p_set_avail / p2p_avail_of (SQL ile kurulur)
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pAvailLoaded) return;
  window.__p2pAvailLoaded = true;

  var C = { available: "#22c55e", busy: "#eab308", occupied: "#f97316",
            dnd: "#ef4444", bg: "#f59e0b", off: "#9ca3af" };
  var NAMES = { available: "Müsait", busy: "Yoğun", occupied: "Meşgul", dnd: "Rahatsız Etmeyin" };
  var OFF_MS = 90000;

  function rpc(fn, args) {
    try { if (window.P2PCloud && typeof P2PCloud.rpc === "function") return P2PCloud.rpc(fn, args); } catch (e) {}
    try {
      if (window.P2PCloud && typeof P2PCloud.client === "function") {
        var c = P2PCloud.client();
        if (c && typeof c.rpc === "function") return c.rpc(fn, args);
      }
    } catch (e) {}
    return Promise.resolve(null);
  }
  function prof() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function myStatus() { try { if (window.__p2pAutoAvail) return window.__p2pAutoAvail(); } catch (e) {} return "available"; }
  function myId() { return prof().id || ""; }
  function isBg() { return document.visibilityState === "hidden"; }

  function selfColor() {
    var s = myStatus();
    if (s === "dnd") return C.dnd;
    if (navigator.onLine === false) return C.off;
    if (isBg()) return C.bg;
    return C[s] || C.available;
  }
  function selfLabel() { try { if (window.__p2pAutoState) return window.__p2pAutoState().label; } catch (e) {} return isBg() ? "Beklemede" : "Müsait"; }

  function paintSelf() {
    var col = selfColor();
    ["meStatusDot"].forEach(function (id) {
      var d = document.getElementById(id); if (!d) return;
      try { d.style.background = col; d.style.boxShadow = "0 0 0 2px rgba(0,0,0,.18)"; } catch (e) {}
    });
    try {
      document.querySelectorAll("#profileBtn .p2p-self-dot, #profAvatar .p2p-self-dot").forEach(function (d) {
        d.style.background = col;
      });
    } catch (e) {}
    var chip = document.getElementById("statusChipText");
    if (chip && chip.textContent && chip.textContent.trim() && document.getElementById("meSlogan")) {
      try { document.getElementById("meSlogan").title = selfLabel(); } catch (e) {}
    }
  }

  var sentKey = "";
  function pushAvail(force) {
    var s = myStatus(), bg = isBg(), key = s + "|" + bg;
    try { if (window.__p2pAutoState && window.__p2pAutoState().label === "Meşgul") { s = "dnd"; bg = false; key = s + "|" + bg; } } catch (e) {}
    if (!force && key === sentKey) return;
    sentKey = key;
    rpc("p2p_set_avail", { p_avail: s, p_bg: bg });
  }

  /* ---- arkadas noktalari: sohbet listesi ---- */
  var peerCache = {};
  function peerColor(id) {
    var p = peerCache[id];
    if (!p) return null;
    var seen = p.last_seen ? new Date(p.last_seen).getTime() : 0;
    var age = seen ? (Date.now() - seen) : 1e12;
    if (p.is_online === false) return C.off;
    if (age < 120000) {
      if (p.bg) return C.bg;
      if (p.avail === "dnd" || p.avail === "occupied" || p.avail === "busy") return C.dnd;
      return C.available;
    }
    if (p.bg && age < 600000) return C.bg;
    return C.off;
  }
  function paintPeers() {
    try {
      document.querySelectorAll(".chat-item[data-cid]").forEach(function (li) {
        var cid = li.dataset.cid; if (!cid || cid.indexOf("g:") === 0) return;
        var col = peerColor(cid); if (!col) return;
        var dot = li.querySelector(".chat-dot"); if (!dot) return;
        dot.style.background = col;
      });
    } catch (e) {}
  }
  function refreshPeers() {
    var ids = [];
    try {
      document.querySelectorAll(".chat-item[data-cid]").forEach(function (li) {
        var cid = li.dataset.cid;
        if (cid && cid.indexOf("g:") !== 0 && ids.indexOf(cid) < 0) ids.push(cid);
      });
    } catch (e) {}
    var me = myId(); if (me && ids.indexOf(me) < 0) ids.push(me);
    if (!ids.length) return;
    rpc("p2p_avail_of", { p_users: ids }).then(function (rows) {
      if (!rows) return;
      var arr = Array.isArray(rows) ? rows : (rows.data || []);
      arr.forEach(function (r) {
        if (!r || !r.id) return;
        peerCache[r.id] = { is_online: r.is_online, last_seen: r.last_seen, avail: r.avail, bg: !!r.bg };
      });
      if (me) { var m = peerCache[me]; if (m && m.avail) {} }
      paintPeers();
    }).catch(function () {});
  }

  /* ---- DND: arama kilidi (arayan taraf) ---- */
  function guardCall() {
    var api = window.P2PCallV2;
    if (!api || api.__dndWrapped) return;
    var orig = api.ara;
    if (typeof orig !== "function") return;
    api.ara = function () {
      var args = Array.prototype.slice.call(arguments);
      var uid = "";
      for (var i = 0; i < args.length; i++) { if (typeof args[i] === "string") { uid = args[i]; break; } }
      var col = uid ? peerColor(uid) : null;
      var p = uid ? peerCache[uid] : null;
      if (p && p.avail === "dnd") {
        try { alert("Bu kişi şu anda görüşmede. Yalnızca mesaj gönderebilirsiniz, arama yapılamaz."); } catch (e) {}
        return;
      }
      return orig.apply(api, args);
    };
    api.__dndWrapped = true;
  }

  function tick() { paintSelf(); refreshPeers(); pushAvail(false); }
  function boot() {
    guardCall();
    paintSelf();
    try { if (window.P2PCloud && P2PCloud.presenceMap) {} } catch (e) {}
    /* musaitlik listesi: app.js isleyicisini BOZMAZ, ek dinleyici */
    try {
      document.querySelectorAll("#profStatusPicker .st-opt").forEach(function (b) {
        if (b.__availHooked) return;
        b.__availHooked = true;
        b.addEventListener("click", function () {
          setTimeout(function () { paintSelf(); pushAvail(true); }, 30);
        });
      });
    } catch (e) {}
    document.addEventListener("visibilitychange", function () {
      paintSelf(); pushAvail(true); refreshPeers();
    });
    window.addEventListener("focus", function () { paintSelf(); pushAvail(true); });
    window.addEventListener("blur", function () { paintSelf(); pushAvail(true); });
    window.addEventListener("beforeunload", function () { rpc("p2p_set_avail", { p_avail: myStatus(), p_bg: true }); });
    setInterval(tick, 4000);
    setTimeout(tick, 600);
  }

  window.P2PAvail = {
    self: function () { return { status: myStatus(), bg: isBg(), color: selfColor(), label: selfLabel() }; },
    peers: function () { return peerCache; },
    push: function () { pushAvail(true); },
    refresh: refreshPeers,
    color: function (s) { return C[s] || C.available; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* ================= guncelleme bildirimi (v21) =================
   Supabase app_versions tablosunu yoklar; carkta kirmizi sayac,
   profil penceresinde cikis ikonunun yaninda guncelleme dugmesi.
   Surum: APK WebView UA icinde "MetodisAPK/apk-N" (build sirasinda eklenir). */
(function () {
  "use strict";
  var G = window;
  var STORE_SEEN = "p2p_upd_seen";
  var STORE_SNOOZE_DAY = "p2p_upd_snooze_day";
  var STORE_SNOOZE_VER = "p2p_upd_snooze_ver";
  var LANGK = ["p2p_lang","p2pLang","lang","i18n_lang","metodis_lang","dil","p2p_lang_saved"];
  var DISABLE_UPDATE_UI = false;
  var S = { rows: [], latest: null, cur: "", rel: "", update: false, count: 0, ok: false, busy: false, unknown: false };

  function ls(k, v) { try { if (arguments.length > 1) localStorage.setItem(k, v); else return localStorage.getItem(k); } catch (e) { return null; } }
  function ss(k, v) { try { if (arguments.length > 1) sessionStorage.setItem(k, v); else return sessionStorage.getItem(k); } catch (e) { return null; } }
  function isTr() {
    try {
      for (var i = 0; i < LANGK.length; i++) { var v = ls(LANGK[i]); if (v) { return /^tr/i.test(String(v)); } }
      var h = String(document.documentElement.getAttribute("lang") || "").toLowerCase();
      if (h) return h.indexOf("tr") === 0;
      return String(navigator.language || "").toLowerCase().indexOf("tr") === 0;
    } catch (e) { return true; }
  }
  function T(tr, en) { return isTr() ? tr : en; }
  function norm(v) { return String(v == null ? "" : v).trim().toLowerCase().replace(/^v/, ""); }
  function vparts(v) {
    var s = norm(v); if (!s) return null;
    var m = s.match(/^(?:apk[\s._-]*)?(\d+(?:\.\d+)*)$/);
    if (!m) { m = s.match(/(\d+(?:\.\d+)*)/); if (!m) return null; }
    var p = m[1].split("."), o = [];
    for (var i = 0; i < p.length; i++) o.push(parseInt(p[i], 10) || 0);
    return o;
  }
  function vfam(v) {
    var s = norm(v); if (!s) return "";
    if (/^apk[\s._-]*\d+(?:\.\d+)*$/.test(s)) return "apk";
    if (/^\d+(?:\.\d+)*$/.test(s)) return "sem";
    return "other";
  }
  function vcmp(a, b) {
    var fa = vfam(a), fb = vfam(b);
    if (fa && fb && fa !== fb) return null; /* farkli aile: apk-27 ile 1.2.3 sayisal kiyaslanmaz */
    var A = vparts(a), B = vparts(b);
    if (!A || !B) return null;
    var n = Math.max(A.length, B.length);
    for (var i = 0; i < n; i++) { var x = A[i] || 0, y = B[i] || 0; if (x < y) return -1; if (x > y) return 1; }
    return 0;
  }
  function apkNum(v) {
    var m = norm(v).match(/apk[\s._-]*(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }
  function urlApkNum(u) {
    var m = String(u || "").match(/apk[\s._-]*(\d+)/i);
    return m ? parseInt(m[1], 10) : null;
  }
  var STORE_REL = "p2p_upd_rel";
  var STORE_RELB = "p2p_upd_relbase";
  function relbGet() { try { return parseInt(ls(STORE_RELB) || "", 10) || 0; } catch (e) { return 0; } }
  function relbSet(n) { try { ls(STORE_RELB, String(n)); } catch (e) {} }
  function relCache() { try { var o = JSON.parse(ls(STORE_REL) || "null"); return (o && typeof o === "object") ? o : null; } catch (e) { return null; } }
  function relSave(tag) { try { ls(STORE_REL, JSON.stringify({ tag: String(tag || ""), ts: Date.now() })); } catch (e) {} }
  function relPick(tag) {
    var t = String(tag || "").replace(/^v/i, "");
    var m = t.match(/apk[\s._-]*(\d+)/i);
    if (m) return "apk-" + m[1];
    var sv = t.match(/(\d+\.\d+\.\d+(?:\.\d+)?)/);
    if (sv) return sv[1];
    return "";
  }
  function fetchRelease() {
    var c = relCache();
    if (c && c.tag && (Date.now() - (c.ts || 0) < 600000)) return Promise.resolve(String(c.tag));
    var stale = (c && c.tag) ? String(c.tag) : "";
    function jsd() {
      /* jsDelivr data API: GitHub API kotasi (IP basina 60/saat) dolsa da calisir; CORS acik */
      return fetch("https://data.jsdelivr.com/v1/package/gh/lkrknc-commits/metodis-chat", { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
        .then(function (j) {
          var vs = (j && j.versions) || [], best = "";
          for (var i = 0; i < vs.length; i++) {
            var v = String(vs[i] || "").replace(/^v/i, "");
            if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(v)) continue;
            if (!best || vcmp(v, best) > 0) best = v;
          }
          if (best) { relSave(best); return best; }
          return stale;
        });
    }
    return fetch("https://api.github.com/repos/lkrknc-commits/metodis-chat/releases/latest", { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) {
        var tag = relPick((j && (j.tag_name || j.name)) || "");
        if (tag) { relSave(tag); return tag; }
        return jsd();
      })
      .catch(function () { return jsd().catch(function () { return stale; }); });
  }
  function native() { try { return !!(G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform()); } catch (e) { return false; } }

  function uaVer() {
    try { var m = String(navigator.userAgent || "").match(/MetodisAPK\/([A-Za-z0-9._-]+)/); return m ? m[1] : ""; } catch (e) { return ""; }
  }
  function curVersion() {
    return new Promise(function (resolve) {
      var done = false;
      function fin(v) { if (done) return; done = true; resolve(String(v || "").trim()); }
      try {
        var P = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.App;
        if (P && typeof P.getInfo === "function") {
          P.getInfo().then(function (info) { fin((info && info.version) || uaVer()); }, function () { fin(uaVer()); });
          setTimeout(function () { fin(uaVer()); }, 1200);
          return;
        }
      } catch (e) {}
      fin(uaVer());
    });
  }

  function token() {
    try {
      for (var k in localStorage) {
        if (/^sb-.*-auth-token$/.test(k)) {
          var raw = localStorage.getItem(k), o = null;
          try { o = JSON.parse(raw); } catch (e) {}
          if (o && typeof o === "object") {
            if (o.access_token) return o.access_token;
            if (o.currentSession && o.currentSession.access_token) return o.currentSession.access_token;
          }
        }
      }
    } catch (e) {}
    return "";
  }
  function sbClient() {
    try {
      var C = G.P2PCloud;
      if (C) {
        if (typeof C.client === "function") { var x = C.client(); if (x && x.from) return x; }
        if (C.client && C.client.from) return C.client;
        if (C.sb && C.sb.from) return C.sb;
        if (C.supabase && C.supabase.from) return C.supabase;
      }
    } catch (e) {}
    return null;
  }
  function viaClient(cols) {
    var cl = sbClient();
    if (!cl || !cl.from) return Promise.resolve([]);
    return cl.from("app_versions").select(cols).order("created_at", { ascending: false }).limit(30).then(function (r) {
      if (r && r.error) throw r.error;
      return (r && r.data) || [];
    });
  }
  function fetchRows() {
    var C = G.P2P_CONFIG || {};
    var cols = "id,version,url,notes,force_update,is_current,created_at";
    var t = token();
    if (C.url && C.anonKey && t) {
      var u = C.url + "/rest/v1/app_versions?select=" + cols + "&order=created_at.desc&limit=30";
      return fetch(u, { headers: { apikey: C.anonKey, Authorization: "Bearer " + t, Accept: "application/json" }, cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
        .then(function (j) { return Array.isArray(j) ? j : []; })
        .catch(function () { return viaClient(cols); });
    }
    return viaClient(cols);
  }

  function compute() {
    var rows = S.rows || [], i;
    S.latest = null; S.update = false; S.count = 0; S.unknown = false;
    /* GitHub son surumu (1.0.x): tablo bos ya da tablodaki kayit eski aile (apk-N) ise
       tek kaynak GitHub releases/latest olur; admin panelinden surum eklemek gerekmez. */
    var curS = norm(S.cur), relS = norm(S.rel || "");
    if (native() && vfam(curS) === "sem" && vfam(relS) === "sem") {
      var lt0 = null, useRel = !rows.length;
      for (i = 0; i < rows.length; i++) if (rows[i] && rows[i].is_current) { lt0 = rows[i]; break; }
      if (!lt0) lt0 = rows[0] || null;
      if (lt0 && vfam(lt0.version) !== "sem") useRel = true;
      if (useRel) {
        var cmp0 = vcmp(curS, relS);
        S.ok = true;
        S.latest = { id: "gh", version: relS, url: "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/metodis.apk", notes: "", force_update: false, is_current: true };
        if (cmp0 !== null && cmp0 < 0) { S.update = true; S.count = 1; } else { S.update = false; S.count = 0; }
        return;
      }
    }
    if (!rows.length) {
      if (native() && curS) { S.ok = true; S.unknown = true; S.latest = { id: "cur", version: curS, url: "", notes: "", force_update: false, is_current: true }; S.update = false; S.count = 0; return; }
      S.ok = false; return;
    }
    var latest = null;
    for (i = 0; i < rows.length; i++) if (rows[i] && rows[i].is_current) { latest = rows[i]; break; }
    if (!latest) latest = rows[0];
    S.latest = latest; S.ok = true;
    if (!native()) { S.update = false; S.count = 0; return; }
    var cur = norm(S.cur), ln = norm(latest.version);
    if (!ln) { S.update = false; S.count = 0; return; }
    /* 1) kurulu APK numarasi (apk-N) hedef APK numarasiyla kiyaslanir.
          Hedef: yayin baglantisindaki apk-N; yoksa GitHub son release etiketi (apk-N). */
    var curN = apkNum(cur), urlN = urlApkNum(latest.url), relN = apkNum(S.rel || "");
    if (curN !== null) {
      var tgt = (urlN !== null) ? urlN : relN;
      if (tgt !== null) {
        if (curN >= tgt) { instClear(); baseClear(); S.update = false; S.count = 0; return; }
        var b1 = baseGet();
        if (!b1 || norm(b1.ver) !== ln || !b1.apk || norm(b1.apk) !== cur) baseSet(cur, ln);
        S.update = true; S.count = 1;
        return;
      }
    }
    /* kurulu surum okunamadi (eski APK): taban cizgisi = ilk gorulen son release etiketi;
       yeni APK etiketi cikinca bildirim gosterilir, sonsuza kadar tekrarlamaz */
    if (!cur) {
      if (relN !== null) {
        var rb = relbGet();
        if (!rb) { relbSet(relN); S.update = false; S.count = 0; return; }
        if (relN > rb) { S.update = true; S.count = 1; return; }
        S.update = false; S.count = 0; return;
      }
      S.update = false; S.count = 0; return;
    }
    var rec = instGet();
    if (rec && rec.ver && norm(rec.ver) === ln && rec.apk && norm(rec.apk) !== cur) {
      /* bu yayin kuruldu, APK surumu degisti -> guncel say */
      instClear(); S.update = false; S.count = 0; return;
    }
    /* 2) bildirim goruldugunde kurulu APK ile yayin surumu kaydedildi;
          APK surumu degisti ve yayin ayni kaldiysa guncellendi say */
    var base = baseGet();
    if (base && base.ver && norm(base.ver) === ln && base.apk && norm(base.apk) !== cur) {
      baseClear(); instClear(); S.update = false; S.count = 0; return;
    }
    if (base && base.ver && norm(base.ver) !== ln) baseClear();
    var vc = vcmp(cur, ln);
    if (vc !== null) {
      if (vc >= 0) { S.update = false; S.count = 0; return; }
      var seenV = {}, cnt = 0;
      for (i = 0; i < rows.length; i++) {
        var rk = norm(rows[i] && rows[i].version); if (!rk || seenV[rk]) continue;
        var c1 = vcmp(rk, cur), c2 = vcmp(rk, ln);
        if (c1 !== null && c2 !== null && c1 > 0 && c2 <= 0) { seenV[rk] = 1; cnt++; }
      }
      S.update = true; S.count = cnt || 1;
      if (S.count > 9) S.count = 9;
      var b2 = baseGet(); if (!b2 || norm(b2.ver) !== ln || !b2.apk) baseSet(cur, ln);
      return;
    }
    if (cur === ln) { S.update = false; S.count = 0; return; }
    var idx = -1;
    for (i = 0; i < rows.length; i++) if (norm(rows[i].version) === cur) { idx = i; break; }
    S.update = true;
    S.count = idx > 0 ? idx : 1;
    if (S.count > 9) S.count = 9;
    var b3 = baseGet(); if (!b3 || norm(b3.ver) !== ln || !b3.apk) baseSet(cur, ln);
  }

  var STORE_INST = "p2p_upd_inst";
  function instGet() { try { var o = JSON.parse(ls(STORE_INST) || "null"); return (o && typeof o === "object") ? o : null; } catch (e) { return null; } }
  function instSet(apk, ver) { try { ls(STORE_INST, JSON.stringify({ apk: String(apk || ""), ver: String(ver || "") })); } catch (e) {} }
  function instClear() { try { localStorage.removeItem(STORE_INST); } catch (e) {} }
  var STORE_BASE = "p2p_upd_base";
  function baseGet() { try { var o = JSON.parse(ls(STORE_BASE) || "null"); return (o && typeof o === "object") ? o : null; } catch (e) { return null; } }
  function baseSet(apk, ver) { try { ls(STORE_BASE, JSON.stringify({ apk: String(apk || ""), ver: String(ver || "") })); } catch (e) {} }
  function baseClear() { try { localStorage.removeItem(STORE_BASE); } catch (e) {} }
  function seenVal() { return ls(STORE_SEEN) || ""; }
  function markSeen() {
    if (S.latest && S.latest.version) ls(STORE_SEEN, String(S.latest.version));
    renderBadge();
  }

  function ensureBadge() {
    if (DISABLE_UPDATE_UI) return null;
    var gb = document.getElementById("gearBtn");
    if (!gb) return null;
    var b = document.getElementById("gearUpd");
    if (!b) {
      b = document.createElement("span");
      b.id = "gearUpd"; b.className = "hidden";
      gb.appendChild(b);
      if (!gb.__updHook) {
        gb.__updHook = 1;
        gb.addEventListener("click", function () { try { markSeen(); } catch (e) {} }, true);
      }
    }
    return b;
  }
  function renderBadge() {
    var b = ensureBadge();
    if (!b) return;
    var show = !!(S.ok && S.update && S.latest && String(S.latest.version) !== String(seenVal()));
    if (show) {
      b.textContent = S.count >= 9 ? "9+" : String(S.count || 1);
      b.classList.remove("hidden");
    } else {
      b.classList.add("hidden"); b.textContent = "";
    }
  }

  function iconSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v11"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7.5 10.5 12 15l4.5-4.5"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4.5 19h15"/></svg>';
  }
  function ensureBtn() {
    if (DISABLE_UPDATE_UI) return null;
    var m = document.getElementById("profileModal");
    if (!m) return null;
    var head = m.querySelector(".sheet-head");
    if (!head) return null;
    var b = document.getElementById("pfUpdate");
    if (!b) {
      b = document.createElement("button");
      b.id = "pfUpdate"; b.type = "button";
      b.innerHTML = iconSvg() + '<span id="pfUpdTxt"></span>';
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); onUpdateClick(); });
      var pw = document.getElementById("pfPower");
      if (pw && pw.parentNode === head) head.insertBefore(b, pw);
      else {
        var cls = head.querySelector("[data-close]") || head.querySelector("button");
        if (cls && cls.parentNode === head) head.insertBefore(b, cls); else head.appendChild(b);
      }
    } else {
      var pw2 = document.getElementById("pfPower");
      if (pw2 && pw2.parentNode === head && b.nextSibling !== pw2) head.insertBefore(b, pw2);
    }
    return b;
  }
  function renderBtn() {
    var b = ensureBtn();
    if (!b) return;
    var t = document.getElementById("pfUpdTxt");
    if (!t) { t = document.createElement("span"); t.id = "pfUpdTxt"; b.appendChild(t); }
    if (S.ok && S.update) {
      b.classList.add("upd-avail");
      var v = (S.latest && S.latest.version) || "";
      var label = T("App : Güncelle", "App : Update");
      var suffix = v ? (v.length <= 14 ? v : String(S.count || 1)) : String(S.count || 1);
      t.textContent = label + " (" + suffix + ")";
      b.title = T("Yeni güncelleme mevcut: ", "Update available: ") + v;
      b.setAttribute("aria-label", b.title);
    } else {
      b.classList.remove("upd-avail");
      t.textContent = T("Güncelleme", "Update");
      b.title = T("Güncellemeyi kontrol et", "Check for updates") + (S.cur ? " (" + S.cur + ")" : "");
    }
  }

  function popup(msg) {
    var o = document.getElementById("pfUpdPop");
    if (!o) {
      o = document.createElement("div");
      o.id = "pfUpdPop"; o.className = "hidden";
      o.innerHTML = '<div class="u-card"><div id="pfUpdPopMsg"></div><button type="button" id="pfUpdPopOk">Tamam</button></div>';
      document.body.appendChild(o);
      o.addEventListener("click", function (e) {
        if (e.target === o || (e.target && e.target.id === "pfUpdPopOk")) {
          e.preventDefault(); e.stopPropagation(); o.classList.add("hidden");
        }
      });
    }
    var m = document.getElementById("pfUpdPopMsg"); if (m) m.textContent = msg;
    var k = document.getElementById("pfUpdPopOk"); if (k) k.textContent = T("Tamam", "OK");
    var bw0 = document.getElementById("pfUpdBarWrap"); if (bw0) bw0.style.display = "none";
    o.classList.remove("hidden");
  }

  function updPlugin() {
    try {
      if (G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform() && G.Capacitor.Plugins && G.Capacitor.Plugins.AppUpdater) return G.Capacitor.Plugins.AppUpdater;
    } catch (e) {}
    return null;
  }

  var pendingUrl = "";

  function popupProgress(pct, bytes, total, msg) {
    popup(msg);
    try {
      var box = document.getElementById("pfUpdPop");
      if (!box) return;
      var card = box.querySelector(".u-card");
      if (!card) return;
      var w = document.getElementById("pfUpdBarWrap");
      if (!w) {
        w = document.createElement("div");
        w.id = "pfUpdBarWrap";
        w.style.cssText = "height:6px;background:rgba(255,255,255,.14);border-radius:6px;margin:10px 0 2px;overflow:hidden";
        var bar0 = document.createElement("div");
        bar0.id = "pfUpdBar";
        bar0.style.cssText = "height:100%;width:0%;background:#25d366;transition:width .15s";
        w.appendChild(bar0);
        if (card.children.length > 1) card.insertBefore(w, card.children[1]); else card.appendChild(w);
      }
      w.style.display = "block";
      var bar = document.getElementById("pfUpdBar");
      if (bar) {
        var p = pct;
        if ((p === undefined || p === null || p < 0) && total > 0) p = Math.round((bytes || 0) * 100 / total);
        bar.style.width = (p >= 0 ? Math.max(0, Math.min(100, p)) : 5) + "%";
      }
    } catch (e) {}
  }

  function nativeInstall(u) {
    var pl = updPlugin();
    if (!pl) return false;
    pendingUrl = "";
    popupProgress(0, 0, 0, T("Güncelleme indiriliyor… %0", "Downloading update… 0%"));
    try {
      var pr = pl.install({ url: u });
      if (pr && pr.then) pr.then(function (r) {
        if (r && r.needPermission) {
          pendingUrl = u;
          popup(T("Kurulum için: Ayarlar → Uygulamalar → Metodis Chat → 'Bilinmeyen uygulamaları yükle' iznini açın, sonra bu ekrana dönün. İndirme kendiliğinden başlayacak.", "To install: enable 'Install unknown apps' for Metodis Chat in Settings → Apps, then come back. The download starts automatically."));
        } else if (r && r.error) {
          popup(T("Güncelleme indirilemedi: ", "Update download failed: ") + r.error);
        }
      }).catch(function (e) {
        popup(T("Güncelleme başlatılamadı: ", "Could not start update: ") + (e && e.message ? e.message : e));
      });
    } catch (e) {
      popup(T("Güncelleme başlatılamadı: ", "Could not start update: ") + (e && e.message ? e.message : e));
      return false;
    }
    return true;
  }

  var updBound = false;
  function bindUpdater() {
    var pl = updPlugin();
    if (!pl || updBound) return;
    updBound = true;
    try {
      pl.addListener("progress", function (d) {
        d = d || {};
        var pct = (typeof d.pct === "number") ? d.pct : -1;
        if (pct < 0 && d.total > 0) pct = Math.round((d.bytes || 0) * 100 / d.total);
        if (pct >= 0) popupProgress(pct, d.bytes || 0, d.total || 0, T("Güncelleme indiriliyor… %", "Downloading update… %") + pct);
        else popupProgress(-1, d.bytes || 0, d.total || 0, T("Güncelleme indiriliyor… ", "Downloading update… ") + Math.round((d.bytes || 0) / 1024) + " KB");
      });
      pl.addListener("done", function () {
        popup(T("İndirme tamamlandı. Kurulum ekranı açılıyor…", "Download complete. Opening installer…"));
      });
      pl.addListener("error", function (d) {
        popup(T("Güncelleme indirilemedi: ", "Update download failed: ") + ((d && d.message) || ""));
      });
    } catch (e) {}
  }

  function openUrl(u) {
    if (!u) return false;
    var nat = false;
    try { nat = !!(G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform()); } catch (e) {}
    try {
      var a = document.createElement("a");
      a.href = u; a.rel = "noopener";
      if (!nat) a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} }, 800);
    } catch (e) {
      try { G.open(u, nat ? "_self" : "_blank"); } catch (x) {}
    }
    if (nat) {
      setTimeout(function () {
        try {
          if (document.visibilityState === "visible") {
            try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u); } catch (e) {}
            popup(T("Baglanti tarayicida acilmadi. Adresi kopyalayip tarayiciya yapistirin: ", "Link did not open in browser. Copy the address and paste it in your browser: ") + u);
          }
        } catch (e) {}
      }, 1800);
    }
    return true;
  }

  function onUpdateClick() {
    if (S.ok && S.update && S.latest && S.latest.url) {
      try { markSeen(); } catch (e) {}
      try { if (native()) instSet(S.cur, S.latest.version); } catch (e) {}
      if (nativeInstall(S.latest.url)) return;
      openUrl(S.latest.url);
      return;
    }
    if (S.ok && S.update && S.latest && !S.latest.url) {
      popup(T("Güncelleme bağlantısı yayınlanmamış. Lütfen daha sonra tekrar deneyin.", "Update link not published yet. Please try again later."));
      return;
    }
    check(true).then(function () {
      if (S.ok && S.update && S.latest && S.latest.url) {
        popup(T("Yeni güncelleme bulundu: ", "New update found: ") + S.latest.version + (S.cur ? T(" (kurulu: ", " (installed: ") + S.cur + ")" : ""));
        return;
      }
      if (S.ok && !S.update && !S.unknown) {
        var uv = (S.latest && S.latest.version) || S.cur || "";
        popup(T("Uygulamanız zaten son sürüm." + (uv ? " (Sürüm: " + uv + ")" : ""), "Your app is already up to date." + (uv ? " (Version: " + uv + ")" : "")));
      } else popup(T("Sürüm bilgisi alınamadı." + (S.cur ? " Kurulu sürüm: " + S.cur + "." : "") + " İnternet bağlantınızı kontrol edip tekrar deneyin.", "Could not fetch version info." + (S.cur ? " Installed version: " + S.cur + "." : "") + " Check your connection and try again."));
    });
  }

  
  function notify() {
    if (!(S.ok && S.update && S.latest && S.latest.url)) return;
    var v = String(S.latest.version || "");
    if (!v) v = "yeni";

    // Kullanıcı "Hayır" dediyse: aynı sürüm için günde 1 kez hatırlat
    var sd = ls(STORE_SNOOZE_DAY) || "";
    var sv = ls(STORE_SNOOZE_VER) || "";
    var td = (function () {
      try {
        var d = new Date();
        var mm = (d.getMonth() + 1); var dd = d.getDate();
        var p2 = function (n) { return (n < 10 ? "0" : "") + n; };
        return d.getFullYear() + "-" + p2(mm) + "-" + p2(dd);
      } catch (e) { return ""; }
    })();
    if (sv === v && sd === td) return;

    // Aynı oturumda çok sık tekrar açma (spam önlemi)
    try { if (ss("p2p_upd_prompted") === v) return; ss("p2p_upd_prompted", v); } catch (e) {}

    // Özel popup (Evet/Hayır). Kullanıcı link görmez, uygulama içinden indir/kur.
    try {
      var box = document.getElementById("pfUpdAsk");
      if (!box) {
        box = document.createElement("div");
        box.id = "pfUpdAsk";
        box.className = "hidden";
        box.innerHTML = ''+
          '<div class="u-ask-card">'+
            '<div id="pfUpdAskMsg" class="u-ask-msg"></div>'+
            '<div class="u-ask-actions">'+
              '<button type="button" id="pfUpdAskYes" class="u-ask-yes"></button>'+
              '<button type="button" id="pfUpdAskNo" class="u-ask-no"></button>'+
            '</div>'+
          '</div>';
        document.body.appendChild(box);

        box.addEventListener("click", function (e) {
          // Kutu dışına tıklanırsa: Hayır gibi davran
          if (e.target === box) {
            e.preventDefault(); e.stopPropagation();
            try { doNo(); } catch (er) { try { box.classList.add("hidden"); } catch (_) {} }
          }
        }, true);
      }

      function doNo() {
        try { ls(STORE_SNOOZE_DAY, td); ls(STORE_SNOOZE_VER, v); } catch (e) {}
        try { box.classList.add("hidden"); } catch (e) {}
        // Hayır denince: uyarıyı KAPATIR ama çarktaki kırmızı nokta KALIR (markSeen yok)
        refreshView();
      }

      function doYes() {
        try { box.classList.add("hidden"); } catch (e) {}
        // Evet denince: güncelleme akışını başlat
        try { markSeen(); } catch (e) {}
        try { if (native()) instSet(S.cur, S.latest.version); } catch (e) {}
        try { if (nativeInstall(S.latest.url)) return; } catch (e) {}
        try { openUrl(S.latest.url); } catch (e) { try { window.location.href = S.latest.url; } catch (_) {} }
      }

      var msgTr = "Yeni sürüm var: " + v + ". Şimdi güncellensin mi?";
      var msgEn = "Update available: " + v + ". Update now?";
      var mEl = document.getElementById("pfUpdAskMsg");
      if (mEl) mEl.textContent = T(msgTr, msgEn);

      var yEl = document.getElementById("pfUpdAskYes");
      if (yEl) { yEl.textContent = T("Evet, Güncelle", "Yes, Update"); yEl.onclick = function (e) { e.preventDefault(); e.stopPropagation(); doYes(); }; }

      var nEl = document.getElementById("pfUpdAskNo");
      if (nEl) { nEl.textContent = T("Hayır", "No"); nEl.onclick = function (e) { e.preventDefault(); e.stopPropagation(); doNo(); }; }

      box.classList.remove("hidden");
    } catch (e) {
      // Son çare: eski confirm
      var ok = false;
      try { ok = window.confirm(T("Yeni sürüm var: " + v + ". Şimdi güncellensin mi?", "Update available: " + v + ". Update now?")); } catch (er) { ok = false; }
      if (!ok) {
        try { ls(STORE_SNOOZE_DAY, td); ls(STORE_SNOOZE_VER, v); } catch (er2) {}
        return;
      }
      try { markSeen(); } catch (er3) {}
      try { if (native()) instSet(S.cur, S.latest.version); } catch (er4) {}
      try { if (nativeInstall(S.latest.url)) return; } catch (er5) {}
      try { openUrl(S.latest.url); } catch (er6) { try { window.location.href = S.latest.url; } catch (_) {} }
    }
  }


  function refreshView() { try { renderBadge(); renderBtn(); } catch (e) {} }

  function check(force) {
    if (S.busy) return Promise.resolve();
    S.busy = true;
    return curVersion().then(function (v) {
      if (v) S.cur = v;
      return Promise.all([fetchRows(), fetchRelease()]);
    }).then(function (a) {
      S.rows = (a && a[0]) || [];
      S.rel = (a && a[1]) || S.rel || "";
      compute(); refreshView();
      if (S.update) notify();
    }).catch(function () {}).then(function () { S.busy = false; });
  }

  function start() {
    bindUpdater();
    refreshView();
    setTimeout(function () { check(true); }, 1500);
    setInterval(function () { check(false); }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        refreshView(); check(true);
        if (pendingUrl && updPlugin()) {
          var pu = pendingUrl;
          setTimeout(function () { if (pendingUrl === pu && document.visibilityState === "visible") nativeInstall(pu); }, 900);
        }
      }
    });
    G.addEventListener("online", function () { check(true); });
    setInterval(function () { try { ensureBadge(); ensureBtn(); } catch (e) {} }, 1500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  G.P2PUpdate = { check: check, state: function () { return S; } };
})();

/* ---- otomatik varlik durumu (elle degistirilemez) ----
   gri: cevrimdisi/loginsiz | portakal: uygulama arka planda | sari: yazisiyor
   kirmizi: aramada (arama engelli) | yesil: uygulama on planda acik */
(function () {
  if (window.__p2pAutoAvail) return;
  var lastTyping = 0;
  function inCall() {
    try {
      var ids = ["callOverlay", "incomingCallModal", "cv2Wrap", "cv3Wrap"];
      for (var i = 0; i < ids.length; i++) {
        var o = document.getElementById(ids[i]);
        if (o && !o.classList.contains("hidden") && o.style.display !== "none") return true;
      }
      var ov = document.querySelector(".call-overlay:not(.hidden)");
      if (ov && ov.style.display !== "none") return true;
    } catch (e) {}
    return false;
  }
  function typing() { return Date.now() - lastTyping < 6000; }
  window.__p2pAutoAvail = function () {
    if (inCall()) return "dnd";
    return "available";
  };
  window.__p2pAutoState = function () {
    if (inCall()) return { avail: "dnd", bg: false, color: "#ef4444", label: "Meşgul" };
    if (document.visibilityState === "hidden") return { avail: "available", bg: true, color: "#f59e0b", label: "Beklemede" };
    if (navigator.onLine === false) return { avail: "available", bg: false, color: "#9ca3af", label: "Çevrimdışı" };
    return { avail: "available", bg: false, color: "#22c55e", label: "Müsait" };
  };
  document.addEventListener("input", function (e) {
    try { if (e.target && (e.target.id === "msgInput" || (e.target.closest && e.target.closest(".composer")))) lastTyping = Date.now(); } catch (x) {}
  }, true);
  document.addEventListener("keydown", function (e) {
    try { if (e.target && e.target.id === "msgInput") lastTyping = Date.now(); } catch (x) {}
  }, true);
  window.addEventListener("online", function () { try { if (window.P2PAvail && P2PAvail.push) P2PAvail.push(); } catch (e) {} });
  window.addEventListener("offline", function () { try { if (window.P2PDot && P2PDot.tazele) P2PDot.tazele(); } catch (e) {} });
})();

/* guvenlik kapisi */
(function(){try{if(document.getElementById("guvenlikJs"))return;var s=document.createElement("script");s.id="guvenlikJs";s.src="guvenlik.js?v=2";document.body.appendChild(s);}catch(e){}})();

;(function(){try{if(document.getElementById("egressFixLoader"))return;var s=document.createElement("script");s.id="egressFixLoader";s.src="egress_fix.js?v=1";document.body.appendChild(s);}catch(e){}})();

;(function(){try{if(document.getElementById("oturumMedyaFixLoader"))return;var s=document.createElement("script");s.id="oturumMedyaFixLoader";s.src="oturum_medya_fix.js?v=3";document.body.appendChild(s);}catch(e){}})();

;(function(){try{if(!document.querySelector('script[data-p2p-medya="1"]')){var s=document.createElement("script");s.src="medya_onizleme_fix.js?v=3";s.async=false;s.setAttribute("data-p2p-medya","1");document.body.appendChild(s);}}catch(e){}})();

/* ---- v22: isim altinda durum yazisi (nokta rengine gore) ---- */
(function () {
  "use strict";
  function st() { try { if (window.__p2pAutoState) return window.__p2pAutoState(); } catch (e) {} return { color: "#22c55e", label: "Müsait" }; }
  function tick() {
    var s = st();
    var d = document.getElementById("meStatusDot");
    if (d) { try { d.style.background = s.color; } catch (e) {} }
    var info = document.querySelector(".side-head .me-info");
    if (info) {
      var el = document.getElementById("mePresence");
      if (!el) { el = document.createElement("div"); el.id = "mePresence"; el.className = "me-presence"; info.appendChild(el); }
      if (el.textContent !== s.label) el.textContent = s.label;
      el.style.color = s.color;
      el.style.fontSize = "11.5px"; el.style.lineHeight = "1.25"; el.style.marginTop = "1px"; el.style.fontWeight = "600";
    }
  }
  setInterval(tick, 600);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("online", tick);
  window.addEventListener("offline", tick);
  if (document.readyState !== "loading") setTimeout(tick, 300);
  else document.addEventListener("DOMContentLoaded", function () { setTimeout(tick, 300); });
})();


// === Cloud wipe button (requires password re-entry) ===
(function(){
  try {
    function addBtn(){
      var modal = document.getElementById('profileModal');
      if (!modal) return;
      // avoid duplicates
      if (document.getElementById('p2pWipeCloudBtn')) return;
      // place inside Security tab (tabSec) near wipeBtn
      var sec = document.getElementById('tabSec');
      if (!sec) return;
      var anchor = document.getElementById('wipeBtn');
      var btn = document.createElement('button');
      btn.id = 'p2pWipeCloudBtn';
      btn.className = 'btn danger block';
      btn.style.marginTop = '10px';
      btn.textContent = 'Bulut depomu tamamen sil';
      btn.onclick = async function(){
        try {
          if (!(window.P2PCloudBackup && typeof window.P2PCloudBackup.wipeCloudWithPassword === 'function')) {
            alert('Bulut yedek modülü hazır değil');
            return;
          }
          // Check whether cloud backup exists; if not, inform
          try {
            var st = await (window.P2PCloudBackup.status ? window.P2PCloudBackup.status() : null);
          } catch(e){}
          var pw = prompt('Bulut deponuz tamamen silinecek. Devam etmek için bulut şifrenizi girin:');
          if (!pw) return;
          await window.P2PCloudBackup.wipeCloudWithPassword(pw);
          alert('Bulut deponuz silindi.');
        } catch (e) {
          var msg = (e && e.message) ? e.message : String(e);
          if (msg === 'BAD_PASSWORD') alert('Şifre yanlış');
          else alert('Silme hatası: ' + msg);
        }
      };
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor.nextSibling);
      else sec.appendChild(btn);
    }
    // try now and also later
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBtn);
    else addBtn();
    // also add when profile modal is opened
    document.addEventListener('click', function(ev){
      var t = ev && ev.target;
      if (!t) return;
      if (t.id === 'gearBtn' || t.id === 'profileBtn') setTimeout(addBtn, 50);
    }, true);
  } catch(e){}
})();
