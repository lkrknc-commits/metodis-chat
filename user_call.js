/* ==========================================================
   Modul: Kullanici tarafi — yonetimden gelen SESLI ARAMA
   - adm_call:<benimId> kanalini dinler
   - Davet gelince zil calar + ustte "Cevapla" ekrani
   - Cevapla: admrtc_<...> kanalina katilir, 'hello' yollar,
     gelen teklifi yanitlar (offer/answer + ICE)
   ========================================================== */
(function () {
  "use strict";

  var ICE = (function () {
    var p = {};
    try { p = window.P2P_CONFIG || {}; } catch (e) {}
    var l = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" }
    ];
    if (p.turnUrl && p.turnUser && p.turnPass) {
      l.push({ urls: p.turnUrl, username: p.turnUser, credential: p.turnPass });
      if (p.turnUrl2) l.push({ urls: p.turnUrl2, username: p.turnUser, credential: p.turnPass });
    }
    return { iceServers: l, iceCandidatePoolSize: 4 };
  })();

  var C = null, UID = null, INVCH = null;
  var S = { pc: null, stream: null, ch: null, room: null, cand: [], ring: null, t0: 0, timer: null, muted: false };

  function cfg() { try { return window.P2P_CONFIG || {}; } catch (e) { return {}; } }
  function client() {
    try {
      if (window.P2PCloud && typeof window.P2PCloud.client === "function") {
        var c = window.P2PCloud.client();
        if (c) return c;
      }
    } catch (e) {}
    if (C) return C;
    var k = cfg();
    if (!k.url || !k.anonKey || !window.supabase) return null;
    C = window.supabase.createClient(k.url, k.anonKey);
    return C;
  }

  async function kimlik() {
    if (UID) return UID;
    var c = client();
    if (!c) return null;
    try {
      var r = await c.auth.getUser();
      UID = (r && r.data && r.data.user && r.data.user.id) || null;
    } catch (e) { UID = null; }
    return UID;
  }

  function el(id) { return document.getElementById(id); }

  /* ---------- zil sesi (WebAudio, dosya gerekmez) ---------- */
  function zilBasla() {
    if (S.ring) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var dur = true;
      function beep(f, t, d) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0, ctx.currentTime + t);
        g.gain.linearRampToValueAtTime(0.25, ctx.currentTime + t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + d);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + d + 0.05);
      }
      var loop = setInterval(function () {
        if (!dur) return;
        beep(880, 0, 0.35); beep(660, 0.45, 0.35);
      }, 1600);
      beep(880, 0, 0.35); beep(660, 0.45, 0.35);
      S.ring = { stop: function () { dur = false; clearInterval(loop); try { ctx.close(); } catch (e) {} } };
    } catch (e) { S.ring = null; }
    try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {}
  }
  function zilDur() { if (S.ring) { try { S.ring.stop(); } catch (e) {} S.ring = null; } try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {} }

  /* ---------- gelen arama ekrani ---------- */
  function gelenEkran(room) {
    var old = el("ucWrap"); if (old) old.remove();
    var d = document.createElement("div");
    d.id = "ucWrap";
    d.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(4,10,22,.88);display:flex;align-items:center;justify-content:center;padding:18px";
    d.innerHTML =
      '<div style="width:100%;max-width:340px;background:#0f1c33;border:1px solid #24395c;border-radius:16px;padding:22px;text-align:center;color:#e8f0ff">' +
      '<div style="font-size:12px;letter-spacing:.09em;color:#7f9bc4;text-transform:uppercase">Gelen Sesli Arama</div>' +
      '<div style="font-size:18px;font-weight:600;margin:12px 0 2px">Yönetim arıyor</div>' +
      '<div id="ucStatus" style="font-size:13px;color:#9fb6d6;min-height:18px">…</div>' +
      '<div id="ucTimer" style="font-size:24px;color:#25d366;margin:12px 0 16px">00:00</div>' +
      '<div style="display:flex;gap:10px;justify-content:center">' +
      '<button id="ucAccept" type="button" style="flex:1;padding:13px;border-radius:12px;border:0;background:#25d366;color:#04220f;font-weight:700">Cevapla</button>' +
      '<button id="ucDecline" type="button" style="flex:1;padding:13px;border-radius:12px;border:1px solid #3a2233;background:#2a1626;color:#ff8fa3">Reddet</button>' +
      '</div><button id="ucEnd" type="button" style="display:none;width:100%;margin-top:10px;padding:12px;border-radius:12px;border:0;background:#dc2626;color:#fff;font-weight:600">Bitir</button>' +
      '</div>';
    document.body.appendChild(d);
    el("ucAccept").onclick = function () { cevapla(room); };
    el("ucDecline").onclick = function () { reddet(room); };
    el("ucEnd").onclick = function () { kapat("Arama bitirildi"); };
  }

  function durum(t) { var e = el("ucStatus"); if (e) e.textContent = t; }

  function sureBasla() {
    if (S.timer) clearInterval(S.timer);
    S.t0 = Date.now();
    S.timer = setInterval(function () {
      var s = Math.floor((Date.now() - S.t0) / 1000);
      var e = el("ucTimer");
      if (e) e.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
    }, 1000);
  }

  function sesCal(stream) {
    var a = el("ucAudio");
    if (!a) {
      a = document.createElement("audio");
      a.id = "ucAudio"; a.autoplay = true; a.playsInline = true; a.style.display = "none";
      document.body.appendChild(a);
    }
    a.srcObject = stream;
    var p = a.play(); if (p && p.catch) p.catch(function () {});
  }

  function kapat(msg) {
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.pc) { try { S.pc.close(); } catch (e) {} S.pc = null; }
    if (S.stream) { try { S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.stream = null; }
    if (S.ch) { try { S.ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } }); } catch (e) {} try { client().removeChannel(S.ch); } catch (e) {} S.ch = null; }
    S.room = null; S.cand = [];
    var d = el("ucWrap");
    if (d) { durum(msg || "Kapandı"); setTimeout(function () { if (el("ucWrap")) el("ucWrap").remove(); }, 1200); }
  }

  async function reddet(room) {
    zilDur();
    var c = client();
    if (c) {
      try {
        var ch = c.channel(room, { config: { broadcast: { self: false } } });
        await ch.subscribe();
        ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } });
        setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 800);
      } catch (e) {}
    }
    kapat("Reddedildi");
  }

  function gonder(p) {
    if (!S.ch) return;
    try { S.ch.send({ type: "broadcast", event: "sig", payload: p }); } catch (e) {}
  }

  async function cevapla(room) {
    zilDur();
    var c = client();
    if (!c) { durum("Bağlantı yok"); return; }
    try {
      durum("Bağlanıyor…");
      S.room = room;
      S.ch = c.channel(room, { config: { broadcast: { self: false } } });
      S.ch.on("broadcast", { event: "sig" }, async function (m) {
        var p = m && m.payload; if (!p || !p.t) return;
        if (p.t === "offer") {
          try {
            S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
            S.pc = new RTCPeerConnection(ICE);
            S.stream.getTracks().forEach(function (t) { S.pc.addTrack(t, S.stream); });
            S.pc.onicecandidate = function (e) { if (e.candidate) gonder({ t: "ice", c: e.candidate }); };
            S.pc.ontrack = function (e) { sesCal(e.streams[0]); };
            S.pc.onconnectionstatechange = function () {
              if (!S.pc) return;
              if (S.pc.connectionState === "connected") { durum("Bağlandı"); sureBasla(); }
              if (S.pc.connectionState === "failed") kapat("Bağlantı kurulamadı");
            };
            await S.pc.setRemoteDescription(p.sdp);
            for (var i = 0; i < S.cand.length; i++) { try { await S.pc.addIceCandidate(S.cand[i]); } catch (e) {} }
            S.cand = [];
            var ans = await S.pc.createAnswer();
            await S.pc.setLocalDescription(ans);
            gonder({ t: "answer", sdp: S.pc.localDescription });
          } catch (e) { kapat("Mikrofon/bağlantı hatası: " + (e && e.message ? e.message : e)); }
          return;
        }
        if (p.t === "ice") {
          if (S.pc && S.pc.remoteDescription) { try { await S.pc.addIceCandidate(p.c); } catch (e) {} }
          else if (p.c) S.cand.push(p.c);
          return;
        }
        if (p.t === "bye") { kapat("Yönetim kapattı"); }
      });
      await S.ch.subscribe();
      gonder({ t: "hello" });
      el("ucAccept").style.display = "none";
      el("ucDecline").style.display = "none";
      el("ucEnd").style.display = "block";
      durum("Bağlanıyor…");
    } catch (e) {
      durum("Hata: " + (e && e.message ? e.message : e));
    }
  }

  /* ---------- davet dinleyicisi ---------- */
  async function dinle() {
    var c = client();
    var id = await kimlik();
    if (!c || !id) return false;
    if (INVCH) { try { c.removeChannel(INVCH); } catch (e) {} INVCH = null; }
    INVCH = c.channel("adm_call:" + id, { config: { broadcast: { self: false } } });
    INVCH.on("broadcast", { event: "invite" }, function (m) {
      var p = m && m.payload;
      if (!p || !p.room) return;
      if (el("ucWrap")) return;
      gelenEkran(p.room);
      zilBasla();
      try {
        if (window.P2PRealNotif) window.P2PRealNotif("Gelen arama", "Yönetim sizi sesli arıyor");
      } catch (e) {}
    });
    await INVCH.subscribe();
    return true;
  }

  var n = 0;
  var t = setInterval(function () { n++; dinle().then(function (ok) { if (ok || n >= 30) clearInterval(t); }); }, 1000);
  setTimeout(function () { dinle(); }, 600);
  window.P2PUserCall = { dinle: dinle, cevapla: cevapla, kapat: kapat };
})();
