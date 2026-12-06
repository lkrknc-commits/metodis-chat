/* ==========================================================
   Modul: Bildirim testi + teshis  (v5 — gercek ses dosyasi)
   Neden v5:
   Capacitor belgesi: "If the sound is not provided, or the
   sound file is not found no sound will be used."
   -> channel sound degeri res/raw icindeki GERCEK dosya adi olmali.
   v4'te "default" yazmistik; res/raw'da "default" dosyasi yok,
   bu yuzden kanal sessiz kuruldu.
   Artik: ping.wav  (APK icine res/raw/ping.wav olarak giriyor)
   ========================================================== */
(function () {
  "use strict";
  var CH = "metodis_msgs_v3";
  var SES = "ping.wav";
  var ESKI = ["metodis_msgs", "metodis_msgs_v2", "metodis_msgs_v3"];

  function cap() { return window.Capacitor || null; }

  function call(plugin, method, opts) {
    var C = cap();
    if (!C) return Promise.reject(new Error("kopru yok"));
    try {
      if (C.Plugins && C.Plugins[plugin] && typeof C.Plugins[plugin][method] === "function") {
        return Promise.resolve(C.Plugins[plugin][method](opts || {}));
      }
    } catch (e) {}
    if (typeof C.nativePromise === "function") {
      return new Promise(function (res, rej) {
        try {
          var p = C.nativePromise(plugin, method, opts || {});
          if (p && typeof p.then === "function") p.then(res, rej); else res(p);
        } catch (e) { rej(e); }
      });
    }
    return Promise.reject(new Error("nativePromise yok"));
  }

  function short(v) {
    try {
      var s = JSON.stringify(v);
      if (!s) return String(v);
      return s.length > 300 ? s.slice(0, 300) + "..." : s;
    } catch (e) { return String(v); }
  }

  function out() { return document.getElementById("notifOut"); }
  function show(lines) {
    var b = out();
    if (!b) { try { alert(lines.join("\n")); } catch (e) {} return; }
    b.style.display = "block";
    b.textContent = lines.join("\n");
  }

  function diag() {
    var L = [], C = cap();
    L.push("Capacitor: " + (typeof C));
    if (C) {
      try { L.push("platform: " + (C.getPlatform ? C.getPlatform() : "?")); } catch (e) {}
      try { L.push("native: " + (C.isNativePlatform ? C.isNativePlatform() : "?")); } catch (e) {}
      L.push("nativePromise: " + (typeof C.nativePromise));
      L.push("plugins: " + (Object.keys(C.Plugins || {}).join(", ") || "(bos)"));
    } else { L.push("-> kopru yok"); }
    show(L);
    return L;
  }

  async function test() {
    var L = diag();
    if (typeof (cap() || {}).nativePromise !== "function") {
      L.push("SONUC: nativePromise yok, bildirim gonderilemez");
      show(L); return;
    }

    var perm = null;
    try {
      perm = await call("LocalNotifications", "checkPermissions", {});
      L.push("check: " + short(perm));
    } catch (e) { L.push("check HATA: " + (e && e.message ? e.message : e)); }

    if (!perm || perm.display !== "granted") {
      try {
        var rp = await call("LocalNotifications", "requestPermissions", {});
        L.push("request: " + short(rp));
      } catch (e) { L.push("request HATA: " + (e && e.message ? e.message : e)); }
    }

    for (var i = 0; i < ESKI.length; i++) {
      try { await call("LocalNotifications", "deleteChannel", { id: ESKI[i] }); } catch (e) {}
    }
    L.push("eski kanallar silindi");

    // Gercek ses dosyasi: res/raw/ping.wav
    try {
      await call("LocalNotifications", "createChannel", {
        id: CH,
        name: "Metodis mesajlari",
        description: "Mesaj ve arama bildirimleri",
        importance: 4,
        visibility: 1,
        sound: SES,
        vibration: true,
        lights: true
      });
      L.push("kanal: " + CH + " (ses: " + SES + ")");
    } catch (e) { L.push("kanal HATA: " + (e && e.message ? e.message : e)); }

    try {
      var chs = await call("LocalNotifications", "listChannels", {});
      var list = (chs && chs.channels) || [];
      var mine = null;
      for (var k = 0; k < list.length; k++) { if (list[k].id === CH) mine = list[k]; }
      L.push("kanal ayari: " + (mine ? short(mine) : "(bulunamadi)"));
    } catch (e) { L.push("listChannels HATA: " + (e && e.message ? e.message : e)); }

    var nid = (Math.floor(Date.now() / 1000) % 200000) + 1000;
    try {
      await call("LocalNotifications", "schedule", {
        notifications: [{
          id: nid,
          title: "Metodis Chat",
          body: "Bildirim sesi calisiyor",
          channelId: CH,
          autoCancel: true
        }]
      });
      L.push("bildirim: gonderildi (id " + nid + ")");
    } catch (e) { L.push("bildirim HATA: " + (e && e.message ? e.message : e)); }

    try {
      await call("Badge", "set", { count: 3 });
      L.push("rozet: 3");
    } catch (e) { L.push("rozet HATA: " + (e && e.message ? e.message : e)); }

    show(L);
  }

  function install() {
    if (document.getElementById("notifTestRow")) return true;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return false;
    var d = document.createElement("div");
    d.id = "notifTestRow";
    d.className = "notify-block";
    d.innerHTML =
      '<div class="row-between"><span class="label-mini">Bildirim ve ses testi</span>' +
      '<span><button class="btn ghost" id="notifTestBtn" type="button">Test et</button> ' +
      '<button class="btn ghost" id="notifDiagBtn" type="button">Teshis</button></span></div>' +
      '<pre id="notifOut" style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.45;margin:8px 0 0;padding:8px;border-radius:8px;background:rgba(0,0,0,.35);color:#9ef;max-height:42vh;overflow:auto"></pre>';
    tab.appendChild(d);
    var b1 = document.getElementById("notifTestBtn"), b2 = document.getElementById("notifDiagBtn");
    if (b1) b1.addEventListener("click", function (e) { e.preventDefault(); test(); });
    if (b2) b2.addEventListener("click", function (e) { e.preventDefault(); diag(); });
    return true;
  }

  var tries = 0;
  var t = setInterval(function () { tries++; if (install() || tries >= 20) clearInterval(t); }, 700);
  window.P2PNotifTest = test;
  window.P2PNotifDiag = diag;
  if (document.readyState !== "loading") install();
})();
