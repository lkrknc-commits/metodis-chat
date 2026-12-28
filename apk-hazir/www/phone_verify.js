/* Metodis P2P - MODUL 1: QR tabanli telefon dogrulama (SIM / Phone Number Hint)
   Mevcut akisi bozmaz; bagimsiz calisir. Admin hesaplari muaf. */
(function () {
  "use strict";
  if (window.P2PPhone) return;
  var CFG = window.P2P_CONFIG || {};
  var SB = (CFG.url || "https://uvzopmkttkcrtdlrkhmw.supabase.co").replace(/\/$/, "");
  var ANON = CFG.anonKey || "";
  var DB = "p2p_phone_db", ST = "kv";

  /* ONAY KAPISI: Admin panelindeki "Yeni kayitlar icin admin onayi gerekli" ayari ACIK ise
     (varsayilan) yeni kayitlar admin onaylamadan uygulamayi kullanamaz. Ayar KAPALI ise
     (p2p_require_approval -> false) kayit otomatik onaylanir ve kapi uygulanmaz. */
  window.__p2pRequireApproval = true;
  window.__p2pNeedsApproval = function () { return window.__p2pRequireApproval !== false; };
  (function () {
    function pull() {
      try {
        var c = (window.P2PCloud && window.P2PCloud.client) ? window.P2PCloud.client() : null;
        if (!c || !c.rpc) return;
        Promise.resolve(c.rpc("p2p_require_approval")).then(function (r) {
          if (r && !r.error && typeof r.data === "boolean") window.__p2pRequireApproval = r.data;
        }).catch(function () {});
      } catch (e) {}
    }
    setTimeout(pull, 600);
    setInterval(pull, 10000);
    try { document.addEventListener("visibilitychange", function () { if (!document.hidden) pull(); }); } catch (e) {}
  })();

  function openDb() {
    return new Promise(function (res) {
      try {
        var r = indexedDB.open(DB, 1);
        r.onupgradeneeded = function (e) { var d = e.target.result; if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  async function kvGet(k) { var d = await openDb(); if (!d) return null; return new Promise(function (r) { try { var q = d.transaction(ST, "readonly").objectStore(ST).get(k); q.onsuccess = function () { r(q.result || null); }; q.onerror = function () { r(null); }; } catch (e) { r(null); } }); }
  async function kvSet(k, v) { var d = await openDb(); if (!d) return false; return new Promise(function (r) { try { var t = d.transaction(ST, "readwrite"); t.objectStore(ST).put(v, k); t.oncomplete = function () { r(true); }; t.onerror = function () { r(false); }; } catch (e) { r(false); } }); }

  /* Telefon kurali: numara ULKE KODU ile birlikte, + ile baslamali.
     Ornek: +90 532 123 45 67 · +1 555 123 4567 · +49 151 23456789
     Eksik/hatali numara kabul edilmez; +90 (Turkiye) tam 12 hane olmali. */
  function normPhone(raw) {
    var s = String(raw || "").trim().replace(/[\s\-().]/g, "");
    if (!s) return "";
    if (s.indexOf("00") === 0) s = "+" + s.slice(2);
    if (s.charAt(0) === "+") return "+" + s.slice(1).replace(/\D/g, "");
    // "+" yok: sistem tamamlar (TR numaralari icin +90, digerleri sadece + ile)
    var d = s.replace(/\D/g, "");
    if (!d) return "";
    if (d.length === 11 && d.charAt(0) === "0") d = "90" + d.slice(1);
    else if (d.length === 10 && d.charAt(0) === "5") d = "90" + d;
    else if (d.length === 12 && d.indexOf("90") === 0) { /* zaten 90 ile */ }
    else if (d.length === 10 || d.length === 11) { if (d.indexOf("90") !== 0) d = "90" + d; }
    return "+" + d;
  }
  try { window.__p2pNormPhone = normPhone; } catch (e) {}
  var PHONE_ERR = {
    empty: "Telefon numarasi bos. Ulke kodu ile tam numara girin (or. +90 532 123 45 67).",
    nocountry: "Ulke kodu eksik. Numara + ile baslamali: +90 532 123 45 67",
    bad: "Numara hatali. Yalnizca rakam kullanin ve + ile baslayin (or. +90 532 123 45 67).",
    short: "Numara eksik. Ulke kodu dahil en az 10 hane girin (or. +90 532 123 45 67).",
    long: "Numara cok uzun. Ulke kodu dahil en fazla 15 hane olmali.",
    tr: "Turkiye numarasi +90 ile tam 12 hane olmali: +90 5xx xxx xx xx"
  };
  function phoneIssue(raw) {
    var s = normPhone(raw);
    if (!s) return "empty";
    if (s.charAt(0) !== "+") return "nocountry";
    if (!/^\+[1-9]\d*$/.test(s)) return "bad";
    var d = s.slice(1);
    if (d.length < 10) return "short";
    if (d.length > 15) return "long";
    if (d.indexOf("90") === 0 && d.length !== 12) return "tr";
    return "";
  }
  function validPhone(raw) { return phoneIssue(raw) === ""; }
  function phoneErrorText(raw) { var k = phoneIssue(raw); return k ? (PHONE_ERR[k] || PHONE_ERR.bad) : ""; }

  async function deviceKey() {
    var k = await kvGet("device_key");
    if (k && k.pubkey) return k;
    try {
      var kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      var pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
      var priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
      var rec = { pub: { kty: "EC", crv: "P-256", x: pub.x, y: pub.y }, priv: priv, pubkey: JSON.stringify({ kty: "EC", crv: "P-256", x: pub.x, y: pub.y }), created: Date.now() };
      await kvSet("device_key", rec);
      return rec;
    } catch (e) { return null; }
  }

  async function token() {
    try { var c = window.P2PCloud.client(); var r = await c.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ""; } catch (e) { return ""; }
  }
  async function fn(name, body) {
    var tk = await token();
    var r = await fetch(SB + "/functions/v1/" + name, { method: "POST", headers: { "Content-Type": "application/json", "apikey": ANON, "Authorization": "Bearer " + (tk || ANON) }, body: JSON.stringify(body) });
    var d = null; try { d = await r.json(); } catch (e) { d = { ok: false, error: "HTTP " + r.status }; }
    if (!d || typeof d !== "object") d = { ok: false, error: "HTTP " + r.status };
    d._status = r.status; return d;
  }
  async function profile() { try { if (window.P2PCloud && window.P2PCloud.myProfile) return await window.P2PCloud.myProfile(); } catch (e) {} return null; }

  function capPlugin() {
    try {
      if (!window.Capacitor) return null;
      if (window.Capacitor.registerPlugin) return window.Capacitor.registerPlugin("PhoneIdentity");
      return (window.Capacitor.Plugins || {}).PhoneIdentity || null;
    } catch (e) { return null; }
  }

  function withTimeout(pr, ms) {
    return new Promise(function (res) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; res(null); } }, ms || 6000);
      try { Promise.resolve(pr).then(function (v) { if (!done) { done = true; clearTimeout(t); res(v); } }, function () { if (!done) { done = true; clearTimeout(t); res(null); } }); }
      catch (e) { if (!done) { done = true; clearTimeout(t); res(null); } }
    });
  }
  async function readSim() {
    var p = capPlugin(); if (!p || !p.getSimNumbers) return { numbers: [], note: "native_yok" };
    try {
      var r = await withTimeout(p.getSimNumbers(), 8000);
      if (!r) return { numbers: [], note: "timeout" };
      var arr = (r && r.numbers) || [];
      var out = []; arr.forEach(function (x) { var n = normPhone(typeof x === "string" ? x : (x && x.number) || ""); if (n && n.length > 6 && out.indexOf(n) < 0) out.push(n); });
      return { numbers: out };
    } catch (e) { return { numbers: [], note: String((e && e.message) || e) }; }
  }
  async function readHint() {
    var p = capPlugin(); if (!p || !p.getPhoneNumberHint) return "";
    try {
      var r = await withTimeout(p.getPhoneNumberHint(), 45000);
      var n = normPhone((r && r.number) || "");
      return n.length > 6 ? n : "";
    } catch (e) { return ""; }
  }

  async function readSms() {
    var p = capPlugin(); if (!p || !p.getSmsNumbers) return { numbers: [], note: "native_yok" };
    try {
      var r = await withTimeout(p.getSmsNumbers(), 12000);
      if (!r) return { numbers: [], note: "timeout" };
      var arr = (r && r.numbers) || [];
      var out = []; arr.forEach(function (x) { var n = normPhone(typeof x === "string" ? x : (x && x.number) || ""); if (n && /^\+[1-9]\d{7,14}$/.test(n) && out.indexOf(n) < 0) out.push(n); });
      return { numbers: out };
    } catch (e) { return { numbers: [], note: String((e && e.message) || e) }; }
  }

  /* ---------- Arayuz: QR yok; numara cihazdan okunur veya bir kez elle girilir ---------- */
  var ov = null;
  function overlay() {
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "pvOverlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:99990;background:#0b1220;color:#e6edf7;display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto";
    ov.innerHTML = '<div style="max-width:420px;width:100%;background:#131c2e;border:1px solid #233149;border-radius:14px;padding:18px">' +
      '<h2 style="margin:0 0 6px;font-size:18px">Telefon numarasi</h2>' +
      '<p id="pvMsg" style="margin:0 0 12px;font-size:14px;line-height:1.5">Telefon numaraniz hesabiniza kaydediliyor. Numara cihazdan (SIM / Google / SMS) okunur; olmazsa elle girin.</p>' +
      '<input id="pvIn" inputmode="tel" maxlength="22" autocomplete="tel" placeholder="+90 5XX XXX XX XX (ulke kodu zorunlu)" style="width:100%;padding:11px;border-radius:10px;border:1px solid #2b3b57;background:#0e1626;color:#fff;box-sizing:border-box;font-size:16px">' +
      '<p id="pvHint" style="color:#8fa3bf;font-size:12px;margin:6px 0 0">Numara ulke kodu ile birlikte girilmelidir. Ornek: +90 532 123 45 67 · +1 555 123 4567</p>' +
      '<button id="pvSave" style="margin-top:10px;width:100%;padding:12px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600;font-size:15px">Kaydet</button>' +
      '<button id="pvAuto" style="margin-top:8px;width:100%;padding:11px;border:1px solid #2b3b57;border-radius:10px;background:#0e1626;color:#e6edf7;font-size:14px">Numarayi cihazdan oku</button>' +
      '<p id="pvErr" style="color:#f87171;font-size:13px;margin:10px 0 0"></p></div>';
    document.body.appendChild(ov);
    (function () {
      var inp = ov.querySelector("#pvIn");
      inp.addEventListener("input", function () {
        var clean = inp.value.replace(/[^0-9+()\-\s]/g, "");
        // + yalnizca basta ve bir kez
        var plus = clean.charAt(0) === "+";
        clean = (plus ? "+" : "") + clean.replace(/\+/g, "");
        if (clean !== inp.value) inp.value = clean;
        var t = phoneErrorText(inp.value);
        inp.style.borderColor = (!t || !inp.value.trim()) ? "" : "#ef4444";
        err(inp.value.trim() ? t : "");
      });
      inp.addEventListener("blur", function () {
        var t = phoneErrorText(inp.value);
        inp.style.borderColor = (!t || !inp.value.trim()) ? "" : "#ef4444";
        if (t) err(t);
      });
    })();
    ov.querySelector("#pvSave").onclick = function () {
      var raw = ov.querySelector("#pvIn").value;
      var t = phoneErrorText(raw);
      if (t) { err(t); ov.querySelector("#pvIn").style.borderColor = "#ef4444"; try { ov.querySelector("#pvIn").focus(); } catch (e) {} return; }
      bind(normPhone(raw), "manual");
    };
    ov.querySelector("#pvAuto").onclick = async function () {
      err(""); msg("Telefon numarasi cihazdan okunuyor...");
      var a = await autoPhone();
      if (a && a.phone) { ov.querySelector("#pvIn").value = a.phone; msg("Numara cihazdan okundu. Kaydediliyor..."); bind(a.phone, a.source); }
      else { msg("Numara cihazdan okunamadi (SIM + SMS). Elle girin."); err("Cihazdan okunamadi. Elle girin."); }
    };
    return ov;
  }
  function err(t) { try { overlay().querySelector("#pvErr").textContent = t || ""; } catch (e) {} }
  function msg(t) { try { overlay().querySelector("#pvMsg").textContent = t; } catch (e) {} }
  function hideOverlay() { if (ov) ov.style.display = "none"; }

  function lockFields(phone) {
    var isAdmin = !!window.__p2pAdminRole;
    ["profPhone", "onboardPhone"].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      if (isAdmin) {
        /* Admin kendi numarasini degistirebilir: deger yazilir ama alan kilitlenmez */
        if (phone && !el.value) el.value = phone;
        el.readOnly = false; el.removeAttribute("readonly");
        el.title = "Admin: telefon numaranizi degistirebilirsiniz";
        return;
      }
      if (phone) {
        el.value = phone;
        el.readOnly = true; el.setAttribute("readonly", "readonly");
        el.title = "Telefon numarasi hesaba kaydedildi";
      } else {
        el.readOnly = false; el.removeAttribute("readonly");
        el.title = "";
      }
    });
  }
  function setProfilePhone(phone) {
    try { if (window.__p2pNormPhone && phone) phone = window.__p2pNormPhone(phone); } catch (e0) {}
    try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); p.phone = phone; localStorage.setItem("p2p_profile_v2", JSON.stringify(p)); } catch (e) {}
    lockFields(phone);
    try { window.dispatchEvent(new CustomEvent("p2p-phone-set", { detail: { phone: phone } })); } catch (e) {}
  }

  async function saveToWorker(phone, source, pubkey) {
    try {
      var w = String((window.P2P_CONFIG || {}).backupWorker || "").replace(/\/+$/, "");
      if (!w) return false;
      var tk = await token();
      var r = await fetch(w + "/identity/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tk },
        body: JSON.stringify({ phone: phone, pubkey: pubkey || "", source: source || "" })
      });
      return r.ok;
    } catch (e) { return false; }
  }

  async function bind(phone, source) {
    phone = normPhone(phone);
    if (!validPhone(phone)) { err(phoneErrorText(phone)); try { var _o = overlay(); _o.style.display = "flex"; } catch (e) {} return false; }
    err(""); msg("Kaydediliyor...");
    try {
      if (window.P2PCloud && P2PCloud.setPhone) {
        var sr = await P2PCloud.setPhone(phone);
        if (sr && sr.ok === false && sr.missing) { /* SQL yuklenmemis: eski akis devam */ }
      }
    } catch (eS) {
      var cm = String((eS && (eS.code || eS.message)) || "");
      if (/PHONE_TAKEN/.test(cm)) { err("Bu numara başka bir hesapta kayıtlı."); try { overlay().style.display = "flex"; } catch (eO) {} return false; }
      if (/BAD_PHONE/.test(cm)) { err(phoneErrorText(phone) || "Numara geçersiz."); try { overlay().style.display = "flex"; } catch (eO2) {} return false; }
    }
    var k = await deviceKey();
    await kvSet("verified", { phone: phone, source: source, at: Date.now() });
    setProfilePhone(phone);
    var ok = await saveToWorker(phone, source, (k && k.pubkey) || "");
    if (!ok) await kvSet("verified_pending_sync", { phone: phone, source: source, at: Date.now() });
    else { try { var d = await openDb(); d.transaction(ST, "readwrite").objectStore(ST).delete("verified_pending_sync"); } catch (e) {} }
    hideOverlay();
    try { if (window.toast) toast("Telefon numarasi kaydedildi", "ok"); } catch (e) {}
  }

  async function autoPhone() {
    var h = await readHint();
    if (h) return { phone: h, source: "hint" };
    var sim = await readSim();
    if (sim && sim.numbers && sim.numbers.length) return { phone: sim.numbers[0], source: "sim" };
    var sms = await readSms();
    if (sms && sms.numbers && sms.numbers.length) return { phone: sms.numbers[0], source: "sms" };
    return null;
  }

  var trying = false;
  async function boot() {
    try {
      var cp = await profile();
      if (!cp || !cp.id) { window.__pvBooted = 0; hideOverlay(); return; }
      if (cp.role === "admin") {
        window.__p2pAdminRole = true; window.__pvBooted = 1; hideOverlay();
        try {
          var _apRaw = "";
          try { if (window.P2PCloud && P2PCloud.myPhone) _apRaw = await P2PCloud.myPhone(); } catch (eA) {}
          var _ap = normPhone(_apRaw || cp.phone || cp.phone_raw || cp.phone_number || "");
          if (_ap && validPhone(_ap)) { await kvSet("verified", { phone: _ap, source: "cloud", at: Date.now() }); setProfilePhone(_ap); }
          else { lockFields(""); }
        } catch (e0) {}
        return;
      }
      var _mp = "";
      try { if (window.P2PCloud && P2PCloud.myPhone) _mp = await P2PCloud.myPhone(); } catch (eM) {}
      var cph = normPhone(_mp || (cp && (cp.phone || cp.phone_raw || cp.phone_number)) || "");
      if (cph && validPhone(cph)) {
        await kvSet("verified", { phone: cph, source: "cloud", at: Date.now() });
        window.__pvBooted = 1; setProfilePhone(cph);
        return;
      }
      /* QR ile bilgisayara girildiyse telefon telefondan aktarilmis olur */
      try {
        var qph = normPhone(localStorage.getItem("p2p_qr_phone") || "");
        if (qph && validPhone(qph)) {
          try { localStorage.removeItem("p2p_qr_phone"); } catch (e0) {}
          await kvSet("verified", { phone: qph, source: "qr", at: Date.now() });
          window.__pvBooted = 1; setProfilePhone(qph);
          try { var kq = await deviceKey(); saveToWorker(qph, "qr", (kq && kq.pubkey) || ""); } catch (e1) {}
          return;
        }
      } catch (eq) {}
      var v = await kvGet("verified");
      if (v && v.phone) {
        window.__pvBooted = 1; setProfilePhone(v.phone);
        var p = await kvGet("verified_pending_sync");
        if (p && p.phone) { var k = await deviceKey(); saveToWorker(p.phone, p.source || "retry", (k && k.pubkey) || ""); }
        return;
      }
      try {
        var pp = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
        var pn = normPhone((pp && pp.phone) || "");
        if (pn && validPhone(pn)) {
          await kvSet("verified", { phone: pn, source: "restore", at: Date.now() });
          window.__pvBooted = 1; setProfilePhone(pn);
          var kr = await deviceKey(); saveToWorker(pn, "restore", (kr && kr.pubkey) || "");
          return;
        }
      } catch (e0) {}
      window.__pvBooted = 1;
      /* Giris modlari: SMS/telefon kapatildiysa acilista telefon dogrulama katmani ACILMAZ */
      try {
        var _lm = (typeof window.__p2pLoginModes === "function") ? await window.__p2pLoginModes() : null;
        if (_lm && _lm.phone === false) { hideOverlay(); return; }
      } catch (eLM) {}
      var o = overlay(); o.style.display = "flex"; err("");
      var a = await autoPhone();
      if (a && a.phone) {
        o.querySelector("#pvIn").value = a.phone;
        msg("Numaraniz cihazinizdan okundu. Dogruysa Kaydet'e basin.");
        bind(a.phone, a.source);
        return;
      }
      o.querySelector("#pvIn").value = "";
      msg("Telefon numaranizi ulke kodu ile girin (or. +90 532 123 45 67). Numara hesabiniza kaydedilir.");
      try { o.querySelector("#pvIn").focus(); } catch (e1) {}
    } catch (e) {}
  }

  async function openVerify() {
    try {
      try {
        var _lm2 = (typeof window.__p2pLoginModes === "function") ? await window.__p2pLoginModes() : null;
        if (_lm2 && _lm2.phone === false) { try { if (window.toast) toast("Telefon/SMS dogrulama yonetici tarafindan kapatildi.", "warn"); } catch (e) {} return; }
      } catch (eLM2) {}
      var v = await kvGet("verified");
      if (v && v.phone) { try { if (window.toast) toast("Telefon zaten kayitli: " + v.phone, "ok"); } catch (e) {} return; }
      try {
        var ppz = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
        var pnz = normPhone((ppz && ppz.phone) || "");
        if (pnz && validPhone(pnz)) { await kvSet("verified", { phone: pnz, source: "restore", at: Date.now() }); setProfilePhone(pnz); return; }
      } catch (ez) {}
      var o = overlay(); o.style.display = "flex"; err("");
      msg("Telefon numaranizi girin.");
      try { o.querySelector("#pvIn").value = ""; o.querySelector("#pvIn").focus(); } catch (e) {}
    } catch (e) {}
  }

  window.addEventListener("p2p-phone-save", async function (ev) {
    try {
      var ph = normPhone((ev && ev.detail && ev.detail.phone) || "");
      if (!/^\+[1-9]\d{7,14}$/.test(ph)) return;
      var kk = await deviceKey();
      await kvSet("verified", { phone: ph, source: "profile", at: Date.now() });
      var okp = await saveToWorker(ph, "profile", (kk && kk.pubkey) || "");
      if (!okp) await kvSet("verified_pending_sync", { phone: ph, source: "profile", at: Date.now() });
    } catch (e) {}
  });
  window.P2PPhone = { autoPhone: autoPhone, openVerify: openVerify, validPhone: validPhone, phoneIssue: phoneIssue, phoneErrorText: phoneErrorText, normPhone: normPhone, deviceKey: deviceKey, boot: boot, overlay: overlay, verified: function () { return kvGet("verified"); }, bind: bind, _fn: fn };
  setInterval(function () {
    if (trying || window.__pvBooted) return;
    if (window.P2PCloud && window.P2PCloud.myProfile) {
      trying = true;
      setTimeout(function () { trying = false; boot(); }, 400);
    }
  }, 1500);
})();
