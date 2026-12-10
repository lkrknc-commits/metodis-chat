/* ==========================================================
   Modul: KULLANICI <-> KULLANICI  sesli / goruntulu arama  (v2)
   - Admin aramasinin CALISAN hattiyla birebir ayni yontem:
        Supabase Realtime broadcast  +  ham RTCPeerConnection
   - PeerJS'e BAGIMLI DEGIL (broker/peer-id sorunu ortadan kalkar)
   - Kanallar:
        p2p_call:<uid>        -> davet (invite)
        p2pcall_<a>_<b>_<r>   -> sinyaller (hello/offer/answer/ice/bye)
   ========================================================== */
(function () {
  "use strict";
  if (window.__P2PCallV2Loaded) return;
  window.__P2PCallV2Loaded = true;

  var ICE = (function () {
    var p = {}; try { p = window.P2P_CONFIG || {}; } catch (e) {}
    var l = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:stun.nextcloud.com:3478" }
    ];
    try {
      if (p.turnUrl && p.turnUser && p.turnPass) {
        l.push({ urls: p.turnUrl, username: p.turnUser, credential: p.turnPass });
        if (p.turnUrl2) l.push({ urls: p.turnUrl2, username: p.turnUser, credential: p.turnPass });
      }
    } catch (e) {}
    return { iceServers: l, iceCandidatePoolSize: 4 };
  })();

  var C = null, UID = null, INVCH = null;

  function cfg() { try { return window.P2P_CONFIG || {}; } catch (e) { return {}; } }
  function client() {
    try {
      if (window.P2PCloud && typeof window.P2PCloud.client === "function") {
        var c = window.P2PCloud.client(); if (c) return c;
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
    var c = client(); if (!c) return null;
    try { var r = await c.auth.getUser(); UID = (r && r.data && r.data.user && r.data.user.id) || null; } catch (e) { UID = null; }
    return UID;
  }
  function el(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (m) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]; }); }
  function adim() {
    try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); return (p && (p.nick || p.name)) || ""; } catch (e) { return ""; }
  }

  var S = { state: "idle", kind: "audio", pc: null, stream: null, ch: null, inv: null, room: null, peer: null, timer: null, t0: 0, cand: [], ring: null, out: null };

  /* ---------------- zil ---------------- */
  function zilBasla() {
    if (S.ring) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC(), dur = true;
      function beep(f, t, d) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0, ctx.currentTime + t);
        g.gain.linearRampToValueAtTime(0.25, ctx.currentTime + t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + d);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + d + 0.05);
      }
      var loop = setInterval(function () { if (!dur) return; beep(880, 0, 0.35); beep(660, 0.45, 0.35); }, 1600);
      beep(880, 0, 0.35); beep(660, 0.45, 0.35);
      S.ring = { stop: function () { dur = false; clearInterval(loop); try { ctx.close(); } catch (e) {} } };
    } catch (e) { S.ring = null; }
    try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {}
  }
  function zilDur() { if (S.ring) { try { S.ring.stop(); } catch (e) {} S.ring = null; } try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {} }

  /* ---------------- arayuz ---------------- */
  function kapatUI() { var d = el("cv2Wrap"); if (d) d.remove(); }
  function overlay(kind, baslik) {
    kapatUI();
    var vid = kind === "video";
    var d = document.createElement("div");
    d.id = "cv2Wrap";
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#04101f;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;color:#e8f0ff;font-family:inherit";
    d.innerHTML =
      '<div style="font-size:12px;letter-spacing:.09em;color:#7f9bc4;text-transform:uppercase">' + (vid ? "Goruntulu Arama" : "Sesli Arama") + '</div>' +
      '<div id="cv2Title" style="font-size:18px;font-weight:600;margin:10px 0 2px;text-align:center">' + esc(baslik || "Kullanici") + '</div>' +
      '<div id="cv2Status" style="font-size:13px;color:#9fb6d6;min-height:18px">-</div>' +
      '<div id="cv2Timer" style="font-size:26px;color:#25d366;margin:10px 0 14px;font-variant-numeric:tabular-nums">00:00</div>' +
      (vid
        ? '<video id="cv2Remote" autoplay playsinline style="width:100%;max-width:520px;background:#000;border-radius:14px;aspect-ratio:16/10;object-fit:cover"></video>' +
          '<video id="cv2Local" autoplay playsinline muted style="position:fixed;right:14px;top:14px;width:104px;border-radius:12px;background:#000;border:1px solid #24395c"></video>'
        : '<audio id="cv2Audio" autoplay playsinline style="display:none"></audio>') +
      '<div style="display:flex;gap:10px;justify-content:center;margin-top:18px;width:100%;max-width:420px">' +
      '<button id="cv2Accept" type="button" style="display:none;flex:1;padding:13px;border-radius:12px;border:0;background:#25d366;color:#04220f;font-weight:700">Cevapla</button>' +
      '<button id="cv2Decline" type="button" style="display:none;flex:1;padding:13px;border-radius:12px;border:1px solid #3a2233;background:#2a1626;color:#ff8fa3">Reddet</button>' +
      '<button id="cv2End" type="button" style="flex:1;padding:13px;border-radius:12px;border:0;background:#dc2626;color:#fff;font-weight:600">Kapat</button>' +
      '</div>';
    document.body.appendChild(d);
    return d;
  }
  function durum(t) { var e = el("cv2Status"); if (e) e.textContent = t; }
  function sureBasla() {
    if (S.timer) clearInterval(S.timer);
    S.t0 = Date.now();
    S.timer = setInterval(function () {
      var s = Math.floor((Date.now() - S.t0) / 1000);
      var e = el("cv2Timer");
      if (e) e.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
    }, 1000);
  }
  function medyaBagla(stream) {
    var vid = el("cv2Remote"), aud = el("cv2Audio");
    if (vid) { vid.srcObject = stream; var p1 = vid.play(); if (p1 && p1.catch) p1.catch(function () {}); }
    if (aud) { aud.srcObject = stream; var p2 = aud.play(); if (p2 && p2.catch) p2.catch(function () {}); }
  }

  /* ---------------- bitirme ---------------- */
  function bitir(msg) {
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.pc) { try { S.pc.close(); } catch (e) {} S.pc = null; }
    if (S.stream) { try { S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.stream = null; }
    if (S.ch) {
      try { S.ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } }); } catch (e) {}
      try { client().removeChannel(S.ch); } catch (e) {}
      S.ch = null;
    }
    if (S.inv) { try { client().removeChannel(S.inv); } catch (e) {} S.inv = null; }
    zilDur();
    S.state = "idle"; S.room = null; S.peer = null; S.cand = [];
    var d = el("cv2Wrap");
    if (d) { durum(msg || "Kapandi"); setTimeout(function () { if (el("cv2Wrap")) el("cv2Wrap").remove(); }, 1100); }
  }

  function gonder(p) { if (!S.ch) return; try { S.ch.send({ type: "broadcast", event: "sig", payload: p }); } catch (e) {} }

  async function medyaAl(kind) {
    var c = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
    if (kind === "video") { c.video = { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }; }
    try { return await navigator.mediaDevices.getUserMedia(c); }
    catch (e) {
      if (kind === "video") {
        try { return await navigator.mediaDevices.getUserMedia({ audio: true, video: true }); } catch (e2) {}
      }
      throw e;
    }
  }

  function pcKur() {
    var pc = new RTCPeerConnection(ICE);
    S.cand = [];
    pc.onicecandidate = function (e) { if (e.candidate) gonder({ t: "ice", c: e.candidate }); };
    pc.ontrack = function (e) {
      if (e.streams && e.streams[0]) medyaBagla(e.streams[0]);
    };
    pc.onconnectionstatechange = function () {
      if (!S.pc) return;
      if (S.pc.connectionState === "connected") { durum("Baglandi"); sureBasla(); }
      if (S.pc.connectionState === "failed") bitir("Baglanti kurulamadi");
    };
    return pc;
  }

  /* ---------------- arayan ---------------- */
  async function ara(kind, hedef, hedefAd) {
    if (S.state !== "idle") return;
    var c = client();
    if (!c) return;
    var me = await kimlik();
    if (!me || !hedef) return;
    S.state = "out"; S.kind = kind; S.peer = hedef;
    var vid = kind === "video";
    overlay(kind, hedefAd || hedef.slice(0, 8));
    var endB = el("cv2End"); if (endB) endB.onclick = function () { bitir("Arama kapatildi"); };
    durum("Araniyor...");

    try { S.stream = await medyaAl(kind); }
    catch (e) { bitir("Mikrofon/kamera izni yok"); return; }

    var loc = el("cv2Local"); if (loc) { loc.srcObject = S.stream; var p = loc.play(); if (p && p.catch) p.catch(function () {}); }

    var room = "p2pcall_" + me.slice(0, 8) + "_" + hedef.slice(0, 8) + "_" + Math.random().toString(36).slice(2, 8);
    S.room = room;

    S.ch = c.channel(room, { config: { broadcast: { self: false } } });
    S.ch.on("broadcast", { event: "sig" }, async function (m) {
      var p = m && m.payload; if (!p || !p.t) return;
      if (p.t === "hello") {
        try {
          durum("Baglaniyor...");
          S.pc = pcKur();
          S.stream.getTracks().forEach(function (t) { S.pc.addTrack(t, S.stream); });
          var off = await S.pc.createOffer();
          await S.pc.setLocalDescription(off);
          gonder({ t: "offer", sdp: S.pc.localDescription, video: vid });
        } catch (e) { bitir("Teklif hatasi"); }
        return;
      }
      if (p.t === "answer") {
        if (!S.pc) return;
        try { await S.pc.setRemoteDescription(p.sdp); } catch (e) { bitir("Yanit hatasi"); }
        return;
      }
      if (p.t === "ice") {
        if (!S.pc || !p.c) return;
        if (S.pc.remoteDescription) { try { await S.pc.addIceCandidate(p.c); } catch (e) {} }
        else S.cand.push(p.c);
        return;
      }
      if (p.t === "bye") { bitir("Karsi taraf kapatti"); return; }
    });
    await S.ch.subscribe();

    S.inv = c.channel("p2p_call:" + hedef, { config: { broadcast: { self: false } } });
    await S.inv.subscribe();
    try {
      S.inv.send({ type: "broadcast", event: "invite", payload: { room: room, from: me, name: adim(), video: vid, kind: kind } });
    } catch (e) {}

    S.out = setTimeout(function () { if (S.state === "out") bitir("Cevap yok (45 sn)"); }, 45000);
  }

  /* ---------------- cevaplayan ---------------- */
  function gelenEkran(room, kind, ad) {
    S.state = "in"; S.room = room; S.kind = kind;
    overlay(kind, ad || "Kullanici");
    var a = el("cv2Accept"), d = el("cv2Decline"), e = el("cv2End");
    if (a) { a.style.display = "block"; a.onclick = function () { cevapla(room, kind); }; }
    if (d) { d.style.display = "block"; d.onclick = function () { reddet(room); }; }
    if (e) e.style.display = "none";
    durum("Gelen arama");
    zilBasla();
    try { if (window.P2PRealNotif) window.P2PRealNotif("Gelen arama", (ad || "Bir kullanici") + " sizi " + (kind === "video" ? "goruntulu" : "sesli") + " ariyor"); } catch (x) {}
  }

  async function reddet(room) {
    zilDur();
    var c = client();
    if (c && room) {
      try {
        var ch = c.channel(room, { config: { broadcast: { self: false } } });
        await ch.subscribe();
        ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } });
        setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 900);
      } catch (e) {}
    }
    bitir("Reddedildi");
  }

  async function cevapla(room, kind) {
    zilDur();
    var c = client(); if (!c) { durum("Baglanti yok"); return; }
    S.state = "live"; S.kind = kind; S.room = room;
    var a = el("cv2Accept"), d = el("cv2Decline"), e = el("cv2End");
    if (a) a.style.display = "none";
    if (d) d.style.display = "none";
    if (e) { e.style.display = "block"; e.onclick = function () { bitir("Arama kapatildi"); }; }
    durum("Baglaniyor...");

    try { S.stream = await medyaAl(kind); }
    catch (err) { bitir("Mikrofon/kamera izni yok"); return; }
    var loc = el("cv2Local"); if (loc) { loc.srcObject = S.stream; var p = loc.play(); if (p && p.catch) p.catch(function () {}); }

    S.ch = c.channel(room, { config: { broadcast: { self: false } } });
    S.ch.on("broadcast", { event: "sig" }, async function (m) {
      var p = m && m.payload; if (!p || !p.t) return;
      if (p.t === "offer") {
        try {
          S.pc = pcKur();
          S.stream.getTracks().forEach(function (t) { S.pc.addTrack(t, S.stream); });
          await S.pc.setRemoteDescription(p.sdp);
          for (var i = 0; i < S.cand.length; i++) { try { await S.pc.addIceCandidate(S.cand[i]); } catch (e) {} }
          S.cand = [];
          var ans = await S.pc.createAnswer();
          await S.pc.setLocalDescription(ans);
          gonder({ t: "answer", sdp: S.pc.localDescription });
        } catch (e) { bitir("Yanit olusturulamadi"); }
        return;
      }
      if (p.t === "ice") {
        if (S.pc && S.pc.remoteDescription) { try { await S.pc.addIceCandidate(p.c); } catch (e) {} }
        else if (p.c) S.cand.push(p.c);
        return;
      }
      if (p.t === "bye") { bitir("Karsi taraf kapatti"); }
    });
    await S.ch.subscribe();
    gonder({ t: "hello" });
  }

  /* ---------------- gelen davet dinleyicisi ---------------- */
  async function dinle() {
    var c = client(); if (!c) return false;
    var id = await kimlik(); if (!id) return false;
    if (INVCH) { try { c.removeChannel(INVCH); } catch (e) {} INVCH = null; }
    INVCH = c.channel("p2p_call:" + id, { config: { broadcast: { self: false } } });
    INVCH.on("broadcast", { event: "invite" }, function (m) {
      var p = m && m.payload; if (!p || !p.room) return;
      if (S.state !== "idle") return;
      if (el("cv2Wrap")) return;
      gelenEkran(p.room, p.video ? "video" : "audio", p.name || "Kullanici");
    });
    await INVCH.subscribe();
    return true;
  }

  /* ---------------- dugmeleri devral ---------------- */
  function devral(e) {
    var t = e.target; if (!t || !t.closest) return;
    var a = t.closest("#audioCallBtn"), v = t.closest("#videoCallBtn");
    if (!a && !v) return;
    if (S.state !== "idle") { e.preventDefault(); e.stopPropagation(); return; }
    var cid = window.__p2pActiveChat;
    if (!cid || String(cid).indexOf("g:") === 0) return;   /* grup -> eski yol */
    if (!client()) return;
    e.preventDefault(); e.stopPropagation();
    var ad = "";
    try { var n = el("chatName"); if (n) ad = (n.textContent || "").trim(); } catch (x) {}
    ara(a ? "audio" : "video", cid, ad);
  }
  document.addEventListener("click", devral, true);

  var n = 0;
  var t = setInterval(function () { n++; dinle().then(function (ok) { if (ok || n >= 30) clearInterval(t); }); }, 2000);
  setTimeout(function () { dinle(); }, 800);

  window.P2PCallV2 = { ara: ara, bitir: bitir, dinle: dinle, durum: function () { return { state: S.state, kind: S.kind, room: S.room }; } };
})();
