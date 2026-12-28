/* ==========================================================
   Modul: KULLANICI <-> KULLANICI  sesli / goruntulu arama  (v3)
   - Admin aramasinin CALISAN hattiyla birebir ayni yontem:
        Supabase Realtime broadcast  +  ham RTCPeerConnection
   - PeerJS'e BAGIMLI DEGIL
   - Kanallar:
        p2p_call:<uid>        -> davet (invite) / iptal (cancel)
        p2pcall_<a>_<b>_<r>   -> sinyaller (hello/offer/answer/ice/bye)
   v3 duzeltmeleri:
     1) Arayan kapatinca ZIL HALA CALAN tarafa "cancel" gider  (once gitmiyordu)
     2) ICE: SDP icinde toplanmis candidate'larla gonderilir (trickle yarisi bitti)
     3) Bekleyen candidate listesi pcKur()'da SILINMEZ
     4) Arayan "out" durumunda kilitli kalmiyor -> "live"  (45 sn kendini kapatma bitti)
     5) Teshis: P2PCallV2.durum() ice/conn/cand sayilarini verir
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
  function adim() {
    try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); return (p && (p.nick || p.name)) || ""; } catch (e) { return ""; }
  }
  function say() { try { return S.candIn + "/" + S.candOut; } catch (e) { return "0/0"; } }

  /* --- Arama gecmisi: sohbetten yapilan aramalar da Aramalar sekmesine yazilir --- */
  function logYaz() {
    var L = S.log;
    if (!L) return;
    S.log = null;
    try {
      if (window.P2PFeat && typeof window.P2PFeat.logCall === "function") {
        var ans = !!L.answered;
        var dur = ans && L.answeredAt ? Math.max(0, Math.round((Date.now() - L.answeredAt) / 1000)) : 0;
        window.P2PFeat.logCall({ peer: L.peer, dir: L.dir, answered: ans, durSec: dur, kind: L.kind });
      }
    } catch (e) {}
  }

  var S = { state: "idle", kind: "audio", pc: null, stream: null, ch: null, inv: null, room: null, peer: null,
            timer: null, t0: 0, cand: [], ring: null, out: null, candIn: 0, candOut: 0, gotOffer: false, guard: null, ringT: null, vstream: null };

  /* ---------------- zil ---------------- */
  function zilBasla() {
    if (S.ring) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC(), dur = true;
      try { if (ctx.state === "suspended") ctx.resume(); } catch (e) {}
      try { var _uz = function () { try { if (ctx.state === "suspended") ctx.resume(); } catch (e) {} };
        document.addEventListener("pointerdown", _uz, true); document.addEventListener("touchstart", _uz, true); document.addEventListener("keydown", _uz, true);
        setTimeout(function () { document.removeEventListener("pointerdown", _uz, true); document.removeEventListener("touchstart", _uz, true); document.removeEventListener("keydown", _uz, true); }, 60000); } catch (e) {}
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
  function zilDur() { if (S.ring) { try { S.ring.stop(); } catch (e) {} S.ring = null; } try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {} ckCall("clear"); }

  /* --- native kopru (CallKeep): arka planda ekrani uyandir + zil --- */
  function CK() { try { var c = window.Capacitor; return (c && c.Plugins && c.Plugins.CallKeep) || null; } catch (e) { return null; } }
  function ckCall(m, o) {
    try {
      var p = CK(); if (!p || typeof p[m] !== "function") return false;
      var r = p[m](o || {});
      if (r && typeof r.catch === "function") r.catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  function ckStart() { return ckCall("start"); }

  /* --- olu/bitmis aramayi tespit et: ag koptu, karsi taraf bye gonderemedi --- */
  function aramaOluMu() {
    try {
      if (S.state === "idle") return false;
      if (!el("cv2Wrap")) return true;
      if (S.state === "live" || S.state === "out") {
        if (!S.pc) {
          if (S.state !== "live") return false;
          /* cevap verildi ama teklif henuz gelmedi -> hemen olu sayma */
          if (!S.liveT0) S.liveT0 = Date.now();
          return (Date.now() - S.liveT0) > 20000;
        }
        S.liveT0 = 0;
        var cs = S.pc.connectionState || S.pc.iceConnectionState || "";
        if (cs === "failed" || cs === "closed") return true;
        if (cs === "disconnected") {
          var simdi = Date.now();
          if (!S.kopmaT0) S.kopmaT0 = simdi;
          if (simdi - S.kopmaT0 > 12000) return true;
        } else { S.kopmaT0 = 0; }
      }
      return false;
    } catch (e) { return false; }
  }
  function oluAramayiKapat() {
    try {
      if (S.state === "idle") return false;
      if (!aramaOluMu()) return false;
      try { if (S.ch) S.ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } }); } catch (e) {}
      temizle(); kapatUI();
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- arayuz ---------------- */
  function kapatUI() { var d = el("cv2Wrap"); if (d && d.remove) d.remove(); }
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
  /* --- otomatik oynatma: reddedilirse ilk dokunusta tekrar dene --- */
  function oynat(m) {
    if (!m) return;
    var p = null;
    try { p = m.play(); } catch (e) { p = null; }
    if (p && p.catch) p.catch(function () {
      S.kuyruk = S.kuyruk || [];
      if (S.kuyruk.indexOf(m) < 0) S.kuyruk.push(m);
      oynatKanca();
    });
  }
  function oynatKanca() {
    if (S.kanca) return;
    S.kanca = true;
    var f = function () {
      var q = S.kuyruk || [];
      S.kuyruk = [];
      for (var i = 0; i < q.length; i++) { try { q[i].play(); } catch (e) {} }
      document.removeEventListener("touchstart", f, true);
      document.removeEventListener("click", f, true);
      document.removeEventListener("pointerdown", f, true);
      S.kanca = false;
    };
    document.addEventListener("touchstart", f, true);
    document.addEventListener("click", f, true);
    document.addEventListener("pointerdown", f, true);
  }
  function sesEl() {
    var a = el("cv2Audio");
    if (!a) {
      a = document.createElement("audio");
      a.id = "cv2Audio";
      a.autoplay = true;
      a.setAttribute("playsinline", "");
      a.style.display = "none";
      document.body.appendChild(a);
    }
    return a;
  }
  function gorselBekle(r) {
    setTimeout(function () {
      if (!r || !r.isConnected) return;
      if (r.videoWidth > 0) return;
      try { var s = r.srcObject; r.srcObject = null; r.srcObject = s; } catch (e) {}
      oynat(r);
      setTimeout(function () {
        if (!r || !r.isConnected) return;
        if (r.videoWidth > 0) return;
        if (S.state === "live") durum("Goruntu gelmedi (ag/kodek)");
      }, 2500);
    }, 3500);
  }
  function medyaBagla(stream) {
    if (!stream) return;
    S.uzak = stream;
    var hasVid = false, hasAud = false;
    try { hasVid = !!(stream.getVideoTracks && stream.getVideoTracks().length); } catch (e) {}
    try { hasAud = !!(stream.getAudioTracks && stream.getAudioTracks().length); } catch (e) {}
    var r = el("cv2Remote");
    if (!r && hasVid) {
      try {
        r = document.createElement("video"); r.id = "cv2Remote";
        r.setAttribute("playsinline", ""); r.setAttribute("webkit-playsinline", "");
        var wv = el("cv2Wrap");
        if (wv) { var actv = wv.querySelector(".cv3-act"); if (actv) wv.insertBefore(r, actv); else wv.appendChild(r); }
      } catch (e) { r = null; }
    }
    if (r) {
      /* sira onemli: once oznitelikler, sonra srcObject */
      r.setAttribute("playsinline", "");
      r.setAttribute("webkit-playsinline", "");
      r.autoplay = true;
      r.muted = true;                 /* gorsel garanti - ses ayri elemanda */
      r.controls = false;
      try { if (r.srcObject !== stream) r.srcObject = stream; } catch (e) {}
      oynat(r);
      gorselBekle(r);
    }
    var a = sesEl();
    if (a && (hasAud || !hasVid)) { try { if (a.srcObject !== stream) a.srcObject = stream; } catch (e) {} oynat(a); }
  }

  /* ---------------- bitirme ---------------- */
  function temizle() {
    S.liveT0 = 0;
    if (S.ringT) { clearTimeout(S.ringT); S.ringT = null; }
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.invRepeat) { clearInterval(S.invRepeat); S.invRepeat = null; }
    if (S.out) { clearTimeout(S.out); S.out = null; }
    if (S.guard) { clearTimeout(S.guard); S.guard = null; }
    if (S.pc) { try { S.pc.close(); } catch (e) {} S.pc = null; }
    if (S.stream) { try { S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.stream = null; }
    if (S.vstream) { try { S.vstream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.vstream = null; }
    try { window.__p2pCallKind = ""; } catch (e) {}
    if (S.ch) {
      try { S.ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } }); } catch (e) {}
      try { client().removeChannel(S.ch); } catch (e) {}
      S.ch = null;
    }
    if (S.inv) { try { client().removeChannel(S.inv); } catch (e) {} S.inv = null; }
    zilDur();
    if (!document.hidden) ckCall("stop");
    S.state = "idle"; S.room = null; S.peer = null; S.cand = []; S.gotOffer = false;
    S.candIn = 0; S.candOut = 0;
  }
  function bitir(msg) {
    logYaz();
    var wasRinging = (S.state === "out");     /* arayan, karsi taraf hala ZIL caliyor */
    var peer = S.peer, c = client();
    /* once var olan davet kanali (hala abone) uzerinden iptal */
    if (wasRinging && S.inv) {
      try { S.inv.send({ type: "broadcast", event: "invite", payload: { t: "cancel" } }); } catch (e) {}
    }
    temizle();
    /* --- KRITIK: karsi taraf "p2p_call:<UUID>" kanalini dinler. Sohbet anahtari
       UUID degilse eski kanal ona ULASMAZ; hem peer hem UUID kanalina birkac kez iptal gonder. --- */
    if (wasRinging && peer && c) {
      var topics = ["p2p_call:" + peer];
      try { var u = uidBul(peer); if (u && u !== peer) topics.push("p2p_call:" + u); } catch (e) {}
      topics.forEach(function (topic) {
        try {
          var ic = c.channel(topic, { config: { broadcast: { self: false } } });
          ic.subscribe().then(function () {
            var n = 0;
            (function go() {
              try { ic.send({ type: "broadcast", event: "invite", payload: { t: "cancel" } }); } catch (e) {}
              n++;
              if (n < 3) setTimeout(go, 900);
            })();
            setTimeout(function () { try { c.removeChannel(ic); } catch (e) {} }, 3800);
          }).catch(function () {});
        } catch (e) {}
      });
    }
    var d = el("cv2Wrap");
    if (d) { durum(msg || "Kapandi"); setTimeout(function () { if (el("cv2Wrap")) el("cv2Wrap").remove(); }, 1100); }
  }

  function gonder(p) { if (!S.ch) return; try { if (p && !p.lang) { try { p.lang = (window.P2PCaptions && window.P2PCaptions.myLang) ? window.P2PCaptions.myLang() : ""; } catch (e0) {} } S.ch.send({ type: "broadcast", event: "sig", payload: p }); S.candOut++; } catch (e) {} }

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

  /* SDP'ye candidate'lari gom: trickle yarisi tamamen biter */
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

  function pcKur() {
    var pc = new RTCPeerConnection(ICE);
    /* S.cand SILINMEZ - offer gelmeden once gelen candidate'lar korunur */
    pc.onicecandidate = function (e) { if (e.candidate) gonder({ t: "ice", c: e.candidate }); };
    pc.ontrack = function (e) {
      var st = (e.streams && e.streams[0]) ? e.streams[0] : null;
      if (!st) { try { st = new MediaStream(); st.addTrack(e.track); } catch (x) { st = null; } }
      if (st) medyaBagla(st);
    };
    pc.onconnectionstatechange = function () {
      if (!S.pc) return;
      var st = S.pc.connectionState;
      if (st === "connected") {
        if (S.state === "out") S.state = "live";
        if (S.out) { clearTimeout(S.out); S.out = null; }
        if (S.guard) { clearTimeout(S.guard); S.guard = null; }
        durum("Baglandi");
        if (!S.timer) sureBasla();
      }
      if (st === "failed") bitir("Baglanti kurulamadi (ICE)");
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
    S.state = "out"; S.kind = kind; S.peer = hedef; S.candIn = 0; S.candOut = 0;
    try { window.__p2pCapPeerId = String(hedef); } catch (e) {}
    S.log = { peer: hedef, dir: "out", answered: false, kind: kind, answeredAt: 0 };
    var vid = kind === "video";
    overlay(kind, hedefAd || hedef.slice(0, 8));
    var endB = el("cv2End"); if (endB) endB.onclick = function () { bitir("Arama kapatildi"); };
    durum("Araniyor...");

    try { S.stream = await medyaAl(kind); }
    catch (e) { bitir("Mikrofon/kamera izni yok"); return; }
    if (!S.stream) { bitir("Mikrofon/kamera izni yok"); return; }

    var loc = el("cv2Local"); if (loc) { loc.srcObject = S.stream; var p = loc.play(); if (p && p.catch) p.catch(function () {}); }

    var room = "p2pcall_" + me.slice(0, 8) + "_" + hedef.slice(0, 8) + "_" + Math.random().toString(36).slice(2, 8);
    S.room = room;

    S.ch = c.channel(room, { config: { broadcast: { self: false } } });
    S.ch.on("broadcast", { event: "sig" }, async function (m) {
      try { var __ccl = m && m.payload && m.payload.lang; if (__ccl) window.__p2pCapPeerLang = String(__ccl); if (S.peer) window.__p2pCapPeerId = String(S.peer); } catch (e) {}
      var p = m && m.payload; if (!p || !p.t) return;
      if (!S.pc && p.t !== "hello") { if (p.t === "bye") bitir("Karsi taraf kapatti"); return; }
      if (p.t === "hello") {
        if (S.pc) return;                       /* ikinci hello -> yoksay */
        try {
          durum("Baglaniyor...");
          S.pc = pcKur();
          S.stream.getTracks().forEach(function (t) { S.pc.addTrack(t, S.stream); });
          var off = await S.pc.createOffer();
          await S.pc.setLocalDescription(off);
          await iceTopla(S.pc);                 /* candidate'lar SDP'ye gomuldu */
          gonder({ t: "offer", sdp: S.pc.localDescription, video: vid });
          /* yanit gelmezse teklifi bir kez daha gonder */
          S.guard = setTimeout(function () {
            if (S.pc && !S.pc.remoteDescription && S.state === "out") {
              durum("Baglaniyor... (tekrar)");
              gonder({ t: "offer", sdp: S.pc.localDescription, video: vid });
            }
          }, 3500);
        } catch (e) { bitir("Teklif hatasi"); }
        return;
      }
      if (p.t === "answer") {
        if (!S.pc) return;
        if (S.pc.signalingState === "have-local-offer") { try { await S.pc.setRemoteDescription(p.sdp); } catch (e) { bitir("Yanit hatasi"); } return; }
        if (S.pc.remoteDescription) return;
        try { await S.pc.setRemoteDescription(p.sdp); } catch (e) { bitir("Yanit hatasi"); }
        return;
      }
      if (p.t === "ice") {
        if (!S.pc || !p.c) return;
        if (S.pc.remoteDescription) { try { await S.pc.addIceCandidate(p.c); S.candIn++; } catch (e) {} }
        else { S.cand.push(p.c); S.candIn++; }
        return;
      }
      if (p.t === "bye") { bitir("Karsi taraf kapatti"); return; }
    });
    await S.ch.subscribe();

    S.inv = c.channel("p2p_call:" + hedef, { config: { broadcast: { self: false } } });
    await S.inv.subscribe();
    try {
      S.inv.send({ type: "broadcast", event: "invite", payload: { room: room, from: me, name: adim(), video: vid, kind: kind, lang: ((window.P2PCaptions && window.P2PCaptions.myLang) ? window.P2PCaptions.myLang() : "") } });
    } catch (e) {}
    /* uygulamasi kapaliysa: FCM push ile uyandir + 5 sn'de bir daveti tekrarla */
    try { davetPush(hedef, room, kind, adim()); } catch (e) {}
    S.invRepeat = setInterval(function () {
      if (S.state !== "out" || !S.inv) return;
      try { S.inv.send({ type: "broadcast", event: "invite", payload: { room: room, from: me, name: adim(), video: vid, kind: kind, lang: ((window.P2PCaptions && window.P2PCaptions.myLang) ? window.P2PCaptions.myLang() : "") } }); } catch (e) {}
    }, 5000);

    S.out = setTimeout(function () { if (S.state === "out") bitir("Cevap yok (45 sn)"); }, 45000);
  }


  /* ---------------- sesli aramada kamerayi ac (ses kesilmeden) ---------------- */
  async function kameraAc() {
    try {
      if (S.state !== "live" && S.state !== "out") return { ok: false, error: "Arama yok" };
      if (!S.pc) return { ok: false, error: "Baglanti yok" };
      if (S.vstream) return { ok: true, already: true };
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { ok: false, error: "Kamera desteklenmiyor" };
      var vs = null;
      try { vs = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } }); }
      catch (e1) { try { vs = await navigator.mediaDevices.getUserMedia({ video: true }); } catch (e2) { vs = null; } }
      if (!vs || !vs.getVideoTracks || !vs.getVideoTracks().length) return { ok: false, error: "Kamera izni yok" };
      S.vstream = vs;
      /* yerel onizleme (ses track'leri korunur) */
      try {
        var loc = el("cv2Local");
        if (!loc) {
          loc = document.createElement("video"); loc.id = "cv2Local"; loc.setAttribute("playsinline", ""); loc.autoplay = true; loc.muted = true;
          var w0 = el("cv2Wrap"); if (w0) w0.appendChild(loc);
        }
        var mix = new MediaStream();
        if (S.stream) S.stream.getAudioTracks().forEach(function (t) { try { mix.addTrack(t); } catch (e) {} });
        vs.getVideoTracks().forEach(function (t) { try { mix.addTrack(t); } catch (e) {} });
        if (loc) { loc.srcObject = mix; var p = loc.play(); if (p && p.catch) p.catch(function () {}); }
      } catch (e) {}
      /* ses track'lerine dokunmadan yalnizca video track'ini ekle */
      try { S.pc.addTrack(vs.getVideoTracks()[0], vs); } catch (e) { return { ok: false, error: "Track eklenemedi" }; }
      S.kind = "video";
      try { window.__p2pCallKind = "video"; } catch (e) {}
      /* yeniden muzakere: offer -> karsi taraf answer */
      try {
        var off = await S.pc.createOffer();
        await S.pc.setLocalDescription(off);
        await iceTopla(S.pc);
        gonder({ t: "offer", sdp: S.pc.localDescription, video: true, reneg: true });
      } catch (e3) { return { ok: false, error: "Teklif hatasi" }; }
      return { ok: true };
    } catch (e) { return { ok: false, error: "Kamera acilamadi" }; }
  }

  /* ---------------- cevaplayan ---------------- */
  function gelenEkran(room, kind, ad, from) {
    S.state = "in"; S.room = room; S.kind = kind;
    if (from) S.peer = from;
    S.log = { peer: from || S.peer || "", dir: "in", answered: false, kind: kind, answeredAt: 0 };
    overlay(kind, ad || "Kullanici");
    var a = el("cv2Accept"), d = el("cv2Decline"), e = el("cv2End");
    if (a) { a.style.display = "block"; a.onclick = function () { cevapla(room, kind); }; }
    if (d) { d.style.display = "block"; d.onclick = function () { reddet(room); }; }
    if (e) e.style.display = "none";
    durum("Gelen arama");
    if (!(document.hidden && ckCall("incoming", { room: room, kind: kind, name: ad || "Kullanici", from: from || "" }))) zilBasla();
    if (S.ringT) clearTimeout(S.ringT);
    S.ringT = setTimeout(function () { if (S.state === "in") { zilDur(); bitir("Cevap yok"); } }, 45000);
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
    if (S.state === "live") return;
    S.state = "live"; S.liveT0 = Date.now(); S.kind = kind; S.room = room; S.candIn = 0; S.candOut = 0; S.gotOffer = false;
    var a = el("cv2Accept"), d = el("cv2Decline"), e = el("cv2End");
    if (a) a.style.display = "none";
    if (d) d.style.display = "none";
    if (e) { e.style.display = "block"; e.onclick = function () { bitir("Arama kapatildi"); }; }
    durum("Baglaniyor...");

    try { S.stream = await medyaAl(kind); }
    catch (err) { bitir("Mikrofon/kamera izni yok"); return; }
    if (!S.stream) { bitir("Mikrofon/kamera izni yok"); return; }
    if (S.log) { S.log.answered = true; S.log.answeredAt = Date.now(); }
    var loc = el("cv2Local"); if (loc) { loc.srcObject = S.stream; var p = loc.play(); if (p && p.catch) p.catch(function () {}); }

    S.ch = c.channel(room, { config: { broadcast: { self: false } } });
    S.ch.on("broadcast", { event: "sig" }, async function (m) {
      var p = m && m.payload; if (!p || !p.t) return;
      if (p.t === "offer") {
        if (p.reneg && S.pc) {
          try {
            await S.pc.setRemoteDescription(p.sdp);
            for (var ri = 0; ri < S.cand.length; ri++) { try { await S.pc.addIceCandidate(S.cand[ri]); } catch (e) {} }
            S.cand = [];
            var rans = await S.pc.createAnswer();
            await S.pc.setLocalDescription(rans);
            await iceTopla(S.pc);
            gonder({ t: "answer", sdp: S.pc.localDescription, reneg: true });
          } catch (er) {}
          return;
        }
        if (S.gotOffer) return;                 /* mukerrer teklif -> yoksay */
        S.gotOffer = true;
        try {
          if (!S.pc) S.pc = pcKur();            /* S.cand korunur */
          S.stream.getTracks().forEach(function (t) { S.pc.addTrack(t, S.stream); });
          await S.pc.setRemoteDescription(p.sdp);
          for (var i = 0; i < S.cand.length; i++) { try { await S.pc.addIceCandidate(S.cand[i]); } catch (e) {} }
          S.cand = [];
          var ans = await S.pc.createAnswer();
          await S.pc.setLocalDescription(ans);
          await iceTopla(S.pc);
          gonder({ t: "answer", sdp: S.pc.localDescription });
        } catch (err) { S.gotOffer = false; bitir("Yanit olusturulamadi"); }
        return;
      }
      if (p.t === "ice") {
        if (!p.c) return;
        if (S.pc && S.pc.remoteDescription) { try { await S.pc.addIceCandidate(p.c); S.candIn++; } catch (e) {} }
        else { S.cand.push(p.c); S.candIn++; }
        return;
      }
      if (p.t === "bye") { bitir("Karsi taraf kapatti"); }
    });
    await S.ch.subscribe();
    gonder({ t: "hello" });
  }

  /* ---------------- gelen davet dinleyicisi ---------------- */
  async function dinle() {
    if (DINLIYOR) return false;
    DINLIYOR = true;
    try {
      var c = client(); if (!c) return false;
      var id = await kimlik(); if (!id) return false;
      if (INVCH) { try { c.removeChannel(INVCH); } catch (e) {} INVCH = null; }
      INVCH = c.channel("p2p_call:" + id, { config: { broadcast: { self: false } } });
      INVCH.on("broadcast", { event: "invite" }, function (m) {
      try { if (m && m.payload && m.payload.lang) window.__p2pCapPeerLang = String(m.payload.lang); if (m && m.payload && m.payload.from) window.__p2pCapPeerId = String(m.payload.from); } catch (e) {}
        var p = m && m.payload; if (!p) return;
        /* --- YENI: arayan vazgecti -> zili sustur, ekrani kapat --- */
        if (p.t === "cancel") {
          if (S.state === "in") { zilDur(); bitir("Arama iptal edildi"); }
          return;
        }
        if (!p.room) return;
        if (S.state === "live") return;          /* arama surerken tekrar davet -> yoksay */
        davetTemizle();
        if (S.state !== "idle") { if (!oluAramayiKapat()) return; }
        if (el("cv2Wrap")) kapatUI();
        gelenEkran(p.room, p.video ? "video" : "audio", p.name || "Kullanici", p.from);
      });
      await INVCH.subscribe();
      if (document.hidden) ckStart();
      return true;
    } catch (e) { return false; }
    finally { DINLIYOR = false; }
  }


  /* ---------- KAPALI UYGULAMAYA ARAMA (FCM push + bekleyen davet) ---------- */
  var PEND_KEY = "p2p_call_pending";
  function uidBul(peer) {
    try {
      var raw = localStorage.getItem("p2p_contacts");
      var c = raw ? JSON.parse(raw) : {};
      if (c && c[peer] && c[peer].profileId) return String(c[peer].profileId);
      if (c && c[peer] && /^[0-9a-f-]{36}$/i.test(peer)) return peer;
    } catch (e) {}
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(peer||""))) return String(peer);
    return "";
  }
  function davetPush(peer, room, kind, ad) {
    try {
      var cl = client(); if (!cl || !cl.functions) return;
      var to = uidBul(peer); if (!to) return;
      var me = UID || "";
      cl.functions.invoke("send-push", { body: { table: "calls", record: {
        recipient_id: to, sender_id: me, body: (ad || "Bir kullanici") + " sizi " + (kind === "video" ? "goruntulu" : "sesli") + " ariyor",
        kind: "call", call_room: room, call_kind: kind, call_name: ad || "", call_from: me
      } } }).catch(function () {});
    } catch (e) {}
  }
  function davetKaydet(from, room, kind, ad) {
    try { localStorage.setItem(PEND_KEY, JSON.stringify({ from: from, room: room, kind: kind, name: ad || "", ts: Date.now() })); } catch (e) {}
  }
  function davetBekleyen() {
    try {
      var p = JSON.parse(localStorage.getItem(PEND_KEY) || "null");
      if (!p) return null;
      if (Date.now() - (p.ts || 0) > 60000) { localStorage.removeItem(PEND_KEY); return null; }
      return p;
    } catch (e) { return null; }
  }
  function davetTemizle() { try { localStorage.removeItem(PEND_KEY); } catch (e) {} }
  /* uygulama bildirime dokunularak acildiysa veya gec kalan davet varsa katil */
  async function bekleyeniAc() {
    if (S.state !== "idle") { if (!oluAramayiKapat()) return false; }
    var p = davetBekleyen(); if (!p || !p.room) return false;
    try {
      await dinle();
      if (S.state !== "idle") { if (!oluAramayiKapat()) return false; }
      if (el("cv2Wrap")) kapatUI();
      davetTemizle();
      gelenEkran(p.room, p.kind === "video" ? "video" : "audio", p.name || "Kullanici", p.from);
      return true;
    } catch (e) { return false; }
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
  var t = setInterval(function () {
    n++;
    dinle().then(function (ok) { if (ok || n >= 30) clearInterval(t); });
  }, 2500);
  setTimeout(function () { dinle().then(function(){ try { bekleyeniAc(); } catch (e) {} }); }, 800);
  setInterval(function () { try { if (S.state === "idle") bekleyeniAc(); } catch (e) {} }, 1500);
  setInterval(function () { try { oluAramayiKapat(); } catch (e) {} }, 4000);
  window.addEventListener("p2p-call-wake", function () { try { bekleyeniAc(); } catch (e) {} });
  document.addEventListener("visibilitychange", function () {
    try {
      if (document.hidden) { ckStart(); return; }
      if (S.state === "idle") ckCall("stop");
      dinle(); bekleyeniAc();
    } catch (e) {}
  });

  window.P2PCallV2 = {
    ara: ara, bitir: bitir, dinle: dinle, cevapla: cevapla, reddet: reddet, kameraAc: kameraAc,
    bekleyeniAc: bekleyeniAc, davetKaydet: davetKaydet, davetPush: davetPush,
    durum: function () {
      return {
        state: S.state, kind: S.kind, room: S.room,
        ice: S.pc ? S.pc.iceConnectionState : "-",
        conn: S.pc ? S.pc.connectionState : "-",
        sig: S.pc ? S.pc.signalingState : "-",
        candIn: S.candIn, candOut: S.candOut, pending: S.cand.length
      };
    }
  };
})();
