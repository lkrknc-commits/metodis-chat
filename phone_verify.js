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

  async function readSim() {
    var p = capPlugin(); if (!p || !p.getSimNumbers) return { numbers: [], note: "native_yok" };
    try {
      var r = await p.getSimNumbers();
      var arr = (r && r.numbers) || [];
      var out = []; arr.forEach(function (x) { var n = normPhone(typeof x === "string" ? x : (x && x.number) || ""); if (n && n.length > 6 && out.indexOf(n) < 0) out.push(n); });
      return { numbers: out };
    } catch (e) { return { numbers: [], note: String((e && e.message) || e) }; }
  }
  async function readHint() {
    var p = capPlugin(); if (!p || !p.getPhoneNumberHint) return "";
    try { var r = await p.getPhoneNumberHint(); var n = normPhone((r && r.number) || ""); return n.length > 6 ? n : ""; } catch (e) { return ""; }
  }

  function lockFields(phone) {
    ["profPhone", "onboardPhone"].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      el.readOnly = true; el.setAttribute("readonly", "readonly"); el.setAttribute("disabled", "disabled");
      if (phone) el.value = phone;
      el.title = "Telefon numarasi dogrulandi ve kilitlendi";
    });
  }

  function setProfilePhone(phone) {
    try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); p.phone = phone; localStorage.setItem("p2p_profile_v2", JSON.stringify(p)); } catch (e) {}
    lockFields(phone);
  }

  /* ---------- Arayuz ---------- */
  var ov = null, scanning = null;
  function overlay() {
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "pvOverlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:99990;background:#0b1220;color:#e6edf7;display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto";
    ov.innerHTML = '<div style="max-width:420px;width:100%;background:#131c2e;border:1px solid #233149;border-radius:14px;padding:18px">' +
      '<h2 style="margin:0 0 6px;font-size:18px">Telefon dogrulama</h2>' +
      '<p id="pvMsg" style="margin:0 0 12px;font-size:14px;line-height:1.5">Telefon dogrulamasi icin QR kod gerekli. Bilgisayarda (veya baska bir cihazda) sitedeki <b>qr.html</b> sayfasini ayni hesapla acin, ekrandaki QR kodu asagidaki dugmeyle okutun.</p>' +
      '<div id="pvStep1"><button id="pvScanBtn" style="width:100%;padding:12px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600;font-size:15px">QR Kodu Okut</button></div>' +
      '<div id="pvCam" style="display:none;margin-top:10px"><video id="pvVideo" playsinline muted style="width:100%;border-radius:10px;background:#000"></video><button id="pvRetry" style="margin-top:8px;width:100%;padding:10px;border:0;border-radius:10px;background:#334155;color:#fff">Tekrar Dene</button></div>' +
      '<div id="pvSim" style="display:none;margin-top:10px"></div>' +
      '<div id="pvManual" style="display:none;margin-top:10px"><p style="font-size:12px;color:#fbbf24;margin:0 0 6px">Numara otomatik alinamadi. Elle girilen numara SIM dogrulamasi degildir.</p><input id="pvManualIn" inputmode="tel" placeholder="+90 5xx xxx xx xx" style="width:100%;padding:10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff;box-sizing:border-box"><button id="pvManualBtn" style="margin-top:8px;width:100%;padding:10px;border:0;border-radius:10px;background:#0f7b4f;color:#fff">Kaydet</button></div>' +
      '<p id="pvErr" style="color:#f87171;font-size:13px;margin:10px 0 0"></p></div>';
    document.body.appendChild(ov);
    ov.querySelector("#pvScanBtn").onclick = function () { startScanUi(); };
    ov.querySelector("#pvRetry").onclick = function () { startScanUi(); };
    ov.querySelector("#pvManualBtn").onclick = function () { var v = normPhone(ov.querySelector("#pvManualIn").value); if (v.length < 8) { err("Gecerli bir numara girin."); return; } bind(v, "manual"); };
    return ov;
  }
  function err(t) { try { overlay().querySelector("#pvErr").textContent = t || ""; } catch (e) {} }
  function msg(t) { try { overlay().querySelector("#pvMsg").textContent = t; } catch (e) {} }
  function show(id, on) { try { overlay().querySelector(id).style.display = on ? "block" : "none"; } catch (e) {} }
  function hideOverlay() { if (ov) { ov.style.display = "none"; } if (scanning) { try { scanning(); } catch (e) {} scanning = null; } }

  async function startScanUi() {
    err(""); ov.style.display = "flex"; show("#pvCam", true); show("#pvStep1", false);
    var video = ov.querySelector("#pvVideo");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { err("Bu cihazda kamera erisimi yok."); return; }
    if (scanning) { try { scanning(); } catch (e) {} scanning = null; }
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.srcObject = stream; try { await video.play(); } catch (e) {}
      var stopped = false;
      scanning = function () { stopped = true; try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} };
      var det = null; try { if (window.BarcodeDetector) det = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) {}
      var cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
      async function tick() {
        if (stopped) return;
        try {
          var txt = "";
          if (det) { var codes = await det.detect(video); if (codes && codes.length) txt = codes[0].rawValue || ""; }
          else if (video.videoWidth && window.jsQR) { cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0, cv.width, cv.height); var im = cx.getImageData(0, 0, cv.width, cv.height); var r = window.jsQR(im.data, im.width, im.height); if (r) txt = r.data || ""; }
          if (txt) { var t = null; try { t = JSON.parse(txt); } catch (e) {} if (!t || !t.nonce) { err("QR okunamadi, tekrar deneyin."); } else { stopped = true; try { scanning(); } catch (e) {} scanning = null; await onQr(t); return; } }
        } catch (e) {}
        setTimeout(tick, 250);
      }
      tick();
    } catch (e) { err("Kamera izni verilmedi veya kamera acilamadi."); }
  }

  async function onQr(t) {
    show("#pvCam", false);
    msg("QR dogrulaniyor...");
    var k = await deviceKey();
    var r = await fn("verify_scan", { token: t });
    if (!r || !r.ok) { err(r && r.error === "expired" ? "QR kodun suresi doldu. Yeni QR okutun." : (r && r.error === "used" ? "Bu QR daha once kullanildi." : "QR dogrulanamadi (" + ((r && r.error) || "hata") + ").")); show("#pvStep1", true); return; }
    await askPhone(t, k);
  }

  async function askPhone(t, k) {
    msg("Telefon numarasi okunuyor...");
    var sim = await readSim();
    if (sim.numbers.length === 1) { return bind(sim.numbers[0], "sim", t, k); }
    if (sim.numbers.length > 1) {
      err(""); msg("SIM numarasi secin.");
      var box = ov.querySelector("#pvSim"); box.style.display = "block"; box.innerHTML = "";
      sim.numbers.forEach(function (n) { var b = document.createElement("button"); b.textContent = n; b.style.cssText = "width:100%;margin:4px 0;padding:10px;border:0;border-radius:10px;background:#1d4ed8;color:#fff"; b.onclick = function () { box.style.display = "none"; bind(n, "sim", t, k); }; box.appendChild(b); });
      return;
    }
    var h = await readHint();
    if (h) { return bind(h, "hint", t, k); }
    msg("Numara otomatik alinamadi.");
    show("#pvManual", true);
  }

  async function bind(phone, source, t, k) {
    err(""); msg("Numara kaydediliyor...");
    if (!k) k = await deviceKey();
    var r = await fn("bind_phone", { phone: phone, pubkey: (k && k.pubkey) || "", token: t || null });
    if (!r || !r.ok) { err("Numara kaydedilemedi: " + ((r && r.error) || "hata")); show("#pvManual", false); show("#pvStep1", true); return; }
    await kvSet("verified", { phone: phone, source: source, at: Date.now() });
    setProfilePhone(phone);
    hideOverlay();
    try { if (window.toast) toast("Telefon dogrulandi", "ok"); } catch (e) {}
  }

  async function boot() {
    try {
      var cp = await profile();
      if (!cp || !cp.id) { window.__pvBooted = 0; hideOverlay(); return; }
      if (cp.role === "admin") { window.__pvBooted = 1; hideOverlay(); return; }
      var v = await kvGet("verified");
      if (v && v.phone) { window.__pvBooted = 1; lockFields(v.phone); return; }
      try {
        var pp = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
        var pn = normPhone((pp && pp.phone) || "");
        if (pn && /^\+[1-9]\d{7,14}$/.test(pn)) {
          await kvSet("verified", { phone: pn, source: "restore", at: Date.now() });
          window.__pvBooted = 1; lockFields(pn); return;
        }
      } catch (e0) {}
      var o = overlay(); o.style.display = "flex"; show("#pvStep1", true); show("#pvCam", false); show("#pvManual", false);
      window.__pvBooted = 1;
    } catch (e) {}
  }

  /* Profil penceresi acildiginda telefon alanini kilitle */
  try {
    var mo = new MutationObserver(function () { kvGet("verified").then(function (v) { if (v && v.phone) lockFields(v.phone); }); });
    document.addEventListener("DOMContentLoaded", function () { try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {} });
  } catch (e) {}

  /* ---------- Ana sayfa: "QR ile dogrula" dugmesi ---------- */
  var QR_ICO = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="currentColor"><path d="M3 3h8v8H3V3zm2 2v4h4V5H5zm8-2h8v8h-8V3zm2 2v4h4V5h-4zM3 13h8v8H3v-8zm2 2v4h4v-4H5zm8-2h2v2h-2v-2zm2 2h2v2h-2v-2zm2-2h2v2h-2v-2zm-1 2h2v2h-2v-2zm1 2h2v2h-2v-2zm-4 2h2v2h-2v-2zm4 0h2v2h-2v-2z"/></svg>';
  async function openVerify() {
    try {
      var v = await kvGet("verified");
      if (v && v.phone) { try { if (window.toast) toast("Telefon zaten dogrulandi", "ok"); } catch (e) {} return; }
      var cp = await profile();
      if (cp && cp.role === "admin") { try { if (window.toast) toast("Admin hesabi dogrulamadan muaf", "ok"); } catch (e) {} return; }
      var o = overlay(); o.style.display = "flex";
      show("#pvStep1", true); show("#pvCam", false); show("#pvManual", false); show("#pvSim", false); err("");
      msg("Telefon dogrulamasi icin QR kod gerekli. Bilgisayarda (veya baska bir cihazda) sitedeki qr.html sayfasini ayni hesapla acin, ekrandaki QR kodu asagidaki dugmeyle okutun.");
    } catch (e) {}
  }
  function addQrButton() {
    if (document.getElementById("pvQrBtn")) return;
    var host = document.querySelector(".side-head .side-actions") || document.querySelector(".side-head");
    if (!host) return;
    var b = document.createElement("button");
    b.id = "pvQrBtn"; b.className = "icon-btn"; b.title = "QR ile dogrula"; b.setAttribute("aria-label", "QR ile dogrula");
    b.innerHTML = QR_ICO; b.style.cssText = "display:inline-flex;align-items:center;justify-content:center";
    b.onclick = openVerify;
    host.appendChild(b);
  }
  try { setInterval(addQrButton, 2000); document.addEventListener("DOMContentLoaded", addQrButton); } catch (e) {}

  window.P2PPhone = { openVerify: openVerify, normPhone: normPhone, deviceKey: deviceKey, boot: boot, overlay: overlay, verified: function () { return kvGet("verified"); }, bind: bind, _fn: fn };
  var __pvTrying = false;
  setInterval(function () {
    if (__pvTrying || window.__pvBooted) return;
    if (window.P2PCloud && window.P2PCloud.myProfile) {
      __pvTrying = true;
      setTimeout(function () { __pvTrying = false; boot(); }, 400);
    }
  }, 1500);
})();
