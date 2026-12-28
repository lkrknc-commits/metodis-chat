/* ==========================================================
   Bildirim testi v6 — AYIRT EDICI TEST
   Iki kanal, her basista yeni kimlik:
     kanal A: ses alani YOK  -> Android varsayilan tonu calar
     kanal B: sound ping.wav -> bizim dosya
   Ayrica Web Audio bip: hoparlor + media sesi kontrolu
   Boylece "sorun telefon mu, dosya mi" tek basista belli olur.
   ========================================================== */
(function () {
  "use strict";
  var SES = "ping.wav";
  var P_SES = "sesping";
  var P_SYS = "sessys";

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

  function out() { return document.getElementById("notifOut"); }
  function show(lines) {
    var b = out();
    if (!b) { try { alert(lines.join("\n")); } catch (e) {} return; }
    b.style.display = "block";
    b.textContent = lines.join("\n");
  }

  /* --- 1) Hoparlor testi: Web Audio bip --- */
  function bip(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return "yok";
      var ctx = new AC();
      var t0 = ctx.currentTime;
      var freqs = kind === "ping" ? [880, 1320] : [660, 990];
      freqs.forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0 + i * 0.18); o.stop(t0 + i * 0.18 + 0.17);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) {} }, 1200);
      return "caldi";
    } catch (e) { return "HATA " + (e && e.message ? e.message : e); }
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

  function nid() { return (Math.floor(Date.now() / 1000) % 150000) + 500 + Math.floor(Math.random() * 400); }

  function sesBilgi(ch) {
    if (!ch) return "(kanal okunamadi)";
    var s = ch.sound;
    if (s === null || s === undefined || s === "") s = "YOK (varsayilan ton)";
    return "importance=" + ch.importance + " sesBolumu=" + s + " titresim=" + ch.vibrate;
  }

  async function test() {
    var L = diag();
    if (typeof (cap() || {}).nativePromise !== "function") {
      L.push("SONUC: nativePromise yok"); show(L); return;
    }

    L.push("A) hoparlor bip: " + bip("test"));
    show(L);

    var perm = null;
    try {
      perm = await call("LocalNotifications", "checkPermissions", {});
      L.push("izin: " + JSON.stringify(perm));
    } catch (e) { L.push("izin HATA: " + (e && e.message ? e.message : e)); }
    if (!perm || perm.display !== "granted") {
      try { L.push("izin iste: " + JSON.stringify(await call("LocalNotifications", "requestPermissions", {}))); }
      catch (e) { L.push("izin iste HATA: " + (e && e.message ? e.message : e)); }
    }

    var sfx = String(Date.now()).slice(-6);
    var CH_SES = P_SES + sfx, CH_SYS = P_SYS + sfx;

    /* eski test kanallarini temizle */
    try {
      var eski = await call("LocalNotifications", "listChannels", {});
      var el = (eski && eski.channels) || [];
      for (var i = 0; i < el.length; i++) {
        var cid = el[i].id || "";
        if (cid.indexOf(P_SES) === 0 || cid.indexOf(P_SYS) === 0 ) {
          try { await call("LocalNotifications", "deleteChannel", { id: cid }); } catch (e) {}
        }
      }
      L.push("eski kanallar temizlendi");
    } catch (e) { L.push("temizlik HATA: " + (e && e.message ? e.message : e)); }

    /* kanal A: ses alani YOK -> sistem varsayilan tonu */
    try {
      await call("LocalNotifications", "createChannel", {
        id: CH_SYS, name: "A: sistem sesi", description: "varsayilan ton",
        importance: 4, visibility: 1, vibration: true, lights: true
      });
      L.push("kanal A kuruldu (ses alani yok)");
    } catch (e) { L.push("kanal A HATA: " + (e && e.message ? e.message : e)); }

    /* kanal B: ping.wav */
    try {
      await call("LocalNotifications", "createChannel", {
        id: CH_SES, name: "B: ping.wav", description: "ozel ses dosyasi",
        importance: 4, visibility: 1, sound: SES, vibration: true, lights: true
      });
      L.push("kanal B kuruldu (ses: " + SES + ")");
    } catch (e) { L.push("kanal B HATA: " + (e && e.message ? e.message : e)); }

    /* kanallari geri oku */
    try {
      var chs = await call("LocalNotifications", "listChannels", {});
      var ls = (chs && chs.channels) || [];
      for (var k = 0; k < ls.length; k++) {
        if (ls[k].id === CH_SYS) L.push("A ayar: " + sesBilgi(ls[k]));
        if (ls[k].id === CH_SES) L.push("B ayar: " + sesBilgi(ls[k]));
      }
    } catch (e) { L.push("okuma HATA: " + (e && e.message ? e.message : e)); }

    /* bildirim 1: sistem sesi */
    var id1 = nid();
    try {
      await call("LocalNotifications", "schedule", {
        notifications: [{ id: id1, title: "1) Sistem sesi", body: "Android varsayilan tonu", channelId: CH_SYS, autoCancel: true }]
      });
      L.push("bildirim 1 gonderildi (sistem tonu)");
    } catch (e) { L.push("bildirim 1 HATA: " + (e && e.message ? e.message : e)); }
    show(L);

    /* bildirim 2: ping.wav — 5 sn sonra */
    await new Promise(function (r) { setTimeout(r, 5000); });
    var id2 = nid();
    try {
      await call("LocalNotifications", "schedule", {
        notifications: [{ id: id2, title: "2) ping.wav", body: "ozel ses dosyasi", channelId: CH_SES, autoCancel: true }]
      });
      L.push("bildirim 2 gonderildi (ping.wav)");
    } catch (e) { L.push("bildirim 2 HATA: " + (e && e.message ? e.message : e)); }

    try { await call("Badge", "set", { count: 3 }); L.push("rozet: 3"); }
    catch (e) { L.push("rozet HATA: " + (e && e.message ? e.message : e)); }

    L.push("");
    L.push("A duyuldu / B duyuldu ?");
    show(L);
  }

  function install() {
    return true; /* test/teshis satiri Guvenlik menusunden kaldirildi */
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
      '<pre id="notifOut" style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.45;margin:8px 0 0;padding:8px;border-radius:8px;background:rgba(0,0,0,.35);color:#9ef;max-height:46vh;overflow:auto"></pre>';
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
