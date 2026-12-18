/* ==========================================================
   Modul: GRUP sesli / goruntulu arama (call_grp.js)
   - 1:1 aramadaki CALISAN yontemin aynisi:
        Supabase Realtime broadcast + ham RTCPeerConnection (mesh)
   - PeerJS'e BAGIMLI DEGIL -> VPN / ek hesap gerekmez
   - Kanallar:
        p2p_grp_call:<uid>   -> davet (invite) / iptal (cancel)
        p2pgrp_<oda>         -> sinyaller (join/here/offer/answer/ice/bye)
   - call_v2.js'e DOKUNMAZ: kanal adlari farkli, ekran ayri (#cgWrap)
   ========================================================== */
(function () {
  "use strict";
  if (window.__P2PCallGrpLoaded) return;
  window.__P2PCallGrpLoaded = true;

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
    return { iceServers: l, iceCandidatePoolSize: 4, bundlePolicy: "max-bundle" };
  })();

  var C = null, UID = null, INVCH = null, DINLIYOR = false;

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
  function profil() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function gruplar() { try { return JSON.parse(localStorage.getItem("p2p_groups") || "{}") || {}; } catch (e) { return {}; } }
  function kisiler() { try { return JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {}; } catch (e) { return {}; } }
  function adim() { var p = profil(); return p.nick || p.name || "Kullanici"; }
  function uidBul(m) {
    var c = kisiler()[m] || {};
    var u = c.profileId || c.profile_id || c.uid || "";
    if (u) return String(u);
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(m || ""))) return String(m);
    return "";
  }

  var G = { state: "idle", kind: "audio", room: null, gid: null, gname: "", creator: null, davet: null,
            ch: null, inv: null, stream: null, peers: {}, timer: null, t0: 0, ring: null,
            out: null, joinTimer: null, inviteTimer: null, ringT: null };

  function bildir(text) {
    try {
      var d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#16283f;color:#e8f0ff;padding:10px 16px;border-radius:10px;z-index:100000;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.4)";
      document.body.appendChild(d);
      setTimeout(function () { try { d.remove(); } catch (e) {} }, 3000);
    } catch (e) {}
  }

  /* ---------------- zil ---------------- */
  function zilBasla() {
    if (G.ring) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC(), dur = true;
      try { if (ctx.state === "suspended") ctx.resume(); } catch (e) {}
      function beep(f, t, d) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0, ctx.currentTime + t);
        g.gain.linearRampToValueAtTime(0.22, ctx.currentTime + t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + d);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + d + 0.05);
      }
      var loop = setInterval(function () { if (!dur) return; beep(880, 0, 0.3); beep(660, 0.4, 0.3); }, 1500);
      beep(880, 0, 0.3); beep(660, 0.4, 0.3);
      G.ring = { stop: function () { dur = false; clearInterval(loop); try { ctx.close(); } catch (e) {} } };
    } catch (e) { G.ring = null; }
    try { if (navigator.vibrate) navigator.vibrate([400, 200, 400]); } catch (e) {}
  }
  function zilDur() { if (G.ring) { try { G.ring.stop(); } catch (e) {} G.ring = null; } try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {} }

  /* ---------------- arayuz ---------------- */
  function uiKapat() {
    var a = el("cgWrap"); if (a && a.remove) a.remove();
    var b = el("cgIn"); if (b && b.remove) b.remove();
  }
  function uiKur(kind, gname) {
    uiKapat();
    var vid = kind === "video";
    var d = document.createElement("div");
    d.id = "cgWrap";
    d.style.cssText = "position:fixed;inset:0;z-index:99998;background:#04101f;display:flex;flex-direction:column;color:#e8f0ff;font-family:inherit";
    d.innerHTML =
      '<div style="padding:12px 14px;display:flex;align-items:center;gap:10px;border-bottom:1px solid #16304f">' +
        '<div style="flex:1;min-width:0">' +
          '<div id="cgTitle" style="font-weight:700;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(gname || "Grup") + '</div>' +
          '<div id="cgSub" style="font-size:12px;color:#8fa9c9">' + (vid ? "Goruntulu grup aramasi" : "Sesli grup aramasi") + '</div>' +
        '</div>' +
        '<div id="cgTimer" style="font-variant-numeric:tabular-nums;color:#25d366;font-size:15px">00:00</div>' +
      '</div>' +
      '<div id="cgGrid" style="flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;padding:8px;overflow:auto;align-content:start"></div>' +
      '<div id="cgSelfWrap" style="position:fixed;right:12px;top:64px;width:96px;height:128px;border-radius:12px;overflow:hidden;background:#000;border:1px solid #24395c;display:' + (vid ? "block" : "none") + '">' +
        '<video id="cgSelf" autoplay playsinline muted style="width:100%;height:100%;object-fit:cover"></video>' +
      '</div>' +
      '<div style="display:flex;gap:10px;justify-content:center;padding:14px">' +
        '<button id="cgMic" type="button" style="padding:12px 16px;border-radius:12px;border:1px solid #2a4a70;background:#12263f;color:#e8f0ff;font-size:18px">🎙️</button>' +
        '<button id="cgCam" type="button" style="padding:12px 16px;border-radius:12px;border:1px solid #2a4a70;background:#12263f;color:#e8f0ff;font-size:18px;display:' + (vid ? "inline-block" : "none") + '">📹</button>' +
        '<button id="cgEnd" type="button" style="padding:12px 22px;border-radius:12px;border:0;background:#dc2626;color:#fff;font-weight:700">Kapat</button>' +
      '</div>';
    document.body.appendChild(d);
    var e1 = el("cgEnd"), e2 = el("cgMic"), e3 = el("cgCam");
    if (e1) e1.onclick = function () { bitir("Arama kapatildi"); };
    if (e2) e2.onclick = function () { mikrofon(); };
    if (e3) e3.onclick = function () { kamera(); };
    return d;
  }
  function durum(t) { var e = el("cgSub"); if (e) e.textContent = t; }
  function sureBasla() {
    if (G.timer) clearInterval(G.timer);
    G.t0 = Date.now();
    G.timer = setInterval(function () {
      var s = Math.floor((Date.now() - G.t0) / 1000);
      var e = el("cgTimer");
      if (e) e.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
    }, 1000);
  }
  function selfBagla() {
    var v = el("cgSelf");
    if (v) { try { v.srcObject = G.stream; var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    var w = el("cgSelfWrap"); if (w) w.style.display = (G.kind === "video" && G.stream) ? "block" : "none";
  }
  function mikrofon() {
    if (!G.stream) return;
    try { G.stream.getAudioTracks().forEach(function (t) { t.enabled = !t.enabled; }); } catch (e) {}
    var b = el("cgMic"); if (b) b.style.opacity = (G.stream.getAudioTracks()[0] && G.stream.getAudioTracks()[0].enabled) ? "1" : ".45";
  }
  function kamera() {
    if (!G.stream) return;
    try { G.stream.getVideoTracks().forEach(function (t) { t.enabled = !t.enabled; }); } catch (e) {}
    var b = el("cgCam"); if (b) b.style.opacity = (G.stream.getVideoTracks()[0] && G.stream.getVideoTracks()[0].enabled) ? "1" : ".45";
  }
  function tileAl(uid, name) {
    var P = G.peers[uid]; if (!P) return null;
    if (P.tile && P.tile.isConnected) return P.tile;
    var grid = el("cgGrid"); if (!grid) return null;
    var d = document.createElement("div");
    d.style.cssText = "position:relative;background:#0b1a2e;border:1px solid #1d3552;border-radius:12px;overflow:hidden;min-height:120px;display:flex;align-items:center;justify-content:center";
    if (G.kind === "video") {
      var v = document.createElement("video");
      v.autoplay = true; v.setAttribute("playsinline", ""); v.muted = true;
      v.style.cssText = "width:100%;height:100%;object-fit:cover;background:#000";
      d.appendChild(v); P.vid = v;
      var a = document.createElement("audio"); a.autoplay = true; a.style.display = "none";
      d.appendChild(a); P.aud = a;
    } else {
      var a2 = document.createElement("audio"); a2.autoplay = true; a2.style.display = "none";
      d.appendChild(a2); P.aud = a2;
      var av = document.createElement("div");
      av.textContent = (name || "?").slice(0, 1).toUpperCase();
      av.style.cssText = "width:64px;height:64px;border-radius:50%;background:#1e3a5f;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:#cfe2ff";
      d.appendChild(av);
    }
    var lb = document.createElement("div");
    lb.textContent = name || "Katilimci";
    lb.style.cssText = "position:absolute;left:8px;bottom:6px;font-size:12px;background:rgba(0,0,0,.55);padding:2px 8px;border-radius:8px;color:#e8f0ff";
    d.appendChild(lb);
    grid.appendChild(d);
    P.tile = d;
    return d;
  }
  function medyaBagla(uid, stream) {
    var P = G.peers[uid]; if (!P) return;
    var t = tileAl(uid, P.name);
    if (!t) return;
    if (P.vid) { try { if (P.vid.srcObject !== stream) P.vid.srcObject = stream; var p = P.vid.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    if (P.aud) { try { if (P.aud.srcObject !== stream) P.aud.srcObject = stream; var q = P.aud.play(); if (q && q.catch) q.catch(function () {}); } catch (e) {} }
  }

  /* ---------------- medya ---------------- */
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
  function iceTopla(pc) {
    return new Promise(function (res) {
      if (!pc || pc.iceGatheringState === "complete") return res();
      var bitti = false;
      function fin() { if (bitti) return; bitti = true; try { pc.removeEventListener("icegatheringstatechange", ch); } catch (e) {} res(); }
      function ch() { if (pc.iceGatheringState === "complete") fin(); }
      try { pc.addEventListener("icegatheringstatechange", ch); } catch (e) {}
      setTimeout(fin, 1600);
    });
  }

  /* ---------------- mesh ---------------- */
  function gonderSig(p) { if (!G.ch) return; try { G.ch.send({ type: "broadcast", event: "sig", payload: p }); } catch (e) {} }
  function canliGec() {
    if (G.state === "out") {
      G.state = "live";
      if (G.out) { clearTimeout(G.out); G.out = null; }
      if (G.inviteTimer) { clearInterval(G.inviteTimer); G.inviteTimer = null; }
      if (!G.timer) sureBasla();
    }
  }
  function pcKur(uid, name) {
    var P = G.peers[uid] || (G.peers[uid] = { pc: null, stream: null, name: name || "", cand: [], tile: null, vid: null, aud: null, offerBusy: false });
    if (name && !P.name) P.name = name;
    if (P.pc) return P;
    var pc = new RTCPeerConnection(ICE);
    P.pc = pc;
    pc.onicecandidate = function (e) { if (e.candidate) gonderSig({ t: "ice", from: UID, to: uid, c: e.candidate }); };
    pc.ontrack = function (e) {
      var st = (e.streams && e.streams[0]) ? e.streams[0] : null;
      if (!st) { try { st = new MediaStream(); st.addTrack(e.track); } catch (x) { st = null; } }
      if (st) { P.stream = st; medyaBagla(uid, st); }
    };
    pc.onconnectionstatechange = function () {
      if (P.pc !== pc) return;
      if (pc.connectionState === "connected") {
        canliGec();
        var c = 1;
        Object.keys(G.peers).forEach(function (k) { if (G.peers[k].pc && G.peers[k].pc.connectionState === "connected") c++; });
        durum("Baglandi · " + c + " kisi");
      }
    };
    if (G.stream) { try { G.stream.getTracks().forEach(function (t) { pc.addTrack(t, G.stream); }); } catch (e) {} }
    return P;
  }
  async function teklifEt(uid, name) {
    var me = UID || (await kimlik()); if (!me) return;
    var P = pcKur(uid, name);
    if (!P || !P.pc || P.offerBusy) return;
    P.offerBusy = true;
    try {
      var off = await P.pc.createOffer();
      await P.pc.setLocalDescription(off);
      await iceTopla(P.pc);
      gonderSig({ t: "offer", from: me, to: uid, name: adim(), sdp: P.pc.localDescription });
    } catch (e) {}
    P.offerBusy = false;
  }
  function peerSil(uid) {
    var P = G.peers[uid]; if (!P) return;
    try { if (P.pc) P.pc.close(); } catch (e) {}
    try { if (P.tile && P.tile.remove) P.tile.remove(); } catch (e) {}
    delete G.peers[uid];
  }
  async function sigAl(p) {
    if (!p || !p.t) return;
    var me = UID || (await kimlik()); if (!me) return;
    if (!p.from || p.from === me) return;
    if (p.to && p.to !== me && p.t !== "join") return;
    if (p.t === "join") {
      if (G.state === "idle") return;
      if (G.peers[p.from]) G.peers[p.from].name = G.peers[p.from].name || p.name || "";
      gonderSig({ t: "here", from: me, to: p.from, name: adim() });
      if (String(me) < String(p.from)) {
        var E0 = G.peers[p.from];
        if (!E0 || !E0.pc) teklifEt(p.from, p.name || "");
        else if (!E0.pc.remoteDescription && !E0.offerBusy && E0.pc.localDescription) gonderSig({ t: "offer", from: me, to: p.from, name: adim(), sdp: E0.pc.localDescription });
      }
      return;
    }
    if (p.t === "here") {
      if (G.state === "idle") return;
      if (String(me) < String(p.from)) {
        var E1 = G.peers[p.from];
        if (!E1 || !E1.pc) teklifEt(p.from, p.name || "");
        else if (!E1.pc.remoteDescription && !E1.offerBusy && E1.pc.localDescription) gonderSig({ t: "offer", from: me, to: p.from, name: adim(), sdp: E1.pc.localDescription });
      }
      return;
    }
    if (p.t === "offer") {
      if (G.state === "idle") return;
      canliGec();
      var P = G.peers[p.from];
      if (P && P.pc && P.pc.remoteDescription) return;
      P = pcKur(p.from, p.name || (P && P.name) || "");
      try {
        await P.pc.setRemoteDescription(p.sdp);
        for (var i = 0; i < P.cand.length; i++) { try { await P.pc.addIceCandidate(P.cand[i]); } catch (e) {} }
        P.cand = [];
        var ans = await P.pc.createAnswer();
        await P.pc.setLocalDescription(ans);
        await iceTopla(P.pc);
        gonderSig({ t: "answer", from: me, to: p.from, sdp: P.pc.localDescription });
      } catch (e) {}
      return;
    }
    if (p.t === "answer") {
      var Q = G.peers[p.from]; if (!Q || !Q.pc || Q.pc.remoteDescription) return;
      try { await Q.pc.setRemoteDescription(p.sdp); } catch (e) {}
      return;
    }
    if (p.t === "ice") {
      var R = G.peers[p.from]; if (!R || !p.c) return;
      if (R.pc && R.pc.remoteDescription) { try { await R.pc.addIceCandidate(p.c); } catch (e) {} }
      else R.cand.push(p.c);
      return;
    }
    if (p.t === "bye") { peerSil(p.from); return; }
    if (p.t === "decline") { bildir((p.name || "Bir uye") + " reddetti"); return; }
  }

  /* ---------------- oda ---------------- */
  async function odayaGir(room, kind, gid, gname, creator) {
    var c = client(); if (!c) return false;
    var me = await kimlik(); if (!me) return false;
    G.kind = kind === "video" ? "video" : "audio"; G.room = room; G.gid = gid || ""; G.gname = gname || "Grup"; G.creator = creator || null;
    if (!G.stream) {
      try { G.stream = await medyaAl(G.kind); } catch (e) { return false; }
    }
    if (!G.stream) return false;
    selfBagla();
    if (G.ch) { try { c.removeChannel(G.ch); } catch (e) {} G.ch = null; }
    G.ch = c.channel("p2pgrp_" + room, { config: { broadcast: { self: false } } });
    G.ch.on("broadcast", { event: "sig" }, function (m) { sigAl(m && m.payload); });
    await G.ch.subscribe();
    gonderSig({ t: "join", from: me, name: adim() });
    if (G.joinTimer) clearInterval(G.joinTimer);
    var n = 0;
    G.joinTimer = setInterval(function () {
      if (!G.ch || G.state === "idle") { clearInterval(G.joinTimer); G.joinTimer = null; return; }
      n++;
      var varPc = Object.keys(G.peers).some(function (k) { return G.peers[k].pc; });
      if (varPc || n > 10) { clearInterval(G.joinTimer); G.joinTimer = null; return; }
      gonderSig({ t: "join", from: me, name: adim() });
    }, 1500);
    return true;
  }
  async function ara(kind) {
    if (G.state !== "idle") return false;
    var cid = String(window.__p2pActiveChat || "");
    if (cid.indexOf("g:") !== 0) return false;
    var gid = cid.slice(2);
    var g = gruplar()[gid];
    if (!g) { bildir("Grup bulunamadi"); return false; }
    var c = client(); if (!c) { bildir("Baglanti yok"); return false; }
    var me = await kimlik(); if (!me) { bildir("Oturum yok"); return false; }
    var ben = profil().id;
    var uids = [];
    (g.members || []).forEach(function (m) {
      if (m === ben) return;
      var u = uidBul(m);
      if (u && u !== me && uids.indexOf(u) < 0) uids.push(u);
    });
    if (!uids.length) { bildir("Grup uyesi bulunamadi"); return false; }
    G.state = "out"; G.kind = kind === "video" ? "video" : "audio"; G.gid = gid; G.gname = g.name || "Grup";
    G.room = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    G.creator = me;
    uiKur(G.kind, G.gname);
    durum("Araniyor... (" + uids.length + " kisi)");
    var ok = await odayaGir(G.room, G.kind, gid, G.gname, me);
    if (!ok) { bitir("Mikrofon/kamera izni yok"); return true; }
    var payload = { room: G.room, from: me, name: adim(), kind: G.kind, video: G.kind === "video", gid: gid, gname: G.gname };
    uids.forEach(function (u) { davetGonder(u, payload); });
    if (G.inviteTimer) clearInterval(G.inviteTimer);
    G.inviteTimer = setInterval(function () {
      if (G.state !== "out") { clearInterval(G.inviteTimer); G.inviteTimer = null; return; }
      uids.forEach(function (u) { davetGonder(u, payload); });
    }, 5000);
    if (G.out) clearTimeout(G.out);
    G.out = setTimeout(function () {
      if (G.state === "out") { iptalGonder(uids); bitir("Kimse yanit vermedi"); }
    }, 45000);
    return true;
  }
  async function davetGonder(uid, payload) {
    try {
      var c = client(); if (!c) return;
      var ch = c.channel("p2p_grp_call:" + uid, { config: { broadcast: { self: false } } });
      await ch.subscribe();
      try { ch.send({ type: "broadcast", event: "invite", payload: payload }); } catch (e) {}
      setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 2200);
    } catch (e) {}
  }
  function iptalGonder(uids) {
    for (var i = 0; i < uids.length; i++) davetGonder(uids[i], { t: "cancel", room: G.room, from: UID });
  }
  function bitir(msg) {
    try { if (G.ch) gonderSig({ t: "bye", from: UID }); } catch (e) {}
    if (G.out) { clearTimeout(G.out); G.out = null; }
    if (G.inviteTimer) { clearInterval(G.inviteTimer); G.inviteTimer = null; }
    if (G.joinTimer) { clearInterval(G.joinTimer); G.joinTimer = null; }
    if (G.timer) { clearInterval(G.timer); G.timer = null; }
    if (G.ringT) { clearTimeout(G.ringT); G.ringT = null; }
    Object.keys(G.peers).forEach(function (k) { try { if (G.peers[k].pc) G.peers[k].pc.close(); } catch (e) {} });
    G.peers = {};
    if (G.ch) { try { client().removeChannel(G.ch); } catch (e) {} G.ch = null; }
    if (G.stream) { try { G.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} G.stream = null; }
    zilDur();
    uiKapat();
    G.state = "idle"; G.room = null; G.gid = null; G.gname = ""; G.davet = null; G.creator = null;
    if (msg) bildir(msg);
  }

  /* ---------------- gelen davet ---------------- */
  function davetGoster(p) {
    if (el("cgIn")) return;
    G.state = "in"; G.room = p.room; G.kind = p.kind === "video" ? "video" : "audio";
    G.gid = p.gid || ""; G.gname = p.gname || "Grup"; G.creator = p.from || null; G.davet = p;
    var d = document.createElement("div");
    d.id = "cgIn";
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(4,16,31,.97);display:flex;align-items:center;justify-content:center;padding:18px";
    d.innerHTML = '<div style="width:100%;max-width:380px;background:#0e2137;border:1px solid #23486e;border-radius:18px;padding:22px;text-align:center;color:#e8f0ff">' +
      '<div style="font-size:12px;letter-spacing:.08em;color:#8fb0d6;text-transform:uppercase">Gelen grup aramasi</div>' +
      '<div style="font-size:20px;font-weight:700;margin:12px 0 4px">' + esc(p.name || "Kullanici") + '</div>' +
      '<div style="font-size:13px;color:#9fb6d6">' + esc(G.gname) + ' · ' + (G.kind === "video" ? "Goruntulu" : "Sesli") + '</div>' +
      '<div style="display:flex;gap:10px;margin-top:20px">' +
      '<button id="cgInRed" type="button" style="flex:1;padding:13px;border-radius:12px;border:1px solid #4a2233;background:#2a1626;color:#ff8fa3;font-weight:600">Reddet</button>' +
      '<button id="cgInAcc" type="button" style="flex:1;padding:13px;border-radius:12px;border:0;background:#25d366;color:#04220f;font-weight:700">Cevapla</button>' +
      '</div></div>';
    document.body.appendChild(d);
    var r = el("cgInRed"), a = el("cgInAcc");
    if (r) r.onclick = function () { zilDur(); gonderRed(p); davetKapat(); };
    if (a) a.onclick = function () { var pp = G.davet; zilDur(); davetKapat(); cevaplaDavet(pp); };
    zilBasla();
    if (G.ringT) clearTimeout(G.ringT);
    G.ringT = setTimeout(function () { if (G.state === "in") { zilDur(); davetKapat(); } }, 45000);
  }
  function davetKapat() {
    var d = el("cgIn"); if (d && d.remove) d.remove();
    if (G.ringT) { clearTimeout(G.ringT); G.ringT = null; }
    if (G.state === "in") { G.state = "idle"; G.davet = null; }
  }
  async function gonderRed(p) {
    try {
      var c = client(); if (!c) return;
      var ch = c.channel("p2pgrp_" + p.room, { config: { broadcast: { self: false } } });
      await ch.subscribe();
      try { ch.send({ type: "broadcast", event: "sig", payload: { t: "decline", from: UID, to: p.from, name: adim() } }); } catch (e) {}
      setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 1500);
    } catch (e) {}
  }
  async function cevaplaDavet(p) {
    p = p || G.davet; if (!p) return;
    G.state = "live";
    uiKur(G.kind, G.gname);
    var ok = await odayaGir(p.room, G.kind, p.gid || "", G.gname, p.from);
    if (!ok) { bitir("Mikrofon/kamera izni yok"); return; }
    if (!G.timer) sureBasla();
  }

  /* ---------------- davet dinleyicisi ---------------- */
  async function dinle() {
    if (DINLIYOR) return false;
    DINLIYOR = true;
    try {
      var c = client(); if (!c) return false;
      var id = await kimlik(); if (!id) return false;
      if (INVCH) { try { c.removeChannel(INVCH); } catch (e) {} INVCH = null; }
      INVCH = c.channel("p2p_grp_call:" + id, { config: { broadcast: { self: false } } });
      INVCH.on("broadcast", { event: "invite" }, function (m) {
        var p = m && m.payload; if (!p) return;
        if (p.t === "cancel") {
          if (G.state === "in" && G.room === p.room) { zilDur(); davetKapat(); }
          return;
        }
        if (!p.room || !p.from) return;
        if (p.from === id) return;
        if (G.state !== "idle") return;
        davetGoster(p);
      });
      await INVCH.subscribe();
      return true;
    } catch (e) { return false; }
    finally { DINLIYOR = false; }
  }

  /* ---------------- dugme (grup sohbeti) ---------------- */
  function tikla(e) {
    var t = e.target; if (!t || !t.closest) return;
    var a = t.closest("#audioCallBtn"), v = t.closest("#videoCallBtn");
    if (!a && !v) return;
    var cid = String(window.__p2pActiveChat || "");
    if (cid.indexOf("g:") !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (G.state !== "idle") return;
    try { if (window.P2PCallV2 && typeof window.P2PCallV2.durum === "function" && window.P2PCallV2.durum().state !== "idle") return; } catch (x) {}
    ara(a ? "audio" : "video");
  }
  document.addEventListener("click", tikla, true);

  /* ---------------- baslat ---------------- */
  var n = 0;
  var t = setInterval(function () {
    n++;
    dinle().then(function (ok) { if (ok || n >= 30) clearInterval(t); });
  }, 2500);
  setTimeout(function () { dinle(); }, 800);
  document.addEventListener("visibilitychange", function () { try { if (!document.hidden) dinle(); } catch (e) {} });

  window.P2PCallGrp = {
    ara: ara, bitir: bitir, dinle: dinle,
    durum: function () { return { state: G.state, kind: G.kind, room: G.room, peers: Object.keys(G.peers) }; }
  };
})();
