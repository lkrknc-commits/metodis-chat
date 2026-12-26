/* ==========================================================
   guvenlik.js — giris/kayit kapisi (istemci tarafi)
   Amac:
   - Supabase oturumu YOKSA onboardScreen (Profil olustur) ve
     appScreen ASLA acilmaz; giris ekrani zorunludur.
   - Onay bekleyen (pending) / reddedilen hesap uygulamaya giremez.
   - Profil olustur ekranina yapilan tum tiklamalar engellenir.
   - Telefon alanlarina harf/karisik metin yazilamaz; gecerli
     numara denetimi (10-15 hane) uygulanir.
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pGuardInstalled) return;
  window.__p2pGuardInstalled = true;

  var C = window.P2PCloud;
  if (!C || typeof C.configured !== "function" || !C.configured()) return; // yerel-only mod

  var S = { user: null, profile: null, checked: false, busy: false, lastBoot: 0, netErr: false };

  function el(id) { return document.getElementById(id); }
  function toast(m, k) { try { if (typeof window.toast === "function") window.toast(m, k || "err"); } catch (e) {} }
  function authVisible() { var o = el("authOverlay"); return !!(o && !o.classList.contains("hidden")); }
  function pendingVisible() { return !!el("pendingOverlay"); }

  function hideScreens() {
    ["onboardScreen", "appScreen"].forEach(function (id) {
      var s = el(id); if (!s) return;
      s.classList.remove("active");
      s.classList.add("hidden");
    });
  }

  function bootAuth() {
    if (Date.now() - S.lastBoot < 2500) return;
    S.lastBoot = Date.now();
    try { if (window.P2PAuth && typeof window.P2PAuth.boot === "function") window.P2PAuth.boot(); } catch (e) {}
  }

  function cacheOk(id) {
    try {
      var c = JSON.parse(localStorage.getItem("p2p_guard_ok") || "null");
      return !!(c && c.id === id && (Date.now() - c.at) < 12 * 3600 * 1000);
    } catch (e) { return false; }
  }
  function cacheSet(id) {
    try { if (id) localStorage.setItem("p2p_guard_ok", JSON.stringify({ id: id, at: Date.now() })); } catch (e) {}
  }
  function cacheClear() { try { localStorage.removeItem("p2p_guard_ok"); } catch (e) {} }

  function needsApproval(p) {
    if (!p) return true;
    if (p.role === "admin") return false;
    var need = true;
    try { if (typeof window.__p2pNeedsApproval === "function") need = !!window.__p2pNeedsApproval(p); } catch (e) {}
    return need && p.status !== "approved";
  }

  function allowed() {
    if (!S.user) return false;
    if (S.netErr) return cacheOk(S.user.id); // ag yoksa 12 saatlik onbellek
    if (!S.profile) return false;
    if (S.profile.role === "admin") return true;
    return !needsApproval(S.profile);
  }

  function guard() {
    if (!S.checked) return;

    if (!S.user && S.netErr) return; /* ağ hatası: oturumu düşürme, giriş ekranına düşme */
    if (!S.user) {
      cacheClear();
      hideScreens();
      if (!pendingVisible() && !authVisible()) bootAuth();
      return;
    }

    if (S.netErr) {
      if (!allowed()) { hideScreens(); if (!authVisible() && !pendingVisible()) bootAuth(); }
      return;
    }

    var p = S.profile;
    if (!p) {
      // profil yok: tamamlama ekrani (cloud overlay completePane)
      hideScreens();
      if (!authVisible() && !pendingVisible()) bootAuth();
      return;
    }
    if (p.status === "rejected") {
      hideScreens();
      try {
        if (!sessionStorage.getItem("p2p_rej_once")) {
          sessionStorage.setItem("p2p_rej_once", "1");
          if (C.signOut) Promise.resolve(C.signOut()).then(function () { location.reload(); }, function () { location.reload(); });
          else location.reload();
          return;
        }
      } catch (e) {}
      if (!authVisible()) bootAuth();
      toast("Hesabiniz reddedildi. Erisim yok.", "err");
      return;
    }
    if (needsApproval(p)) {
      hideScreens();
      if (!pendingVisible()) {
        try { if (window.p2pShowPending) window.p2pShowPending(p); } catch (e) {}
        if (!pendingVisible()) bootAuth();
      }
      return;
    }

    // onayli: uygulama serbest, onboard yine kapali
    cacheSet(S.user.id);
    var ob = el("onboardScreen");
    if (ob) { ob.classList.remove("active"); ob.classList.add("hidden"); }
  }

  async function refresh() {
    if (S.busy) return;
    S.busy = true;
    try {
      var u = null, net = false;
      try { u = await C.currentUser(); }
      catch (e) { net = true; }
      if (net && S.user) { S.netErr = true; S.checked = true; guard(); return; }
      S.netErr = false;
      S.user = u || null;
      if (!u) { S.profile = null; S.checked = true; guard(); return; }
      var p = null, perr = false;
      try { p = await C.myProfile(); } catch (e2) { perr = true; }
      if (perr && S.profile && S.profile.id === u.id) { S.netErr = true; S.checked = true; guard(); return; }
      S.profile = p || null;
      S.checked = true;
      guard();
    } finally { S.busy = false; }
  }

  /* --- onboard ekranina tum erisimi kes --- */
  ["click", "mousedown", "touchstart", "submit"].forEach(function (evt) {
    document.addEventListener(evt, function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest("#onboardScreen")) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        toast("Kayit olmak icin giris ekranini kullanin", "err");
        if (!authVisible() && !pendingVisible()) bootAuth();
      }
    }, true);
  });

  /* --- authOverlay gizlenirse geri getir (oturum yoksa) --- */
  setInterval(function () {
    if (!S.checked) return;
    guard();
    if (!S.user && !authVisible() && !pendingVisible()) bootAuth();
  }, 350);

  /* --- telefon dogrulama --- */
  function phoneIssue(v) {
    var s = String(v || "").trim().replace(/[\s\-().]/g, "");
    if (!s) return "empty";
    if (s.indexOf("00") === 0) s = "+" + s.slice(2);
    if (s.charAt(0) !== "+") return "nocountry";
    if (!/^\+[1-9]\d*$/.test(s)) return "bad";
    var d = s.slice(1);
    if (d.length < 10) return "short";
    if (d.length > 15) return "long";
    if (d.indexOf("90") === 0 && d.length !== 12) return "tr";
    return "";
  }
  function validPhone(v) { return phoneIssue(v) === ""; }
  function phoneMsg(v) {
    var k = phoneIssue(v);
    return ({ empty: "Telefon numarasi bos. Ulke kodu ile tam numara girin (or. +90 532 123 45 67).",
      nocountry: "Ulke kodu eksik. Numara + ile baslamali: +90 532 123 45 67",
      bad: "Numara hatali. Yalnizca rakam kullanin ve + ile baslayin.",
      short: "Numara eksik. Ulke kodu dahil en az 10 hane girin.",
      long: "Numara cok uzun. Ulke kodu dahil en fazla 15 hane olmali.",
      tr: "Turkiye numarasi +90 ile tam 12 hane olmali: +90 5xx xxx xx xx" })[k] || "Telefon numarasi hatali.";
  }
  function phoneFields() {
    return document.querySelectorAll('#regPhone, #onboardPhone, #cpPhone, input[id*="hone" i]');
  }
  function checkPhone(inp, show) {
    if (!inp) return true;
    var v = inp.value.trim();
    if (!v) return true; // bos birakilabilir; doluysa gecerli olmali
    var ok = validPhone(v);
    inp.style.borderColor = ok ? "" : "#ef4444";
    if (show && !ok) toast(phoneMsg(inp.value), "err");
    return ok;
  }
  document.addEventListener("input", function (ev) {
    var t = ev.target;
    if (t && t.matches && t.matches('#regPhone, #onboardPhone, #cpPhone, input[id*="hone" i]')) {
      // harf girilmesin: rakam, bosluk, +, -, ( ) disindakileri temizle
      var clean = t.value.replace(/[^0-9+()\-\s]/g, "");
      var plus = clean.charAt(0) === "+";
      clean = (plus ? "+" : "") + clean.replace(/\+/g, "");
      if (clean !== t.value) t.value = clean;
      checkPhone(t, false);
    }
  }, true);
  document.addEventListener("blur", function (ev) {
    var t = ev.target;
    if (t && t.matches && t.matches('#regPhone, #onboardPhone, #cpPhone, input[id*="hone" i]')) checkPhone(t, true);
  }, true);
  // gonderim dugmelerinde gecersiz numarayi engelle
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("#regSubmit, #cpSave, #cpSubmit, #onboardSave") : null;
    if (!b) return;
    var fields = phoneFields();
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (f.offsetParent !== null && f.value.trim() && !checkPhone(f, true)) {
        ev.preventDefault(); ev.stopImmediatePropagation(); return;
      }
    }
  }, true);

  /* --- baslat --- */
  try { if (window.P2PCloud && C.ready) C.ready(); } catch (e) {}
  refresh();
  setInterval(refresh, 4000);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  window.__p2pGuard = { refresh: refresh, state: S, allowed: allowed };
})();
