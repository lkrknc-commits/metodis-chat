/* Metodis P2P - MODUL 1: QR tabanli telefon dogrulama (SIM / Phone Number Hint)
   Mevcut akisi bozmaz; bagimsiz calisir. Admin hesaplari muaf. */
(function () {
  "use strict";
  if (window.P2PPhone) return;
  var CFG = window.P2P_CONFIG || {};
  var SB = (CFG.url || "https://uvzopmkttkcrtdlrkhmw.supabase.co").replace(/\/$/, "");
  var ANON = CFG.anonKey || "";
  var DB = "p2p_phone_db", ST = "kv";

  /* MODUL 4: normal kullanicilar icin onay kapisi kapali */
  window.__p2pNeedsApproval = function () { return false; };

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

  function normPhone(raw) {
    var s = String(raw || "").replace(/[\s\-().]/g, "");
    if (!s) return "";
    if (s.charAt(0) === "+") return "+" + s.slice(1).replace(/\D/g, "");
    s = s.replace(/\D/g, "");
    if (s.indexOf("00") === 0) return "+" + s.slice(2);
    if (s.charAt(0) === "0") return "+90" + s.slice(1);
    if (s.length === 10 && s.charAt(0) === "5") return "+90" + s;
    if (s.indexOf("90") === 0 && s.length === 12) return "+" + s;
    return "+" + s;
  }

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
      '<input id="pvIn" inputmode="tel" placeholder="+90 5xx xxx xx xx" style="width:100%;padding:11px;border-radius:10px;border:1px solid #2b3b57;background:#0e1626;color:#fff;box-sizing:border-box;font-size:16px">' +
      '<button id="pvSave" style="margin-top:10px;width:100%;padding:12px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600;font-size:15px">Kaydet</button>' +
      '<button id="pvAuto" style="margin-top:8px;width:100%;padding:11px;border:1px solid #2b3b57;border-radius:10px;background:#0e1626;color:#e6edf7;font-size:14px">Numarayi cihazdan oku</button>' +
      '<p id="pvErr" style="color:#f87171;font-size:13px;margin:10px 0 0"></p></div>';
    document.body.appendChild(ov);
    ov.querySelector("#pvSave").onclick = function () {
      var v = normPhone(ov.querySelector("#pvIn").value);
      if (!/^\+[1-9]\d{7,14}$/.test(v)) { err("Gecerli bir numara girin (or. +90 5xx xxx xx xx)."); return; }
      bind(v, "manual");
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
    ["profPhone", "onboardPhone"].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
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
    err(""); msg("Kaydediliyor...");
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
      if (cp.role === "admin") { window.__pvBooted = 1; hideOverlay(); return; }
      var cph = normPhone((cp && (cp.phone || cp.phone_raw || cp.phone_number)) || "");
      if (cph && /^\+[1-9]\d{7,14}$/.test(cph)) {
        await kvSet("verified", { phone: cph, source: "cloud", at: Date.now() });
        window.__pvBooted = 1; setProfilePhone(cph);
        return;
      }
      /* QR ile bilgisayara girildiyse telefon telefondan aktarilmis olur */
      try {
        var qph = normPhone(localStorage.getItem("p2p_qr_phone") || "");
        if (qph && /^\+[1-9]\d{7,14}$/.test(qph)) {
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
        if (pn && /^\+[1-9]\d{7,14}$/.test(pn)) {
          await kvSet("verified", { phone: pn, source: "restore", at: Date.now() });
          window.__pvBooted = 1; setProfilePhone(pn);
          var kr = await deviceKey(); saveToWorker(pn, "restore", (kr && kr.pubkey) || "");
          return;
        }
      } catch (e0) {}
      window.__pvBooted = 1;
      var o = overlay(); o.style.display = "flex"; err("");
      var a = await autoPhone();
      if (a && a.phone) {
        o.querySelector("#pvIn").value = a.phone;
        msg("Numaraniz cihazinizdan okundu. Dogruysa Kaydet'e basin.");
        bind(a.phone, a.source);
        return;
      }
      o.querySelector("#pvIn").value = "";
      msg("Telefon numaranizi girin. Numara hesabiniza kaydedilir.");
      try { o.querySelector("#pvIn").focus(); } catch (e1) {}
    } catch (e) {}
  }

  async function openVerify() {
    try {
      var v = await kvGet("verified");
      if (v && v.phone) { try { if (window.toast) toast("Telefon zaten kayitli: " + v.phone, "ok"); } catch (e) {} return; }
      try {
        var ppz = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
        var pnz = normPhone((ppz && ppz.phone) || "");
        if (pnz && /^\+[1-9]\d{7,14}$/.test(pnz)) { await kvSet("verified", { phone: pnz, source: "restore", at: Date.now() }); setProfilePhone(pnz); return; }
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
  window.P2PPhone = { openVerify: openVerify, normPhone: normPhone, deviceKey: deviceKey, boot: boot, overlay: overlay, verified: function () { return kvGet("verified"); }, bind: bind, _fn: fn };
  setInterval(function () {
    if (trying || window.__pvBooted) return;
    if (window.P2PCloud && window.P2PCloud.myProfile) {
      trying = true;
      setTimeout(function () { trying = false; boot(); }, 400);
    }
  }, 1500);
})();
