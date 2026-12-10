/* ==========================================================
   Modul: Admin paneli -> kullanici SESLI ARAMA
   - Profil penceresine "Sesli Ara" dugmesi ekler
   - Supabase Realtime broadcast ile sinyallesme
   - Ham RTCPeerConnection (PeerJS'e bagimli degil)
   Kanal adlari:
     adm_call:<kullaniciId>   -> davet
     admrtc_<...>             -> arama sinyalleri
   ========================================================== */
(function () {
  "use strict";

  var ICE = { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.nextcloud.com:3478" }
  ] };

  /* TURN yapilandirmasi: config.js icine su 3 satiri ekleyin (ucretsiz hesap -> metered.ca)
       turnUrl:"turn:global.relay.metered.ca:443", turnUser:"KULLANICI", turnPass:"SIFRE"
     Verilmezse yalnizca STUN calisir: ayni wifi'de arama olur, mobil veride olmaz. */
  (function () {
    var k = {}; try { k = window.P2P_CONFIG || {}; } catch (e) {}
    if (!k.turnUrl || !k.turnUser || !k.turnPass) return;
    var u = k.turnUser, c = k.turnPass;
    ICE.iceServers.push({ urls: [k.turnUrl, k.turnUrl.replace(":443", ":80")], username: u, credential: c });
    ICE.iceServers.push({ urls: k.turnUrl.replace("turn:", "turns:"), username: u, credential: c });
  })();

  var C = null;
  function cfg() { try { return window.P2P_CONFIG || {}; } catch (e) { return {}; } }
  function sb() {
    if (C) return C;
    var k = cfg();
    if (!k.url || !k.anonKey || !window.supabase) return null;
    C = window.supabase.createClient(k.url, k.anonKey);
    return C;
  }

  var S = { pc: null, stream: null, ch: null, inv: null, room: null, timer: null, t0: 0, muted: false, target: null, ring: null };

  function el(id) { return document.getElementById(id); }

  function uiBaslik(t) { var e = el("acTitle"); if (e) e.textContent = t; }
  function uiDurum(t) { var e = el("acStatus"); if (e) e.textContent = t; }

  function overlay(ad) {
    var old = el("acWrap"); if (old) old.remove();
    var d = document.createElement("div");
    d.id = "acWrap";
    d.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(4,10,22,.82);display:flex;align-items:center;justify-content:center;padding:18px";
    d.innerHTML =
      '<div style="width:100%;max-width:360px;background:#0f1c33;border:1px solid #24395c;border-radius:16px;padding:20px;text-align:center;color:#e8f0ff;font-family:inherit">' +
      '<div style="font-size:13px;letter-spacing:.08em;color:#7f9bc4;text-transform:uppercase">Sesli Arama</div>' +
      '<div id="acTitle" style="font-size:17px;font-weight:600;margin:10px 0 4px">—</div>' +
      '<div id="acStatus" style="font-size:13px;color:#9fb6d6;min-height:20px">—</div>' +
      '<div id="acTimer" style="font-size:26px;font-variant-numeric:tabular-nums;margin:14px 0 18px;color:#25d366">00:00</div>' +
      '<div style="display:flex;gap:10px;justify-content:center">' +
      '<button id="acMute" type="button" style="flex:1;padding:12px;border-radius:12px;border:1px solid #2b4066;background:#16253f;color:#dce8ff;font-size:14px">🎤 Sessiz</button>' +
      '<button id="acEnd" type="button" style="flex:1;padding:12px;border-radius:12px;border:0;background:#dc2626;color:#fff;font-size:14px;font-weight:600">Bitir</button>' +
      '</div></div>';
    document.body.appendChild(d);
    el("acEnd").onclick = function () { bitir("Arama bitirildi"); };
    el("acMute").onclick = function () {
      S.muted = !S.muted;
      if (S.stream) S.stream.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
      el("acMute").textContent = S.muted ? "🔇 Sessiz" : "🎤 Sessiz";
    };
  }

  function sure() {
    if (S.timer) clearInterval(S.timer);
    S.t0 = Date.now();
    S.timer = setInterval(function () {
      var s = Math.floor((Date.now() - S.t0) / 1000);
      var e = el("acTimer");
      if (e) e.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2);
    }, 1000);
  }

  function temizle() {
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.ring) { try { S.ring.stop(); } catch (e) {} S.ring = null; }
    if (S.stream) { try { S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.stream = null; }
    if (S.pc) { try { S.pc.close(); } catch (e) {} S.pc = null; }
    if (S.ch) { try { S.ch.send({ type: "broadcast", event: "sig", payload: { t: "bye" } }); } catch (e) {} try { C.removeChannel(S.ch); } catch (e) {} S.ch = null; }
    if (S.inv) { try { C.removeChannel(S.inv); } catch (e) {} S.inv = null; }
    if (S.to) { clearTimeout(S.to); S.to = null; }
  }

  function bitir(msg) {
    temizle();
    var d = el("acWrap");
    if (d) {
      uiDurum(msg || "Bağlantı kapandı");
      setTimeout(function () { if (el("acWrap")) el("acWrap").remove(); }, 1200);
    }
  }

  async function mikrofon() {
    if (S.stream) return S.stream;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Mikrofon API yok");
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    return S.stream;
  }

  function gonder(payload) {
    if (!S.ch) return;
    try { S.ch.send({ type: "broadcast", event: "sig", payload: payload }); } catch (e) {}
  }

  async function teklifVer() {
    try {
      uiDurum("Bağlanıyor…");
      var st = await mikrofon();
      S.pc = new RTCPeerConnection(ICE);
      st.getTracks().forEach(function (t) { S.pc.addTrack(t, st); });
      S.pc.onicecandidate = function (e) { if (e.candidate) gonder({ t: "ice", c: e.candidate }); };
      S.pc.ontrack = function (e) { sesCal(e.streams[0]); };
      S.pc.onconnectionstatechange = function () {
        if (!S.pc) return;
        if (S.pc.connectionState === "connected") { uiDurum("Bağlandı"); sure(); }
        if (S.pc.connectionState === "failed") bitir("Bağlantı kurulamadı");
      };
      var off = await S.pc.createOffer();
      await S.pc.setLocalDescription(off);
      gonder({ t: "offer", sdp: S.pc.localDescription });
    } catch (e) {
      bitir("Mikrofon/bağlantı hatası: " + (e && e.message ? e.message : e));
    }
  }

  function sesCal(stream) {
    var a = el("acAudio");
    if (!a) {
      a = document.createElement("audio");
      a.id = "acAudio"; a.autoplay = true; a.playsInline = true;
      a.style.display = "none";
      document.body.appendChild(a);
    }
    a.srcObject = stream;
    var p = a.play();
    if (p && p.catch) p.catch(function () {});
  }

  async function onSig(p) {
    if (!p || !p.t) return;
    if (p.t === "hello") { if (!S.pc) teklifVer(); return; }
    if (p.t === "ice") {
      if (!S.pc || !p.c) return;
      try { await S.pc.addIceCandidate(p.c); } catch (e) {}
      return;
    }
    if (p.t === "answer") {
      if (!S.pc) return;
      try { await S.pc.setRemoteDescription(p.sdp); uiDurum("Bağlandı"); sure(); } catch (e) { bitir("Yanıt hatası"); }
      return;
    }
    if (p.t === "bye") { bitir("Karşı taraf kapattı"); }
  }

  async function ara(uid, ad) {
    var c = sb();
    if (!c) { alert("Supabase yapılandırması bulunamadı"); return; }
    var me = "";
    try { var u = await c.auth.getUser(); me = (u && u.data && u.data.user && u.data.user.id) || ""; } catch (e) {}
    overlay(ad || "Kullanıcı");
    uiBaslik(ad || "Kullanıcı");
    uiDurum("Arıyor…");
    S.target = uid;
    var room = "admrtc_" + String(me || "x").slice(0, 8) + "_" + String(uid).slice(0, 8) + "_" + Math.random().toString(36).slice(2, 8);
    S.room = room;

    S.ch = c.channel(room, { config: { broadcast: { self: false } } });
    S.ch.on("broadcast", { event: "sig" }, function (m) { onSig(m.payload); });
    await S.ch.subscribe();

    S.inv = c.channel("adm_call:" + uid, { config: { broadcast: { self: false } } });
    await S.inv.subscribe();
    S.inv.send({ type: "broadcast", event: "invite", payload: { room: room, from: me } });

    S.to = setTimeout(function () { bitir("Cevap yok (45 sn)"); }, 45000);
  }

  /* profil penceresine dugme ekle */
  function dugmeEkle(uid) {
    var body = el("pfBody");
    if (!body || el("pfCallBtn")) return;
    var row = document.createElement("div");
    row.className = "row";
    row.style.cssText = "margin:10px 0;justify-content:flex-end";
    var b = document.createElement("button");
    b.id = "pfCallBtn";
    b.type = "button";
    b.className = "btn primary";
    b.textContent = "\uD83D\uDCDE Sesli Ara";
    b.onclick = function () {
      var nm = "";
      var n = el("pfName");
      if (n && n.value) nm = n.value.trim();
      if (!nm) { var u = el("pfUser"); if (u) nm = u.value.trim(); }
      ara(uid, nm);
    };
    row.appendChild(b);
    body.appendChild(row);
  }

  function sar() {
    var AP = window.AdminProfile;
    if (!AP || typeof AP.open !== "function" || AP.__callSar) return false;
    var orig = AP.open;
    AP.open = function (id) {
      var r = orig.apply(AP, arguments);
      setTimeout(function () { dugmeEkle(id); }, 80);
      setTimeout(function () { dugmeEkle(id); }, 400);
      return r;
    };
    AP.__callSar = true;
    return true;
  }

  var n = 0;
  var t = setInterval(function () { n++; if (sar() || n >= 25) clearInterval(t); }, 500);
  sar();
  window.P2PAdminCall = ara;
  window.P2PAdminCallBitir = bitir;
})();

/* ===== Kullanici tablosuna sesli arama dugmesi ===== */
(function () {
  if (window.__p2pAdmCallRows) return;
  window.__p2pAdmCallRows = 1;

  function uid(tr) { var td = tr.querySelector("[data-prof]"); return td ? String(td.getAttribute("data-prof")) : ""; }
  function uname(tr) { var b = tr.querySelector("b"); return b ? (b.textContent || "").trim() : ""; }

  function dekor() {
    var tb = document.querySelector("#uTable tbody");
    if (!tb) return;
    var rows = tb.querySelectorAll("tr");
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i], id = uid(tr);
      if (!id) continue;
      var acts = tr.querySelector("td.acts");
      if (!acts || acts.querySelector("[data-admcall]")) continue;
      var b = document.createElement("button");
      b.className = "btn xs";
      b.setAttribute("data-admcall", id);
      b.title = "Sesli ara";
      b.textContent = "\uD83D\uDCDE Ara";
      b.style.marginLeft = "4px";
      (function (idc, nm) {
        b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          ev.preventDefault();
          if (typeof window.P2PAdminCall === "function") window.P2PAdminCall(idc, nm || idc);
        });
      })(id, uname(tr));
      acts.appendChild(b);
    }
  }

  function basla() {
    var tb = document.querySelector("#uTable tbody");
    if (tb && !tb.__admCallObs) {
      tb.__admCallObs = new MutationObserver(function () { setTimeout(dekor, 0); });
      tb.__admCallObs.observe(tb, { childList: true, subtree: true });
    }
    dekor();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", basla);
  else basla();
  setInterval(basla, 2000);
})();

/* ===== yedek tarama: dugme her 2 sn'de garantilenir ===== */
(function () {
  if (window.__p2pAdmCallSweep) return;
  window.__p2pAdmCallSweep = 1;
  function ekle() {
    try {
      var tb = document.querySelector("#uTable tbody");
      if (!tb) return;
      var rows = tb.querySelectorAll("tr");
      for (var i = 0; i < rows.length; i++) {
        var tr = rows[i];
        var d = tr.querySelector("[data-prof]");
        if (!d) continue;
        var id = String(d.getAttribute("data-prof") || "");
        if (!id) continue;
        var acts = tr.querySelector("td.acts");
        if (!acts || acts.querySelector("[data-admcall]")) continue;
        var b = document.createElement("button");
        b.className = "btn xs";
        b.setAttribute("data-admcall", id);
        b.title = "Sesli ara";
        b.textContent = "\uD83D\uDCDE Ara";
        b.style.marginLeft = "4px";
        (function (idc, row) {
          b.addEventListener("click", function (ev) {
            ev.stopPropagation();
            ev.preventDefault();
            var bb = row.querySelector("b");
            var nm = bb ? String(bb.textContent || "").trim() : "";
            if (typeof window.P2PAdminCall === "function") window.P2PAdminCall(idc, nm || idc);
          });
        })(id, tr);
        acts.appendChild(b);
      }
    } catch (e) {}
  }
  setInterval(ekle, 2000);
  ekle();
})();
