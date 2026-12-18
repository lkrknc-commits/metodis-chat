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
            out: null, joinTimer: null, inviteTimer: null, ringT: null, uids: null, liveTimer: null,
            screen: null, zoom: 1, fit: "contain", hoparlor: true, facing: "user" };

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

  /* ---------------- arayuz: ESKI ZOOM EKRANI (#callOverlay) ---------------- */
  var ESKI_FN = null;        // app.js'in dugme isleyicileri (grup aramasi sirasinda geri koymak icin)
  var SHK = { on: false, prev: undefined, prevB: undefined };

  function hsakla() {
    if (ESKI_FN) return;
    ESKI_FN = {};
    ["micBtn","camBtn","hangupBtn","flipCamBtn","zoomInBtn","zoomOutBtn","fitBtn","speakerBtn",
     "shareBtn","handBtn","callChatBtn","callChatSend","callMinBtn","incAccept","incReject"].forEach(function (id) {
      var e = el(id); if (e) ESKI_FN[id] = e.onclick;
    });
  }
  function hsaklaGeri() {
    if (ESKI_FN) {
      Object.keys(ESKI_FN).forEach(function (id) { var e = el(id); if (e) e.onclick = ESKI_FN[id]; });
      ESKI_FN = null;
    }
    if (SHK.on) {
      SHK.on = false;
      try { if (SHK.prev === undefined) { delete window.__p2pCallStream; } else { window.__p2pCallStream = SHK.prev; } } catch (e) {}
      try { if (SHK.prevB === undefined) { delete window.__p2pBroadcast; } else { window.__p2pBroadcast = SHK.prevB; } } catch (e) {}
    }
  }
  function uiKapat() {
    try { var ov = el("callOverlay"); if (ov) { ov.classList.add("hidden"); ov.classList.remove("grp-on"); } } catch (e) {}
    try { var stR = el("selfTile"), fbR = el("fitBtn"), barR = document.querySelector("#callOverlay .call-bar"); if (stR && fbR && barR && fbR.parentNode === stR) barR.insertBefore(fbR, barR.firstChild); } catch (e) {}
    try { var inc = el("incomingCallModal"); if (inc) inc.classList.add("hidden"); } catch (e) {}
    try { var cp = el("callChatPanel"); if (cp) cp.classList.add("hidden"); } catch (e) {}
    try { var g = el("videoGrid"); if (g) { g.innerHTML = ""; g.classList.remove("single", "speaker-mode"); } } catch (e) {}
    try { var sv = el("selfVideo"); if (sv) { sv.srcObject = null; sv.style.transform = ""; } } catch (e) {}
    try { var f = el("fitBtn"); if (f) { f.textContent = "⛶"; f.title = "Doldur"; f.classList.remove("on"); } } catch (e) {}
    try { var zl = el("zoomLabel"); if (zl) zl.textContent = "1.0x"; } catch (e) {}
    try { var sp = el("speakerBtn"); if (sp) { sp.textContent = "🔊"; sp.classList.remove("off"); } } catch (e) {}
    try { var sb = el("shareBtn"); if (sb) sb.classList.remove("on"); } catch (e) {}
    try { var hb = el("handBtn"); if (hb) hb.classList.remove("on"); } catch (e) {}
    try { var bar0 = document.querySelector("#callOverlay .call-bar"); if (bar0) bar0.classList.remove("grp-open"); var mb0 = el("grpMenuBtn"); if (mb0) mb0.classList.remove("grp-open"); } catch (e) {}
    etiketSil();
    hsaklaGeri();
  }
  var ETK = { micBtn: "Mikrofon", camBtn: "Kamera", flipCamBtn: "Kamera değiştir", zoomOutBtn: "Uzaklaştır", zoomInBtn: "Yakınlaştır", speakerBtn: "Hoparlör", shareBtn: "Ekran paylaş", handBtn: "El kaldır", callChatBtn: "Sohbet", hangupBtn: "Kapat" };
  function etiketKoy() {
    Object.keys(ETK).forEach(function (id) {
      var b = el(id); if (!b) return;
      if (!b.querySelector(".grp-lbl")) { var sp = document.createElement("span"); sp.className = "grp-lbl"; sp.textContent = ETK[id]; b.appendChild(sp); }
    });
  }
  function etiketSil() { try { document.querySelectorAll("#callOverlay .grp-lbl").forEach(function (e) { e.remove(); }); } catch (e) {} }
  function menuDugme() {
    var ov = el("callOverlay"); if (!ov) return null;
    var b = el("grpMenuBtn");
    if (!b) {
      b = document.createElement("button"); b.id = "grpMenuBtn"; b.type = "button"; b.title = "Menü";
      b.innerHTML = "<i></i><i></i><i></i>";
      ov.appendChild(b);
      b.onclick = function (e) {
        e.preventDefault(); e.stopPropagation();
        var bar = ov.querySelector(".call-bar"); if (!bar) return;
        var open = bar.classList.toggle("grp-open");
        b.classList.toggle("grp-open", open);
      };
    }
    return b;
  }
  function uiKur(kind, gname) {
    var ov = el("callOverlay"); if (!ov) return null;
    hsakla();
    try { ov.classList.add("grp-on"); } catch (e) {}
    try { var bar0 = ov.querySelector(".call-bar"); if (bar0) bar0.classList.remove("grp-open"); var mb0 = el("grpMenuBtn"); if (mb0) mb0.classList.remove("grp-open"); } catch (e) {}
    try { var st0 = el("selfTile"), fb0 = el("fitBtn"); if (st0 && fb0 && fb0.parentNode !== st0) st0.appendChild(fb0); } catch (e) {}
    var vid = kind === "video";
    var vg = el("videoGrid"); if (vg) { vg.innerHTML = ""; vg.classList.remove("speaker-mode"); }
    var cl = el("callChatList"); if (cl) cl.innerHTML = "";
    var cp = el("callChatPanel"); if (cp) cp.classList.add("hidden");
    var tt = el("callTitle"); if (tt) tt.textContent = (gname || "Grup") + (vid ? " · Toplantı" : " · Sesli");
    var tm = el("callTimer"); if (tm) tm.textContent = "00:00";
    var vis = function (id, on) { var e = el(id); if (e) e.style.display = on ? "" : "none"; };
    vis("camBtn", vid); vis("shareBtn", vid); vis("flipCamBtn", vid);
    vis("zoomOutBtn", vid); vis("zoomInBtn", vid); vis("fitBtn", vid); vis("swapBtn", vid);
    var zl = el("zoomLabel"); if (zl) zl.textContent = "1.0x";
    G.zoom = 1; G.fit = "contain"; G.hoparlor = true; G.facing = "user";
    selfBagla();
    try { etiketKoy(); menuDugme(); } catch (e) {}
    ov.classList.remove("hidden");
    bagla();
    try {
      if (!SHK.on) { SHK.prev = window.__p2pCallStream; SHK.prevB = window.__p2pBroadcast; SHK.on = true; }
      window.__p2pCallStream = function () { return G.stream || null; };   // ceviri (translate.js) icin
      window.__p2pBroadcast = function (pkt) {                             // ceviri altyazisi grup kanalindan gider
        try {
          if (pkt && pkt.t === "live-cap") gonderSig({ t: "live-cap", from: UID, name: pkt.name || adim(), text: pkt.text || "", src: pkt.src || "" });
          return true;
        } catch (e) { return false; }
      };
    } catch (e) {}
    return ov;
  }
  function bagla() {
    var set = function (id, fn) { var e = el(id); if (e) e.onclick = fn; };
    set("micBtn", mikrofon);
    set("camBtn", kamera);
    set("hangupBtn", function () { bitir("Arama kapatildi"); });
    set("flipCamBtn", flipCamera);
    set("zoomInBtn", function () { zoomAyar(0.25); });
    set("zoomOutBtn", function () { zoomAyar(-0.25); });
    set("fitBtn", fitDegis);
    set("speakerBtn", hoparlor);
    set("shareBtn", ekranPaylas);
    set("handBtn", elKaldir);
    set("callChatBtn", function () { var p = el("callChatPanel"); if (p) p.classList.toggle("hidden"); });
    set("callChatSend", sohbetGonder);
    var ci0 = el("callChatInput");
    if (ci0 && !ci0.__grpKey) { ci0.__grpKey = true; ci0.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); sohbetGonder(); } }); }
    set("callMinBtn", function () { bildir("Görüşme arka planda devam ediyor"); });
  }
  function durum(t) { try { console.log("[grup arama]", t); } catch (e) {} }
  function sureBasla() {
    if (G.timer) clearInterval(G.timer);
    G.t0 = Date.now();
    G.timer = setInterval(function () {
      var s = Math.floor((Date.now() - G.t0) / 1000);
      var e = el("callTimer");
      if (e) e.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
    }, 1000);
  }
  function selfBagla() {
    var v = el("selfVideo");
    if (v) { try { v.muted = true; v.autoplay = true; v.setAttribute("playsinline", ""); v.srcObject = G.screen || G.stream; var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    var st = el("selfTile"); if (st) st.style.display = (G.kind === "video" && G.stream) ? "" : "none";
  }
  function mikrofon() {
    if (!G.stream) return;
    try { G.stream.getAudioTracks().forEach(function (t) { t.enabled = !t.enabled; }); } catch (e) {}
    var b = el("micBtn"); if (b) { var on = G.stream.getAudioTracks()[0] && G.stream.getAudioTracks()[0].enabled; b.style.opacity = on ? "1" : ".45"; }
  }
  function kamera() {
    if (!G.stream) return;
    try { G.stream.getVideoTracks().forEach(function (t) { t.enabled = !t.enabled; }); } catch (e) {}
    var b = el("camBtn"); if (b) { var on = G.stream.getVideoTracks()[0] && G.stream.getVideoTracks()[0].enabled; b.style.opacity = on ? "1" : ".45"; }
  }
  function tileAl(uid, name) {
    var P = G.peers[uid]; if (!P) return null;
    if (P.tile && P.tile.isConnected) return P.tile;
    var grid = el("videoGrid"); if (!grid) return null;
    var d = document.createElement("div");
    d.className = "tile"; d.dataset.pid = uid;
    d.innerHTML = '<div class="ph"><div class="avatar-fallback">' + esc((name || "?").slice(0, 1).toUpperCase()) + '</div></div>' +
      '<video autoplay playsinline></video><div class="tile-name">' + esc(name || "Katilimci") + '</div>';
    grid.appendChild(d);
    var v = d.querySelector("video");
    v.muted = true; v.autoplay = true; v.setAttribute("playsinline", "");
    v.style.width = "100%"; v.style.height = "100%"; v.style.objectFit = "cover";
    var a = document.createElement("audio"); a.autoplay = true; a.style.display = "none"; document.body.appendChild(a);
    P.tile = d; P.aud = a;
    P.vid = (G.kind === "video") ? v : null;
    if (G.kind !== "video") v.style.display = "none";
    var n = 0; Object.keys(G.peers).forEach(function (k) { if (G.peers[k].tile) n++; });
    grid.classList.toggle("single", n === 1);
    return d;
  }
  function medyaBagla(uid, stream) {
    var P = G.peers[uid]; if (!P) return;
    tileAl(uid, P.name);
    if (P.vid) { try { P.vid.muted = true; if (P.vid.srcObject !== stream) P.vid.srcObject = stream; P.vid.onloadedmetadata = function () { try { var pp0 = P.vid.play(); if (pp0 && pp0.catch) pp0.catch(function () {}); } catch (x) {} }; var p = P.vid.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    if (P.aud) { try { if (P.aud.srcObject !== stream) P.aud.srcObject = stream; P.aud.muted = (G.hoparlor === false); var q = P.aud.play(); if (q && q.catch) q.catch(function () {}); } catch (e) {} }
    setTimeout(function () { try { if (P.vid && P.vid.srcObject === stream) { var pp = P.vid.play(); if (pp && pp.catch) pp.catch(function () {}); } if (P.aud && P.aud.srcObject === stream) { var qq = P.aud.play(); if (qq && qq.catch) qq.catch(function () {}); } } catch (e) {} }, 600);
    try { if (P.tile) { var ph = P.tile.querySelector(".ph"); if (ph) ph.style.display = "none"; } } catch (e) {}
  }
  /* ---- ekran paylasimi ---- */
  async function ekranPaylas() {
    if (G.screen) { ekranDurdur(); return; }
    if (G.kind !== "video") { bildir("Ekran paylaşımı yalnız görüntülü görüşmede"); return; }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
      bildir("Bu cihaz ekran paylaşımını desteklemiyor"); return;
    }
    var s;
    try { s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); }
    catch (e) {
      if (e && (e.name === "NotAllowedError" || e.name === "AbortError")) bildir("Ekran paylaşımı iptal edildi");
      else bildir("Ekran paylaşımı başlatılamadı: " + ((e && e.name) || "hata"));
      return;
    }
    var t = s.getVideoTracks()[0]; if (!t) return;
    G.screen = s;
    Object.keys(G.peers).forEach(function (k) {
      var P = G.peers[k]; if (!P || !P.pc) return;
      try {
        var vS = P.pc.getSenders().filter(function (sd) { return sd && ((sd.track && sd.track.kind === "video") || (!sd.track && sd.kind === "video")); });
        vS.forEach(function (sd) { try { var pr = sd.replaceTrack(t); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} });
      } catch (e) {}
    });
    var sv = el("selfVideo"); if (sv) { try { sv.srcObject = s; var p1 = sv.play(); if (p1 && p1.catch) p1.catch(function () {}); } catch (e) {} }
    var b = el("shareBtn"); if (b) b.classList.add("on");
    t.onended = function () { ekranDurdur(); };
    bildir("Ekran paylaşımı açık");
  }
  function ekranDurdur() {
    if (!G.screen) return;
    try { G.screen.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    G.screen = null;
    var vt = G.stream && G.stream.getVideoTracks()[0];
    if (vt) Object.keys(G.peers).forEach(function (k) {
      var P = G.peers[k]; if (!P || !P.pc) return;
      try { P.pc.getSenders().forEach(function (sd) { if (sd && ((sd.track && sd.track.kind === "video") || (!sd.track && sd.kind === "video"))) { try { var pr = sd.replaceTrack(vt); if (pr && pr.catch) pr.catch(function () {}); } catch (e2) {} } }); } catch (e) {}
    });
    selfBagla();
    var b = el("shareBtn"); if (b) b.classList.remove("on");
  }
  /* ---- kamera degistir ---- */
  async function flipCamera() {
    if (!G.stream || G.kind !== "video" || G.screen) return;
    var cur = null;
    try { cur = G.stream.getVideoTracks()[0]; } catch (e) {}
    var curId = ""; try { curId = (cur && cur.getSettings && cur.getSettings().deviceId) || ""; } catch (e) {}
    var cams = [];
    try {
      var devs = await navigator.mediaDevices.enumerateDevices();
      cams = devs.filter(function (d) { return d.kind === "videoinput"; });
    } catch (e) {}
    var nt = null;
    if (cams.length > 1) {
      var ci = -1;
      for (var i = 0; i < cams.length; i++) { if (cams[i].deviceId && cams[i].deviceId === curId) { ci = i; break; } }
      var nxt = cams[(ci + 1) % cams.length];
      if (nxt && nxt.deviceId && nxt.deviceId !== curId) {
        try {
          var ns1 = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: nxt.deviceId } }, audio: false });
          nt = ns1.getVideoTracks()[0];
        } catch (e) {}
      }
    }
    if (!nt) {
      var next = (G.facing === "environment") ? "user" : "environment";
      try {
        var ns2 = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next } }, audio: false });
        nt = ns2.getVideoTracks()[0]; G.facing = next;
      } catch (e) {}
    }
    if (!nt) {
      if (cams.length <= 1) bildir("Bu cihazda başka kamera yok");
      else bildir("Kamera değiştirilemedi");
      return;
    }
    try {
      G.stream.getVideoTracks().forEach(function (t) { try { G.stream.removeTrack(t); t.stop(); } catch (e) {} });
      G.stream.addTrack(nt);
    } catch (e) {}
    Object.keys(G.peers).forEach(function (k) {
      var P = G.peers[k]; if (!P || !P.pc) return;
      try {
        P.pc.getSenders().forEach(function (sd) {
          if (sd && ((sd.track && sd.track.kind === "video") || (!sd.track && sd.kind === "video"))) {
            try { var pr = sd.replaceTrack(nt); if (pr && pr.catch) pr.catch(function () {}); } catch (e2) {}
          }
        });
      } catch (e) {}
    });
    selfBagla();
    bildir("Kamera değiştirildi");
  }
  /* ---- el kaldir / zoom / sigdir / hoparlor / sohbet ---- */
  function elKaldir() {
    gonderSig({ t: "hand", from: UID, name: adim() });
    var b = el("handBtn"); if (b) { b.classList.add("on"); setTimeout(function () { try { b.classList.remove("on"); } catch (e) {} }, 2500); }
    bildir("✋ El kaldırdınız");
  }
  function zoomAyar(d) {
    G.zoom = Math.max(1, Math.min(3, (G.zoom || 1) + d));
    var sv = el("selfVideo"); if (sv) sv.style.transform = "scale(" + G.zoom + ")";
    var l = el("zoomLabel"); if (l) l.textContent = G.zoom.toFixed(1) + "x";
  }
  function fitDegis() {
    G.fit = (G.fit === "cover") ? "contain" : "cover";
    try { document.querySelectorAll("#callOverlay video").forEach(function (v) { v.style.objectFit = G.fit; }); } catch (e) {}
    var b = el("fitBtn"); if (b) { b.textContent = "⛶"; b.title = G.fit === "cover" ? "Sığdır" : "Doldur"; b.classList.toggle("on", G.fit === "cover"); }
  }
  function hoparlor() {
    G.hoparlor = (G.hoparlor === false);
    Object.keys(G.peers).forEach(function (k) { var P = G.peers[k]; if (P && P.aud) { try { P.aud.muted = !G.hoparlor; } catch (e) {} } });
    var b = el("speakerBtn"); if (b) { b.classList.toggle("off", !G.hoparlor); b.textContent = G.hoparlor ? "🔊" : "🔈"; }
  }
  function sohbetEkle(text, me) {
    var list = el("callChatList"); if (!list) return;
    var d = document.createElement("div");
    d.textContent = text;
    d.style.cssText = "padding:6px 10px;margin:4px 6px;border-radius:10px;font-size:13px;line-height:1.35;word-break:break-word;" +
      (me ? "background:#1d4ed8;color:#fff;align-self:flex-end" : "background:#1b2c44;color:#e8f0ff");
    list.appendChild(d);
    try { list.scrollTop = list.scrollHeight; } catch (e) {}
  }
  function sohbetGonder() {
    var i = el("callChatInput"); if (!i) return;
    var v = (i.value || "").trim(); if (!v) return;
    i.value = "";
    sohbetEkle("Siz: " + v, true);
    var cpk = { t: "chat", from: UID, name: adim(), text: v };
    gonderSig(cpk);
    try { if (G.ch) G.ch.send({ type: "broadcast", event: "chat", payload: cpk }); } catch (e) {}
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
      if (pc.connectionState === "failed" && String(UID) < String(uid)) {
        setTimeout(function () {
          if (G.state !== "idle" && G.peers[uid] && G.peers[uid].pc === pc) {
            try { pc.close(); } catch (e) {} G.peers[uid].pc = null; G.peers[uid].offerBusy = false; teklifEt(uid, G.peers[uid].name);
          }
        }, 1500);
      }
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
      if (P && P.pc && !P.pc.remoteDescription) { try { P.pc.close(); } catch (e) {} P.pc = null; }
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
    if (p.t === "chat") { sohbetEkle((p.name || "Katilimci") + ": " + (p.text || ""), false); return; }
    if (p.t === "live-cap") { try { if (window.P2PExt) window.P2PExt("live-cap", p.from, { text: p.text || "", src: p.src || "", name: p.name || "" }); } catch (e) {} return; }
    if (p.t === "hand") { bildir((p.name || "Bir uye") + " el kaldırdı ✋"); return; }
    if (p.t === "bye") {
      var hostTaraf = p.end || (G.creator && String(p.from) === String(G.creator));
      if (hostTaraf) { if (G.state !== "idle") bitir("Arama sonlandirildi"); }
      else peerSil(p.from);
      return;
    }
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
    G.ch.on("broadcast", { event: "chat" }, function (m) { var cp = m && m.payload; if (!cp || !cp.text || !cp.from || cp.from === UID) return; sohbetEkle((cp.name || "Katilimci") + ": " + cp.text, false); });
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
    canliYayinBasla();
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
    G.uids = uids;
    uiKur(G.kind, G.gname);
    durum("Araniyor... (" + uids.length + " kisi)");
    var ok = await odayaGir(G.room, G.kind, gid, G.gname, me);
    if (!ok) { bitir("Mikrofon/kamera izni yok"); return true; }
    var payload = { room: G.room, from: me, name: adim(), kind: G.kind, video: G.kind === "video", gid: gid, gname: G.gname };
    uids.forEach(function (u) { davetGonder(u, payload); });
    try {
      var pn = window.P2PGroupV2 && window.P2PGroupV2.notify;
      if (pn) uids.forEach(function (u) { pn(u, "group_call", "Grup araması", adim() + " sizi arıyor: " + (G.gname || "Grup"), Object.assign({}, payload, { ts: Date.now() }), "gcall:" + G.room + ":" + u); });
    } catch (e) {}
    if (G.inviteTimer) clearInterval(G.inviteTimer);
    G.inviteTimer = setInterval(function () {
      if (G.state !== "out") { clearInterval(G.inviteTimer); G.inviteTimer = null; return; }
      uids.forEach(function (u) { davetGonder(u, payload); });
    }, 5000);
    if (G.out) clearTimeout(G.out);
    G.out = setTimeout(function () {
      if (G.state === "out") { bitir("Kimse yanit vermedi"); }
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
    var host = (G.state === "out") || (G.creator && String(G.creator) === String(UID));
    var eskiCh = G.ch, eskiGid = G.gid, eskiRoom = G.room;
    if (eskiCh) { try { eskiCh.send({ type: "broadcast", event: "sig", payload: { t: "bye", from: UID, end: !!host, name: adim() } }); } catch (e) {} }
    if (G.state === "out" && G.uids && G.uids.length) { try { iptalGonder(G.uids); } catch (e) {} }
    if (G.liveTimer) { clearInterval(G.liveTimer); G.liveTimer = null; }
    if (host && eskiGid && LIVE_CH[eskiGid]) { try { LIVE_CH[eskiGid].send({ type: "broadcast", event: "live", payload: { t: "end", room: eskiRoom, gid: eskiGid, from: UID } }); } catch (e) {} }
    if (G.out) { clearTimeout(G.out); G.out = null; }
    if (G.inviteTimer) { clearInterval(G.inviteTimer); G.inviteTimer = null; }
    if (G.joinTimer) { clearInterval(G.joinTimer); G.joinTimer = null; }
    if (G.timer) { clearInterval(G.timer); G.timer = null; }
    if (G.ringT) { clearTimeout(G.ringT); G.ringT = null; }
    Object.keys(G.peers).forEach(function (k) { try { if (G.peers[k].pc) G.peers[k].pc.close(); } catch (e) {} });
    G.peers = {};
    if (eskiCh) { setTimeout(function () { try { client().removeChannel(eskiCh); } catch (e) {} }, 600); }
    G.ch = null;
    if (G.screen) { try { G.screen.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} G.screen = null; }
    if (G.stream) { try { G.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} G.stream = null; }
    ISTEK = []; try { istekGoster(); } catch (e) {}
    zilDur();
    uiKapat();
    G.state = "idle"; G.room = null; G.gid = null; G.gname = ""; G.davet = null; G.creator = null; G.uids = null;
    if (eskiGid) { try { delete CANLI[eskiGid]; } catch (e) {} try { guncelleIsaret(); } catch (e) {} }
    if (msg) bildir(msg);
  }

  /* ---------------- gelen davet (eski #incomingCallModal) ---------------- */
  function davetGoster(p) {
    var m = el("incomingCallModal");
    if (!m || G.state !== "idle") return;
    try { if (window.P2PCallV2 && typeof window.P2PCallV2.durum === "function" && window.P2PCallV2.durum().state !== "idle") return; } catch (e) {}
    G.state = "in"; G.room = p.room; G.kind = p.kind === "video" ? "video" : "audio";
    G.gid = p.gid || ""; G.gname = p.gname || "Grup"; G.creator = p.from || null; G.davet = p;
    hsakla();
    var nm = el("incName"); if (nm) nm.textContent = p.name || "Kullanici";
    var av = el("incAvatar"); if (av) av.innerHTML = '<div class="avatar-fallback">' + esc((p.name || "?").slice(0, 1).toUpperCase()) + '</div>';
    var kd = el("incKind"); if (kd) kd.textContent = (G.kind === "video" ? "📹 Görüntülü toplantı daveti" : "📞 Sesli arama") + (G.gname ? " · " + G.gname : "");
    var acc = el("incAccept"), rej = el("incReject");
    if (acc) acc.onclick = function () { var pp = G.davet; zilDur(); davetKapat(); cevaplaDavet(pp); };
    if (rej) rej.onclick = function () { zilDur(); gonderRed(p); davetKapat(); };
    m.classList.remove("hidden");
    zilBasla();
    if (G.ringT) clearTimeout(G.ringT);
    G.ringT = setTimeout(function () { if (G.state === "in") { zilDur(); davetKapat(); } }, 45000);
  }
  function davetKapat() {
    var m = el("incomingCallModal"); if (m) m.classList.add("hidden");
    if (G.ringT) { clearTimeout(G.ringT); G.ringT = null; }
    if (G.state === "in") { G.state = "idle"; G.davet = null; }
    hsaklaGeri();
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

  function bildirimAl(n) {
    try {
      if (!n) return;
      var d = n.data || {}; if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = {}; } }
      if (!d || !d.room) return;
      if (G.state !== "idle") return;
      var ts = +(d.ts || 0);
      if (ts && Date.now() - ts > 75000) return;
      if (d.from && String(d.from) === String(UID)) return;
      davetGoster({ room: d.room, from: d.from || d.creator || "", name: d.name || "", kind: d.kind === "video" ? "video" : "audio", gid: d.gid || "", gname: d.gname || "" });
    } catch (e) {}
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
          if (G.room && G.room === p.room) {
            if (G.state === "in") { zilDur(); davetKapat(); }
            else if (G.state === "live" || G.state === "out") { bitir("Arama iptal edildi"); }
          }
          return;
        }
        if (!p.room || !p.from) return;
        if (p.from === id) return;
        if (G.state !== "idle") return;
        davetGoster(p);
      });
      INVCH.on("broadcast", { event: "joinreq" }, function (m) { istekAl(m && m.payload); });
      INVCH.on("broadcast", { event: "joinok" }, function (m) { katilKabul(m && m.payload); });
      INVCH.on("broadcast", { event: "joinno" }, function (m) { if (G.state === "idle") bildir("Toplantıya katılma isteğiniz reddedildi · kabul edilmediniz"); });
      await INVCH.subscribe();
      return true;
    } catch (e) { return false; }
    finally { DINLIYOR = false; }
  }

  /* ---------------- grup canli arama gostergesi + katilma istegi ---------------- */
  var CANLI = {}, LIVE_CH = {}, LIVE_TIMER = null, ISTEK = [];

  function canliCh(gid) {
    if (!gid) return null;
    if (LIVE_CH[gid]) return LIVE_CH[gid];
    var c = client(); if (!c) return null;
    var ch = c.channel("p2p_grp_live:" + gid, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "live" }, function (m) {
      var p = m && m.payload; if (!p) return;
      if (p.t === "joinreq") { istekAl(p); return; }
      if (p.t === "end") { if (CANLI[gid] && (!p.room || CANLI[gid].room === p.room)) { delete CANLI[gid]; guncelleIsaret(); } return; }
      if (!p.room) return;
      CANLI[gid] = { room: p.room, kind: p.kind === "video" ? "video" : "audio", gname: p.gname || "", creator: p.creator || p.from || "", from: p.from || "", name: p.name || "", ts: Date.now() };
      guncelleIsaret();
    });
    try { ch.subscribe(); } catch (e) {}
    LIVE_CH[gid] = ch;
    return ch;
  }
  function canliYayinBasla() {
    if (!G.gid || !G.room) return;
    canliCh(G.gid);
    var gonder = function () {
      if (G.state === "idle" || !G.gid || !G.room) return;
      var ch = LIVE_CH[G.gid]; if (!ch) { ch = canliCh(G.gid); if (!ch) return; }
      try { ch.send({ type: "broadcast", event: "live", payload: { t: "live", room: G.room, kind: G.kind, gname: G.gname, creator: G.creator || UID, from: UID, name: adim(), gid: G.gid } }); } catch (e) {}
    };
    gonder();
    if (G.liveTimer) clearInterval(G.liveTimer);
    G.liveTimer = setInterval(gonder, 3000);
  }
  function uiHazirla() {
    var head = document.querySelector(".chat-head");
    if (head && !el("grpJoinPlus")) {
      var b = document.createElement("button");
      b.id = "grpJoinPlus"; b.type = "button"; b.className = "hidden"; b.title = "Toplantıya katılma isteği gönder"; b.textContent = "+ Toplantıya katıl";
      head.appendChild(b);
    }
    if (head && !el("grpLiveLabel")) {
      var l = document.createElement("div"); l.id = "grpLiveLabel"; l.className = "hidden";
      head.appendChild(l);
    }
  }
  function guncelleIsaret() {
    try { uiHazirla(); } catch (e) {}
    var cid = String(window.__p2pActiveChat || "");
    var gid = cid.indexOf("g:") === 0 ? cid.slice(2) : "";
    var L = gid ? CANLI[gid] : null;
    if (L && (Date.now() - (L.ts || 0) > 12000)) { delete CANLI[gid]; L = null; }
    var benim = !!(G.state !== "idle" && G.room && L && G.room === L.room);
    var baska = false;
    try { if (window.P2PCallV2 && typeof window.P2PCallV2.durum === "function" && window.P2PCallV2.durum().state !== "idle") baska = true; } catch (e) {}
    var goster = !!(L && !benim && !baska);
    var a = el("audioCallBtn"), v = el("videoCallBtn"), p = el("grpJoinPlus"), lab = el("grpLiveLabel");
    if (a) a.classList.toggle("grp-live", goster && L.kind === "audio");
    if (v) v.classList.toggle("grp-live", goster && L.kind === "video");
    if (p) {
      p.classList.toggle("hidden", !goster); p.dataset.gid = goster ? gid : ""; p.dataset.kind = goster ? L.kind : "";
      if (goster) {
        var act = el(L.kind === "video" ? "videoCallBtn" : "audioCallBtn");
        var par = p.parentNode;
        if (act && par && par.getBoundingClientRect) {
          var ar = act.getBoundingClientRect(), hr = par.getBoundingClientRect();
          p.style.left = Math.round(ar.left + ar.width / 2 - hr.left) + "px";
          p.style.top = Math.round(ar.bottom - hr.top + 4) + "px";
        }
      }
    }
    if (lab) {
      if (goster) { lab.textContent = (L.kind === "video" ? "📹 Online video görüşme" : "📞 Online sesli görüşme"); lab.classList.remove("hidden"); }
      else lab.classList.add("hidden");
    }
  }
  async function istekYolla(uid, ev, payload) {
    try {
      var c = client(); if (!c || !uid) return;
      var ch = c.channel("p2p_grp_call:" + uid, { config: { broadcast: { self: false } } });
      try { await ch.subscribe(); } catch (e) {}
      var gonder = function () { try { ch.send({ type: "broadcast", event: ev, payload: payload }); } catch (e) {} };
      gonder(); setTimeout(gonder, 350); setTimeout(gonder, 900);
      setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 2200);
    } catch (e) {}
  }
  function istekGonder() {
    var p = el("grpJoinPlus"); if (!p) return;
    var gid = p.dataset.gid || ""; var L = gid ? CANLI[gid] : null;
    if (!L) { guncelleIsaret(); return; }
    kimlik().then(function (me) {
      if (!me) { bildir("Bağlantı hazır değil, tekrar deneyin"); return; }
      var hedef = [];
      if (L.creator) hedef.push(String(L.creator));
      else if (L.from) hedef.push(String(L.from));
      try {
        var g = gruplar()[gid];
        if (g) {
          var gc = uidBul(g.creator); if (gc && hedef.indexOf(gc) < 0) hedef.push(gc);
          (g.admins || []).forEach(function (a) { var au = uidBul(a); if (au && hedef.indexOf(au) < 0) hedef.push(au); });
        }
      } catch (e) {}
      var payload = { t: "joinreq", from: me, name: adim(), gid: gid, room: L.room, kind: L.kind };
      hedef.forEach(function (u) { if (u && u !== me) istekYolla(u, "joinreq", payload); });
      try { var lc = LIVE_CH[gid]; if (lc) lc.send({ type: "broadcast", event: "live", payload: { t: "joinreq", from: me, name: adim(), gid: gid, room: L.room, kind: L.kind } }); } catch (e) {}
      bildir("Katılma isteği gönderildi · onay bekleniyor");
    });
  }
  function istekAl(q) {
    if (!q || !q.room || !q.from) return;
    if (G.state === "idle" || !G.room || G.room !== q.room) return;
    if (q.from === UID) return;
    if (ISTEK.some(function (x) { return x.from === q.from; })) return;
    ISTEK.push({ from: q.from, name: q.name || "Kullanici", room: q.room, kind: q.kind || G.kind });
    istekGoster();
  }
  function istekGoster() {
    var box = el("grpJoinReq");
    if (!box) { box = document.createElement("div"); box.id = "grpJoinReq"; box.className = "hidden"; document.body.appendChild(box); }
    if (!ISTEK.length) { box.innerHTML = ""; box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    box.innerHTML = ISTEK.map(function (x, i) {
      return '<div class="grp-req"><span class="grp-req-txt"><b class="grp-blink">' + esc(x.name) + '</b> Toplantıya katılmak istiyor</span>' +
        '<button class="ok" data-gi="' + i + '" data-ga="1" title="Kabul et" aria-label="Kabul et">✔</button>' +
        '<button class="no" data-gi="' + i + '" data-ga="0" title="Red et" aria-label="Red et">✖</button></div>';
    }).join("");
    box.querySelectorAll("button[data-gi]").forEach(function (b) {
      b.onclick = function () { istekCevap(parseInt(b.dataset.gi, 10), b.dataset.ga === "1"); };
    });
  }
  function istekCevap(i, kabul) {
    var x = ISTEK[i]; if (!x) return;
    ISTEK.splice(i, 1);
    istekGoster();
    if (kabul) {
      istekYolla(x.from, "joinok", { t: "joinok", room: G.room, kind: G.kind, gid: G.gid, gname: G.gname, creator: G.creator || UID, from: UID, name: adim() });
      bildir((x.name || "Kullanici") + " görüşmeye katılıyor");
    } else {
      istekYolla(x.from, "joinno", { t: "joinno", room: G.room, from: UID });
      bildir((x.name || "Kullanici") + " reddedildi");
    }
  }
  function katilKabul(p) {
    if (!p || !p.room) return;
    if (G.state !== "idle") return;
    G.state = "in"; G.room = p.room; G.kind = p.kind === "video" ? "video" : "audio";
    G.gid = p.gid || ""; G.gname = p.gname || "Grup"; G.creator = p.creator || p.from || null; G.davet = p;
    cevaplaDavet(p);
  }
  function cssKur() {
    if (document.getElementById("grpCallCss")) return;
    var st = document.createElement("style");
    st.id = "grpCallCss";
    st.textContent =
      ".call-overlay.grp-on .call-top{position:absolute !important;top:0 !important;left:0 !important;right:0 !important;bottom:auto !important;z-index:60 !important;}" +
      ".call-overlay.grp-on .call-bar{position:absolute !important;left:auto !important;right:52px !important;bottom:auto !important;top:50% !important;transform:translateY(-50%);display:none !important;flex-direction:column !important;flex-wrap:nowrap !important;justify-content:center;align-items:flex-end;gap:6px;padding:8px !important;width:auto !important;max-height:none !important;overflow:visible !important;background:rgba(6,12,22,.72);border-radius:18px;border:1px solid rgba(255,255,255,.10);z-index:60 !important;}" +
      ".call-overlay.grp-on .call-bar.grp-open{display:flex !important;}" +
      ".call-overlay.grp-on .call-bar .cbtn{flex:0 0 auto;display:flex !important;align-items:center;gap:6px;width:auto !important;height:32px !important;min-height:0 !important;padding:0 9px !important;font-size:15px !important;border-radius:12px !important;}" +
      ".call-overlay.grp-on .call-bar .cbtn .grp-lbl{font-size:11px;font-weight:700;color:#e6eefc;white-space:nowrap;}" +
      ".call-overlay.grp-on #grpMenuBtn{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:50%;border:0;background:#22c55e;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;z-index:70;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.5);padding:0;}" +
      ".call-overlay.grp-on #grpMenuBtn i{display:block;width:4px;height:4px;border-radius:50%;background:#06220f;}" +
      ".call-overlay.grp-on #grpMenuBtn.grp-open{background:#16a34a;}" +
      ".call-overlay.grp-on .self-tile{left:10px !important;top:66px !important;right:auto !important;bottom:auto !important;width:112px !important;height:80px !important;z-index:12 !important;}" +
      ".call-overlay.grp-on .self-tile #fitBtn{position:absolute !important;right:3px;bottom:3px;width:auto !important;height:auto !important;padding:2px 5px !important;font-size:11px !important;line-height:1;opacity:.6;background:rgba(0,0,0,.5) !important;border:0 !important;border-radius:6px;color:#fff !important;z-index:20;}" +
      ".call-overlay.grp-on .call-chat{top:56px !important;bottom:0 !important;padding-right:12px !important;}" +
      "@media(max-width:880px){.call-overlay.grp-on .call-chat{width:100% !important;}}" +
      ".chat-tools{position:relative;}" +
      ".chat-tools .icon-btn.grp-live{color:#ef4444 !important;background:rgba(239,68,68,.20) !important;border-color:rgba(239,68,68,.65) !important;animation:grpBlink .9s infinite !important;}" +
      "@keyframes grpBlink{0%,100%{opacity:1;box-shadow:0 0 0 0 rgba(239,68,68,.65)}50%{opacity:.45;box-shadow:0 0 12px 3px rgba(239,68,68,.55)}}" +
      "#grpJoinPlus{position:absolute;top:100%;left:50%;transform:translateX(-50%);height:24px;padding:0 9px;border-radius:99px;border:0;background:#22c55e;color:#052e16;font-size:11px;font-weight:800;white-space:nowrap;z-index:40;box-shadow:0 4px 12px rgba(0,0,0,.45);cursor:pointer;display:flex;align-items:center;gap:4px;}" +
      "#grpJoinPlus.hidden{display:none !important;}" +
      "#grpLiveLabel{position:absolute;left:50%;top:100%;transform:translateX(-50%);margin-top:2px;background:rgba(239,68,68,.92);color:#fff;font-size:11.5px;font-weight:700;padding:3px 10px;border-radius:99px;white-space:nowrap;z-index:30;pointer-events:none;}" +
      ".chat-head{position:relative;}" +
      "#grpJoinReq{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:100050;display:flex;flex-direction:column;gap:6px;max-width:calc(100vw - 16px);}" +
      "#grpJoinReq.hidden{display:none;}" +
      ".grp-req{display:flex;align-items:center;gap:8px;background:#16283f;color:#eaf2fb;border:1px solid #2c4160;border-radius:14px;padding:8px 10px;box-shadow:0 10px 30px rgba(0,0,0,.55);font-size:13px;line-height:1.3;white-space:nowrap;}" +
      ".grp-req b{color:#22c55e;animation:grpReqBlink .8s infinite;}" +
      "@keyframes grpReqBlink{0%,100%{opacity:1;text-shadow:0 0 10px rgba(34,197,94,.85)}50%{opacity:.35;text-shadow:none}}" +
      ".grp-req button{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:0;font-weight:800;font-size:15px;cursor:pointer;display:grid;place-items:center;padding:0;}" +
      ".grp-req .ok{background:#22c55e;color:#06220f;}" +
      ".grp-req .no{background:#ef4444;color:#fff;}";
    document.head.appendChild(st);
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
  document.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest("#grpJoinPlus")) { e.preventDefault(); e.stopPropagation(); istekGonder(); }
  }, true);
  try { cssKur(); } catch (e) {}
  setTimeout(function () {
    try { uiHazirla(); } catch (e) {}
    LIVE_TIMER = setInterval(function () {
      try {
        if (!client()) return;
        var gs = gruplar(); Object.keys(gs).forEach(function (gid) { canliCh(gid); });
      } catch (e) {}
      try { guncelleIsaret(); } catch (e) {}
      try {
        if (G.state === "live" && G.ch && !Object.keys(G.peers).some(function (k) { return G.peers[k] && G.peers[k].pc; })) gonderSig({ t: "join", from: UID, name: adim() });
      } catch (e) {}
    }, 2000);
  }, 1200);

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
  try { window.P2PCallGrp = window.P2PCallGrp || {}; window.P2PCallGrp.onNotify = bildirimAl; } catch (e) {}
})();
