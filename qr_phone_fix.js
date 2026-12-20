/* Metodis - QR / profil telefonu zaten kayitli ise telefon dogrulama ekrani tekrar sorulmaz.
   Kok neden: myProfile() phone sutununu dondurmuyor (yalniz phone_masked) ve QR ile gelen
   numara eski bicimde (orn. 0532... / 90532...) olabiliyordu; kati normPhone bunu gecersiz sayip
   dogrulama ekranini aciyordu. Bu betik bilinen numarayi +90... bicimine cevirir, IndexedDB'deki
   "verified" kaydina yazar ve acilmis dogrulama ekranini kendiliginden kaydeder. */
(function () {
  "use strict";
  if (window.__qrPhoneFix) return; window.__qrPhoneFix = 1;
  var DB = "p2p_phone_db", ST = "kv";
  var busy = false, lastTry = 0, triedPhone = "";

  function clean(s) { return String(s || "").trim().replace(/[\s\-().]/g, ""); }
  function lenient(raw) {
    var s = clean(raw); if (!s) return "";
    if (s.indexOf("00") === 0) s = "+" + s.slice(2);
    if (s.charAt(0) !== "+") {
      var d = s.replace(/\D/g, "");
      if (/^0\d{10}$/.test(d)) s = "+90" + d.slice(1);        /* 05321234567 -> +905321234567 */
      else if (/^90\d{10}$/.test(d)) s = "+" + d;             /* 905321234567  -> +905321234567 */
      else if (/^5\d{9}$/.test(d)) s = "+90" + d;             /* 5321234567    -> +905321234567 */
      else if (/^[1-9]\d{9,14}$/.test(d)) s = "+" + d;        /* ulke kodlu yazilmis */
      else return "";
    }
    s = "+" + s.slice(1).replace(/\D/g, "");
    if (!/^\+[1-9]\d{9,14}$/.test(s)) return "";
    try {
      if (window.P2PPhone && window.P2PPhone.validPhone && !window.P2PPhone.validPhone(s)) return "";
    } catch (e) {}
    return s;
  }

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

  function ls(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function profileLs() { try { return JSON.parse(ls("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }

  function syncPhone() {
    var q = lenient(ls("p2p_qr_phone"));
    if (q) return q;
    var p = profileLs();
    var keys = ["phone", "phone_raw", "phone_number", "phone_e164", "tel"];
    for (var i = 0; i < keys.length; i++) { var v = lenient(p[keys[i]]); if (v) return v; }
    return "";
  }

  async function applyPhone(phone) {
    if (!phone) return;
    try {
      if (ls("p2p_qr_phone") !== phone) localStorage.setItem("p2p_qr_phone", phone);
      var p = profileLs();
      if (p.phone !== phone) { p.phone = phone; localStorage.setItem("p2p_profile_v2", JSON.stringify(p)); }
    } catch (e) {}
    try {
      var v = await kvGet("verified");
      if (!v || v.phone !== phone) await kvSet("verified", { phone: phone, source: "qr", at: Date.now() });
    } catch (e) {}
    window.__qrPhoneFixed = phone;
  }

  function overlayVisible() {
    try { var o = document.getElementById("pvOverlay"); return !!(o && o.style.display !== "none" && o.offsetParent !== null); } catch (e) { return false; }
  }

  async function check() {
    if (busy) return;
    var phone = syncPhone();
    if (!phone) {
      try { var v = await kvGet("verified"); phone = lenient(v && v.phone); } catch (e) {}
    }
    if (!phone) return;
    await applyPhone(phone);
    if (overlayVisible() && window.P2PPhone && window.P2PPhone.bind) {
      var now = Date.now();
      if (triedPhone === phone && now - lastTry < 4000) return;
      triedPhone = phone; lastTry = now; busy = true;
      try { await window.P2PPhone.bind(phone, "qr"); } catch (e) {}
      busy = false;
    }
  }

  check();
  setInterval(check, 700);
  window.addEventListener("p2p-phone-set", function () { setTimeout(check, 50); });
})();
