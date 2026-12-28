/* QR ile bilgisayara giris (t7)
   - Bilgisayar (giris ekrani): QR gosterir -> P2PWEB:<kod>
   - Telefon: ana ekrandaki QR dugmesi kamerayi acar, kodu okur, oturumu + telefonu gonderir
   - Bilgisayar oturumu acik kaldigi sure boyunca telefonda QR dugmesinde kirmizi sayac gorunur;
     dokununca bagli bilgisayar bilgisi + "oturumu kapat" sorusu acilir.
*/
(function () {
  "use strict";
  var CFG = window.P2P_CONFIG || {};
  var SB_URL = CFG.url || "https://uvzopmkttkcrtdlrkhmw.supabase.co";
  var SB_KEY = CFG.anonKey || "";
  var PFX = "P2PWEB:";
  var rt = null, acCl = null;

  function rtc() {
    if (!rt) rt = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    return rt;
  }
  function authClient() {
    if (!acCl) acCl = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    return acCl;
  }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function sbRpc(name, body) {
    try {
      if (!SB_KEY || !window.fetch) return Promise.resolve(null);
      return fetch(SB_URL + "/rest/v1/rpc/" + name, {
        method: "POST",
        headers: { "apikey": SB_KEY, "Authorization": "Bearer " + SB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      }).then(function (r) {
        if (!r || !r.ok) return null;
        return r.text().then(function (t) { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } });
      }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function sessObj() {
    try {
      for (var k in localStorage) {
        if (/^sb-.*-auth-token$/.test(k)) {
          var v = JSON.parse(localStorage.getItem(k) || "null");
          if (v && v.access_token) return v;
        }
      }
    } catch (e) {}
    return null;
  }
  function hasSession() { var s = sessObj(); return !!(s && s.access_token); }
  function b64d(s) {
    try {
      s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      return decodeURIComponent(escape(atob(s)));
    } catch (e) { return ""; }
  }
  function uid() {
    var s = sessObj(); if (!s || !s.access_token) return "";
    try { var p = JSON.parse(b64d(s.access_token.split(".")[1])); return (p && p.sub) || ""; } catch (e) { return ""; }
  }
  function code8() {
    var a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    var r = null;
    try { r = (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(8)) : null; } catch (e) {}
    for (var i = 0; i < 8; i++) s += a[(r ? r[i] : Math.floor(Math.random() * 256)) % a.length];
    return s;
  }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function deviceName() {
    var ua = navigator.userAgent || "";
    var os = /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iPhone" : "Bilgisayar";
    var br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Tarayici";
    return br + " \u00b7 " + os;
  }
  function timeAgo(t) {
    var d = Math.max(0, Math.round((Date.now() - (t || Date.now())) / 1000));
    if (d < 60) return "az once";
    var m = Math.round(d / 60); if (m < 60) return m + " dk once";
    var h = Math.round(m / 60); if (h < 24) return h + " sa once";
    return Math.round(h / 24) + " gun once";
  }

  /* ---------- stil ---------- */
  function css() {
    if (document.getElementById("qrLoginCss")) return;
    var s = document.createElement("style");
    s.id = "qrLoginCss";
    s.textContent = [
      "#qrDesk{position:fixed;inset:0;z-index:9992;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(3,7,15,.84);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);font:13px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
      "#qrDesk .qrd-card{width:100%;max-width:400px;max-height:calc(100% - 16px);overflow:auto;background:#121b2b;border:1px solid rgba(120,150,200,.32);border-radius:22px;padding:24px 22px 18px;color:#e9eef7;text-align:center;box-shadow:0 28px 80px rgba(0,0,0,.65)}",
      "#qrDesk .qrd-ic{font-size:30px;line-height:1;margin-bottom:10px}",
      "#qrDesk .qrd-t{font-weight:800;font-size:18px;line-height:1.3;margin-bottom:8px}",
      "#qrDesk .qrd-sub{color:#93a4bd;font-size:13px;margin-bottom:16px}",
      "#qrDesk .qrd-box{background:#fff;border-radius:14px;padding:12px;display:flex;align-items:center;justify-content:center;margin:0 auto;width:264px;max-width:100%;min-height:200px}",
      "#qrDesk .qrd-box img,#qrDesk .qrd-box canvas{display:block;max-width:100%}",
      "#qrDesk .qrd-st{color:#bcd8f7;font-size:12.5px;margin-top:12px;min-height:18px;position:sticky;bottom:0;background:#121b2b;padding:6px 0;z-index:2}",
      "#qrDesk .qrd-btn{width:100%;margin-top:12px;padding:11px;border-radius:12px;border:1px solid rgba(120,150,200,.35);background:#1a2536;color:#e9eef7;font:600 13px system-ui,sans-serif;cursor:pointer}",
      "#qrDesk .qrd-link{display:block;width:100%;margin-top:10px;padding:8px;background:transparent;border:0;color:#8fb4e8;font:600 12.5px system-ui,sans-serif;cursor:pointer;text-decoration:underline}",
      "#qrMini{position:fixed;right:16px;bottom:16px;z-index:9991;padding:10px 14px;border-radius:999px;border:1px solid rgba(120,150,200,.35);background:#162234;color:#dbe7f7;font:700 12.5px system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.45)}",
      "#qrScanWrap{position:fixed;inset:0;z-index:10050;background:#05080f;display:flex;flex-direction:column;color:#e9eef7;font:14px/1.45 system-ui,sans-serif}",
      "#qrScanWrap .qrs-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#0d1522;border-bottom:1px solid rgba(120,150,200,.2)}",
      "#qrScanWrap .qrs-head b{font-size:15px}",
      "#qrScanWrap #qrScanX{width:38px;height:38px;border-radius:12px;border:1px solid rgba(120,150,200,.3);background:#1a2536;color:#e9eef7;font-size:16px;cursor:pointer}",
      "#qrScanWrap .qrs-view{flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#000}",
      "#qrScanWrap video{width:100%;height:100%;object-fit:cover}",
      "#qrScanWrap .qrs-st{padding:12px 16px;text-align:center;color:#bcd8f7;font-size:13px;background:#0d1522;border-top:1px solid rgba(120,150,200,.2)}",
      "#myQrBtn{position:relative!important;overflow:visible!important}",
      "#qrDeskBadge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#ef4444;color:#fff;font:700 11px/18px system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 0 0 2px #0b1220;pointer-events:none;z-index:6}",
      "#qrSessPop{position:fixed;inset:0;z-index:10060;background:rgba(3,7,15,.72);display:flex;align-items:center;justify-content:center;padding:18px;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
      "#qrSessPop .qsp-card{width:100%;max-width:380px;background:#131c2e;border:1px solid #2a3a55;border-radius:16px;padding:18px;color:#e9eef7;box-shadow:0 22px 60px rgba(0,0,0,.6)}",
      "#qrSessPop h3{margin:0 0 12px;font-size:17px}",
      "#qrSessPop .qsp-row{background:#0e1626;border:1px solid #233149;border-radius:12px;padding:11px 12px;margin-bottom:10px}",
      "#qrSessPop .qsp-dev{font-weight:700;font-size:14px;color:#dbe7f7}",
      "#qrSessPop .qsp-meta{font-size:12px;color:#93a4bd;margin-top:3px}",
      "#qrSessPop .qsp-q{margin:12px 0 14px;font-size:14px;color:#e9eef7}",
      "#qrSessPop .qsp-btns{display:flex;gap:10px}",
      "#qrSessPop button{flex:1;padding:12px;border-radius:10px;border:0;font:700 14px system-ui,sans-serif;cursor:pointer}",
      "#qrSessPop .qsp-yes{background:#dc2626;color:#fff}",
      "#qrSessPop .qsp-no{background:#1a2536;color:#e9eef7;border:1px solid #33476a}"
    ].join("");
    document.head.appendChild(s);
  }

  /* ---------- bilgisayar tarafi: QR kart ---------- */
  var curCode = "", ch = null, timer = null, deskPoll = null, deskApplied = false;
  function setSt(t) { var e = document.getElementById("qrDeskSt"); if (e) e.textContent = t; }
  function stopDesk() {
    if (timer) { clearInterval(timer); timer = null; }
    if (deskPoll) { clearInterval(deskPoll); deskPoll = null; }
    if (ch) { try { rtc().removeChannel(ch); } catch (e) {} ch = null; }
  }
  function listenDesk() {
    var c = rtc();
    if (ch) { try { c.removeChannel(ch); } catch (e) {} }
    ch = c.channel("p2p_qr_" + curCode, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "sess" }, function (m) {
      var p = (m && m.payload) || {};
      if (p.code !== curCode || !p.access_token) return;
      if (deskApplied) return; deskApplied = true;
      setSt("Oturum alindi, aciliyor...");
      try { sendAck(p, true, "received"); } catch(e) {}
      try { applySession(p); } catch (e) { /* applySession handles ack */ }
    });
    try { ch.subscribe(function (st) { if (st === "SUBSCRIBED" && document.getElementById("qrDesk") && !/alindi|aciliyor/.test((document.getElementById("qrDeskSt") || {}).textContent || "")) setSt("QR bekleniyor..."); }); } catch (e) {}
  }
  function sendAck(p, ok, err) {
    try { if (ch) ch.send({ type: "broadcast", event: "ack", payload: { code: curCode, sid: (p && p.sid) || "", ok: !!ok, err: String(err || "") } }); } catch (e) {}
  }
  function applySession(p) {
    /* Telefondan gelen oturum + telefon numarasi + oturum kimligi */
    var acode = (p && p.code) || curCode;
    function ackRest(ok, msg) { try { sbRpc("qr_ack", { p_code: acode, p_ok: !!ok, p_err: String(msg || "") }); } catch (e) {} }
    try {
      if (p.phone) localStorage.setItem("p2p_qr_phone", String(p.phone));
      lsSet("p2p_qr_comp", { sid: p.sid || ("S" + code8()), at: Date.now(), name: deviceName() });
    } catch (e) {}
    try {
      var _oldK = [];
      for (var _oi = localStorage.length - 1; _oi >= 0; _oi--) { var _ok = localStorage.key(_oi); if (_ok && /^sb-.*-auth-token/.test(_ok)) _oldK.push(_ok); }
      _oldK.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    } catch (e0) {}
    (function(){
        if (!p.refresh_token) { throw new Error('NO_REFRESH_TOKEN'); }
        return authClient().auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
      })().then(function (r) {
      if (r && r.error) { setSt("Oturum alinamadi: " + r.error.message); sendAck(p, false, r.error.message); ackRest(false, r.error.message); return; }
      var ss = null; try { ss = sessObj(); } catch (e1) {}
      if (!ss || !ss.access_token) { setSt("Oturum kaydedilemedi (tarayici depolamayi engelliyor)"); sendAck(p, false, "storage"); ackRest(false, "storage"); return; }
      setSt("Giris yapildi, yukleniyor...");
      sendAck(p, true, "");
      ackRest(true, "");
      function _go() { try { location.reload(); } catch (e) {} }
      var _done = false; function _once() { if (_done) return; _done = true; _go(); }
      try {
        if (window.P2PCloud && typeof window.P2PCloud.myProfile === "function" && window.P2PAuth && typeof window.P2PAuth.cloudProfileToLocal === "function") {
          Promise.race([
            window.P2PCloud.myProfile().then(function (cp) {
              try {
                if (cp && !(window.P2PCloud.needsProfile && window.P2PCloud.needsProfile(cp))) {
                  var prof = window.P2PAuth.cloudProfileToLocal(cp);
                  if (p.phone && !prof.phone) prof.phone = p.phone;
                  try { prof.phone = prof.phone || localStorage.getItem("p2p_qr_phone") || ""; } catch (e9) {}
                  localStorage.setItem("p2p_profile_v2", JSON.stringify(prof));
                  if (prof.email) localStorage.setItem("p2p_last_email", prof.email);
                  try { localStorage.setItem("p2p_account", JSON.stringify({ id: prof.id, name: prof.nick, email: prof.email, username: prof.username, at: Date.now() })); } catch (e8) {}
                }
              } catch (e7) {}
              _once();
            }),
            new Promise(function (r2) { setTimeout(r2, 4500); })
          ]).then(_once);
        } else { setTimeout(_once, 700); }
      } catch (e6) { setTimeout(_once, 700); }
    }).catch(function (e) { setSt("Hata: " + (e && e.message ? e.message : e)); sendAck(p, false, (e && e.message) ? e.message : String(e)); ackRest(false, (e && e.message) ? e.message : String(e)); });
  }
  function stopDeskPoll() { if (deskPoll) { clearInterval(deskPoll); deskPoll = null; } }
  function startDeskPoll() {
    stopDeskPoll();
    deskApplied = false;
    var myCode = curCode;
    deskPoll = setInterval(function () {
      if (!myCode || myCode !== curCode || deskApplied) return;
      sbRpc("qr_get", { p_code: myCode }).then(function (r) {
        if (deskApplied || myCode !== curCode) return;
        var row = Array.isArray(r) ? r[0] : r;
        if (!row || !row.access_token) return;
        deskApplied = true;
        setSt("Oturum alindi, aciliyor...");
      try { sendAck(p, true, "received"); } catch(e) {}
      try { applySession(p); } catch (e) { /* applySession handles ack */ }
        applySession({ code: myCode, sid: row.sid, access_token: row.access_token, refresh_token: row.refresh_token || "", phone: row.phone || "" });
      });
    }, 1500);
  }
  function scheduleDesk() {
    if (timer) clearInterval(timer);
    var until = Date.now() + 180000;
    timer = setInterval(function () {
      if (!document.getElementById("qrDesk")) { clearInterval(timer); return; }
      if (hasSession()) { hideDesk(); return; }
      var left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      var e = document.getElementById("qrDeskSt");
      var cur = e ? e.textContent : "";
      if (!/alindi|aciliyor|Hata|alinamadi/.test(cur)) setSt("QR bekleniyor... (" + left + " sn)");
      if (left <= 0) startDesk();
    }, 1000);
  }
  function startDesk() {
    css();
    var p = document.getElementById("qrDesk");
    if (!p) {
      p = document.createElement("div");
      p.id = "qrDesk";
      p.innerHTML = '<div class="qrd-card">' +
        '<div class="qrd-ic">\uD83D\uDCF1</div>' +
        '<div class="qrd-t">Uygulamanızı telefondan QR kodunu okutarak açın</div>' +
        '<div class="qrd-sub">Telefondaki uygulamada üstteki <b>QR</b> simgesine basıp bu kodu okutun. Hesabınız bu ekranda açılır.</div>' +
        '<div id="qrDeskBox" class="qrd-box"></div>' +
        '<div id="qrDeskSt" class="qrd-st">QR bekleniyor...</div>' +
        '<button type="button" id="qrDeskRef" class="qrd-btn">Yeni kod</button>' +
        '<button type="button" id="qrDeskMail" class="qrd-link">E-posta / şifre ile giriş yap</button>' +
        '</div>';
      document.body.appendChild(p);
      var rf = document.getElementById("qrDeskRef"); if (rf) rf.onclick = function () { startDesk(); };
      var ml = document.getElementById("qrDeskMail");
      /* QR_ONLY_HIDE_MAIL (t90): desktop QR-only modda mail/sifre linkini gizle */
      try { if (window.__P2P_QR_ONLY__ !== false) { if (ml) ml.style.display = "none"; } } catch(e2) {}
      if (ml) ml.onclick = function () { hideDesk(); showMini(); };
    }
    curCode = code8();
    var box = document.getElementById("qrDeskBox");
    if (box) {
      box.innerHTML = "";
      try {
        if (window.QRCode) new window.QRCode(box, { text: PFX + curCode, width: 240, height: 240, correctLevel: window.QRCode.CorrectLevel.M });
        else box.textContent = PFX + curCode;
      } catch (e) { box.textContent = PFX + curCode; }
    }
    listenDesk();
    startDeskPoll();
    scheduleDesk();
  }
  function hideDesk() { stopDesk(); var p = document.getElementById("qrDesk"); if (p) p.remove(); var m = document.getElementById("qrMini"); if (m) m.remove(); }
  function showMini() {
    if (document.getElementById("qrMini")) return;
    var b = document.createElement("button");
    b.type = "button"; b.id = "qrMini";
    b.textContent = "\uD83D\uDCF1 QR ile giriş";
    b.onclick = function () { var m = document.getElementById("qrMini"); if (m) m.remove(); startDesk(); };
    document.body.appendChild(b);
  }

  /* ---------- bilgisayar tarafi: açık oturum ajanı (kalp atışı + uzaktan kapatma) ---------- */
  var compCh = null, compCtl = null, compTimer = null, compSid = "";
  function compInfo() { return lsGet("p2p_qr_comp", null); }
  function compAlive() {
    var cs = compInfo(); if (!cs || !cs.sid || !compCh) return;
    try { compCh.send({ type: "broadcast", event: "alive", payload: { sid: cs.sid, at: cs.at || Date.now(), name: cs.name || deviceName(), uid: uid() } }); } catch (e) {}
  }
  function compBye() {
    var cs = compInfo(); if (!cs || !cs.sid || !compCh) return;
    try { compCh.send({ type: "broadcast", event: "bye", payload: { sid: cs.sid } }); } catch (e) {}
  }
  function stopCompAgent() {
    if (compTimer) { clearInterval(compTimer); compTimer = null; }
    try { if (compCh) rtc().removeChannel(compCh); } catch (e) {}
    try { if (compCtl) rtc().removeChannel(compCtl); } catch (e) {}
    compCh = null; compCtl = null; compSid = "";
  }
  function compLogout() {
    var cs = compInfo();
    try { if (cs && cs.sid && compCh) compBye(); } catch (e) {}
    stopCompAgent();
    try { localStorage.removeItem("p2p_qr_comp"); localStorage.removeItem("p2p_qr_phone"); } catch (e) {}
    var fin = false;
    function finish() {
      if (fin) return; fin = true;
      try {
        for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k) localStorage.removeItem(k); }
      } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      try { if (window.caches && caches.keys) caches.keys().then(function (ks) { (ks || []).forEach(function (k) { try { caches.delete(k); } catch (e) {} }); }); } catch (e) {}
      try { if (window.indexedDB && indexedDB.databases) indexedDB.databases().then(function (dbs) { (dbs || []).forEach(function (d) { if (d && d.name) { try { indexedDB.deleteDatabase(d.name); } catch (e) {} } }); }); } catch (e) {}
      setTimeout(function () { try { location.replace(location.origin + location.pathname + "?out=" + Date.now()); } catch (e) { location.reload(); } }, 500);
    }
    try {
      /* Yalniz bu bilgisayarin yerel oturumunu sil; sunucuya /logout GONDERME.
         Ortak oturum ailesi iptal olursa telefondaki oturum da kapaniyordu. */
      try {
        var _k = [];
        for (var _i = localStorage.length - 1; _i >= 0; _i--) { var _n = localStorage.key(_i); if (_n && /^sb-.*-auth-token/.test(_n)) _k.push(_n); }
        _k.forEach(function (n) { try { localStorage.removeItem(n); } catch (e) {} });
      } catch (e2) {}
      finish();
    } catch (e) { finish(); }
  }
  function compTick() {
    if (!this || !window.supabase || !SB_KEY) {}
    var cs = compInfo();
    if (hasSession() && cs && cs.sid) {
      try {
        if (!window.__qrChkAt || Date.now() - window.__qrChkAt > 4000) {
          window.__qrChkAt = Date.now();
          sbRpc("qr_closed", { p_sid: cs.sid }).then(function (r) { if (r === true || (r && r.closed === true)) { try { compLogout(); } catch (e0) {} } });
        }
      } catch (e1) {}
      if (compCh && compSid === cs.sid) return;
      stopCompAgent();
      var u = uid(); if (!u) return;
      compSid = cs.sid;
      var c = rtc();
      compCh = c.channel("p2p_qr_pres_" + u, { config: { broadcast: { self: false } } });
      compCh.on("broadcast", { event: "who" }, function () { compAlive(); });
      compCh.on("broadcast", { event: "logout" }, function (m) { var q = (m && m.payload) || {}; var cur = compInfo(); if (!cur || !cur.sid) return; if (!q.sid || q.sid === cur.sid) compLogout(); });
      try { compCh.subscribe(function (st) { if (st === "SUBSCRIBED") compAlive(); }); } catch (e) {}
      compCtl = c.channel("p2p_qr_ctl_" + cs.sid, { config: { broadcast: { self: false } } });
      compCtl.on("broadcast", { event: "logout" }, function () { compLogout(); });
      try { compCtl.subscribe(); } catch (e) {}
      if (compTimer) clearInterval(compTimer);
      compTimer = setInterval(compAlive, 6000);
    } else if (!hasSession() && cs) {
      /* kullanici bilgisayarda kendisi cikis yapti */
      try { compBye(); } catch (e) {}
      stopCompAgent();
      try { localStorage.removeItem("p2p_qr_comp"); localStorage.removeItem("p2p_qr_phone"); } catch (e) {}
    }
  }
  function deskTick() {
    if (!window.supabase || !SB_KEY) return;
    var ua = navigator.userAgent || "";
    var wide = (Math.max(window.innerWidth || 0, (window.screen && screen.width) || 0) >= 760) && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    var need = wide && !hasSession();
    if (need && !document.getElementById("qrDesk") && !document.getElementById("qrMini")) startDesk();
    if (!need && (document.getElementById("qrDesk") || document.getElementById("qrMini"))) hideDesk();
  }

  /* ---------- telefon tarafi: acik bilgisayar oturumlari ---------- */
  var phCh = null, phUid = "", phPing = null;
  var PEERS = "p2p_qr_peers", ACK = "p2p_qr_ack";
  var CLOSED = "p2p_qr_closed";
  function closedMap() {
    var m = lsGet(CLOSED, {}), now = Date.now(), chg = false;
    for (var k in m) { if (now - (m[k] || 0) > 86400000) { delete m[k]; chg = true; } }
    if (chg) lsSet(CLOSED, m);
    return m;
  }
  function isClosed(sid) { return !!(sid && closedMap()[sid]); }
  function markClosed(sid) {
    if (!sid) return;
    var m = closedMap(); m[sid] = Date.now(); lsSet(CLOSED, m);
    try { var lk = lsGet("p2p_qr_last", null); if (lk && lk.sid === sid) localStorage.removeItem("p2p_qr_last"); } catch (e) {}
  }
  function activePeers() {
    var p = lsGet(PEERS, {}), now = Date.now(), out = [];
    try { var lk = lsGet("p2p_qr_last", null); if (lk && lk.sid && !p[lk.sid] && !isClosed(lk.sid) && (now - (lk.at || 0) < 1800000)) p[lk.sid] = { at: lk.at, name: lk.name || "Bilgisayar", seen: now }; } catch (e) {}
    try { var cm = closedMap(); for (var cs in p) { if (cm[cs]) delete p[cs]; } } catch (e) {}
    for (var sid in p) {
      var x = p[sid]; if (!x) continue;
      var seen = x.seen || x.at || 0;
      if (now - seen < 300000) out.push({ sid: sid, at: x.at || seen, name: x.name || "Bilgisayar", seen: seen });
    }
    out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return out;
  }
  function prunePeers() {
    var p = lsGet(PEERS, {}), now = Date.now(), chg = false;
    for (var sid in p) { var seen = (p[sid] && (p[sid].seen || p[sid].at)) || 0; if (now - seen > 300000) { delete p[sid]; chg = true; } }
    if (chg) { lsSet(PEERS, p); renderBadge(); }
  }
  function addPeer(sid, at, name) {
    if (!sid || isClosed(sid)) return;
    var p = lsGet(PEERS, {}), prev = p[sid] || {};
    p[sid] = { at: at || prev.at || Date.now(), name: name || prev.name || "Bilgisayar", seen: Date.now() };
    lsSet(PEERS, p);
    renderBadge();
  }
  function renderBadge() {
    var btn = document.getElementById("myQrBtn"); if (!btn) return;
    var list = activePeers(), ack = lsGet(ACK, []), n = 0;
    list.forEach(function (x) { if (ack.indexOf(x.sid) < 0) n++; });
    var b = document.getElementById("qrDeskBadge");
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("span"); b.id = "qrDeskBadge"; btn.appendChild(b); }
    b.textContent = String(n);
  }
  function ensurePhoneAgent() {
    if (!hasSession()) {
      if (phCh) { try { rtc().removeChannel(phCh); } catch (e) {} phCh = null; phUid = ""; }
      if (phPing) { clearInterval(phPing); phPing = null; }
      return;
    }
    var u = uid(); if (!u) return;
    if (phCh && phUid === u) return;
    if (phCh) { try { rtc().removeChannel(phCh); } catch (e) {} }
    if (phPing) { clearInterval(phPing); phPing = null; }
    phUid = u;
    var c = rtc();
    phCh = c.channel("p2p_qr_pres_" + u, { config: { broadcast: { self: false } } });
    phCh.on("broadcast", { event: "alive" }, function (m) {
      var p = (m && m.payload) || {};
      if (!p.sid) return;
      addPeer(p.sid, p.at, p.name);
    });
    phCh.on("broadcast", { event: "bye" }, function (m) {
      var p = (m && m.payload) || {}; if (!p.sid) return;
      var peers = lsGet(PEERS, {}); delete peers[p.sid]; lsSet(PEERS, peers); renderBadge();
    });
    function ping() {
      try { if (phCh) phCh.send({ type: "broadcast", event: "who", payload: {} }); } catch (e) {}
    }
    try { phCh.subscribe(function (st) { if (st === "SUBSCRIBED") ping(); }); } catch (e) {}
    phPing = setInterval(ping, 9000);
  }

  /* ---------- telefon tarafi: oturum penceresi ---------- */
  var pop = null;
  function closePopup() { if (pop) { try { pop.remove(); } catch (e) {} pop = null; } }
  function openSessionPopup() {
    var list = activePeers(); if (!list.length) return false;
    var ack = lsGet(ACK, []);
    list.forEach(function (x) { if (ack.indexOf(x.sid) < 0) ack.push(x.sid); });
    lsSet(ACK, ack);
    renderBadge();
    if (pop) { try { pop.remove(); } catch (e) {} pop = null; }
    pop = document.createElement("div");
    pop.id = "qrSessPop";
    var rows = list.map(function (x) {
      var saat = ""; try { saat = new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch (e) {}
      return '<div class="qsp-row"><div class="qsp-dev">\uD83D\uDCBB ' + esc(x.name) + '</div>' +
        '<div class="qsp-meta">' + (saat ? "Acilis: " + esc(saat) + " \u00b7 " : "") + esc(timeAgo(x.at)) + ' acik</div></div>';
    }).join("");
    pop.innerHTML = '<div class="qsp-card"><h3>Bagli bilgisayar</h3>' + rows +
      '<p class="qsp-q">Bilgisayardaki oturumu kapatmak ister misiniz?</p>' +
      '<div class="qsp-btns"><button type="button" id="qspYes" class="qsp-yes">Evet</button><button type="button" id="qspNo" class="qsp-no">Hayir</button></div></div>';
    document.body.appendChild(pop);
    pop.addEventListener("click", function (e) { if (e.target === pop) closePopup(); });
    pop.querySelector("#qspNo").onclick = function () { closePopup(); renderBadge(); };
    pop.querySelector("#qspYes").onclick = function () { logoutPeers(list); };
    return true;
  }
  function logoutPeers(list) {
    var q = pop ? pop.querySelector(".qsp-q") : null;
    if (q) q.textContent = "Bilgisayar oturumu kapatiliyor...";
    var btns = pop ? pop.querySelectorAll(".qsp-btns button") : [];
    for (var i = 0; i < btns.length; i++) btns[i].disabled = true;
    var c = rtc(), left = list.length, fin = false;
    var myUid = uid();
    function done() {
      if (fin) return; fin = true;
      var p = lsGet(PEERS, {}), ack = lsGet(ACK, []);
      list.forEach(function (x) {
        delete p[x.sid];
        var j = ack.indexOf(x.sid); if (j >= 0) ack.splice(j, 1);
        markClosed(x.sid);
      });
      lsSet(PEERS, p); lsSet(ACK, ack);
      closePopup(); renderBadge();
      try { if (window.toast) toast("Bilgisayar oturumu kapatildi", "ok"); } catch (e) {}
    }
    list.forEach(function (x) {
      try { sbRpc("qr_close", { p_sid: x.sid }); } catch (e0) {}
      var chx = null, chp = null, sent = false;
      function sendOnce() {
        try { if (chx) chx.send({ type: "broadcast", event: "logout", payload: { sid: x.sid } }); } catch (e) {}
        try { if (chp) chp.send({ type: "broadcast", event: "logout", payload: { sid: x.sid } }); } catch (e2) {}
      }
      function sendNow() {
        if (sent) return; sent = true;
        sendOnce();
        setTimeout(sendOnce, 900);
        setTimeout(sendOnce, 1800);
        setTimeout(function () { if (--left <= 0) done(); }, 2400);
      }
      try {
        chx = c.channel("p2p_qr_ctl_" + x.sid, { config: { broadcast: { self: false } } });
        chx.subscribe(function (st) { if (st === "SUBSCRIBED") sendNow(); });
      } catch (e) {}
      try {
        if (myUid) {
          chp = c.channel("p2p_qr_pres_" + myUid, { config: { broadcast: { self: false } } });
          chp.subscribe(function (st) { if (st === "SUBSCRIBED") sendNow(); });
        }
      } catch (e3) {}
    });
    setTimeout(function () { if (!fin) done(); }, 3600);
  }

  /* ---------- telefon tarafi (okuyucu) ---------- */
  var sc = null;
  function closeScanner() {
    if (!sc) return;
    try { cancelAnimationFrame(sc.raf); } catch (e) {}
    try { if (sc.stream) sc.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { sc.wrap.remove(); } catch (e) {}
    sc = null;
  }
  function openScanner() {
    if (sc) return;
    css();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { alert("Kamera bulunamadi"); return; }
    if (!window.jsQR) { alert("QR okuyucu yuklenemedi"); return; }
    var w = document.createElement("div");
    w.id = "qrScanWrap";
    w.innerHTML = '<div class="qrs-head"><b>Bilgisayardaki QR kodu okutun</b><button type="button" id="qrScanX">\u2715</button></div>' +
      '<div class="qrs-view"><video id="qrScanVid" playsinline muted></video></div>' +
      '<div id="qrScanSt" class="qrs-st">Kamerayi bilgisayar ekranindaki kare koda dogrultun...</div>';
    document.body.appendChild(w);
    document.getElementById("qrScanX").onclick = closeScanner;
    var v = document.getElementById("qrScanVid");
    var cv = document.createElement("canvas"), ctx = cv.getContext("2d", { willReadFrequently: true });
    sc = { wrap: w, video: v, stream: null, raf: 0, busy: false };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(function (stream) {
      if (!sc) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} return; }
      sc.stream = stream;
      v.srcObject = stream;
      try { v.play(); } catch (e) {}
      var frames = 0;
      (function tick() {
        if (!sc) return;
        if (!sc.busy && v.readyState >= 2 && v.videoWidth) {
          cv.width = v.videoWidth; cv.height = v.videoHeight;
          ctx.drawImage(v, 0, 0, cv.width, cv.height);
          var img = ctx.getImageData(0, 0, cv.width, cv.height);
          var code = null;
          try { code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" }); } catch (e) {}
          if (code && code.data) {
            var data = String(code.data).trim();
            if (data.indexOf(PFX) === 0) {
              var k = data.slice(PFX.length).trim().toUpperCase();
              if (/^[A-Z0-9]{4,16}$/.test(k)) { sc.busy = true; sendSession(k); return; }
            }
          }
        }
        if (++frames > 3000) { frames = 0; var e2 = document.getElementById("qrScanSt"); if (e2 && !sc.busy) e2.textContent = "QR bulunamadi. Bilgisayardaki kodu tekrar okutun."; }
        sc.raf = requestAnimationFrame(tick);
      })();
    }).catch(function (e) {
      var e2 = document.getElementById("qrScanSt");
      if (e2) e2.textContent = "Kamera acilamadi: " + (e && e.message ? e.message : e);
    });
  }
  async function currentPhone() {
    try { if (window.P2PPhone && window.P2PPhone.verified) { var v = await window.P2PPhone.verified(); if (v && v.phone) return v.phone; } } catch (e) {}
    try {
      var pp = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
      var p = (pp && pp.phone) || "";
      if (p) { try { if (window.P2PPhone && window.P2PPhone.normPhone) p = window.P2PPhone.normPhone(p); } catch (e) {} return p; }
    } catch (e) {}
    return "";
  }
  function sendSession(kod) {
    var st = document.getElementById("qrScanSt");
    function set(t) { if (st) st.textContent = t; }
    authClient().auth.getSession().then(async function (gs) {
      var s = gs && gs.data ? gs.data.session : null;
      if (!s || !s.access_token) { set("Bu telefonda acik oturum yok."); if (sc) sc.busy = false; return; }
      set("Gonderiliyor...");
      var ph = "";
      try { ph = await currentPhone(); } catch (e) {}
      var sid = "S" + code8();
      var c = rtc();
      var chx = c.channel("p2p_qr_" + kod, { config: { broadcast: { self: false } } });
      var ackGot = false, ackOk = false, ackErr = "";
      chx.on("broadcast", { event: "ack" }, function (m) {
        var p = (m && m.payload) || {};
        if (p.code && String(p.code).toUpperCase() !== String(kod).toUpperCase()) return;
        ackGot = true; ackOk = !!p.ok; ackErr = p.err || "";
      });
      await new Promise(function (res) {
        var done = false;
        try { chx.subscribe(function (status) { if (!done && status === "SUBSCRIBED") { done = true; res(); } }); } catch (e) {}
        setTimeout(function () { if (!done) { done = true; res(); } }, 4000);
      });
      await new Promise(function (r) { setTimeout(r, 350); });
      var putOk = false;
      try {
        var pr = await sbRpc("qr_put", { p_code: kod, p_sid: sid, p_access: s.access_token, p_refresh: s.refresh_token || "", p_phone: ph || "", p_name: "Bilgisayar" });
        putOk = !!(pr && (pr === true || pr.ok !== false));
      } catch (e0) {}
      var res = null;
      try { res = await chx.send({ type: "broadcast", event: "sess", payload: { code: kod, access_token: s.access_token, refresh_token: s.refresh_token || "", phone: ph || "", sid: sid } }); } catch (e) { res = "err"; }
      if (res !== "ok" && !putOk) {
        set("Gonderilemedi (" + res + "). Tekrar deneyin.");
        if (sc) sc.busy = false;
        setTimeout(function () { try { c.removeChannel(chx); } catch (e) {} }, 5000);
        return;
      }
      set("Bilgisayarin yaniti bekleniyor...");
      var w0 = Date.now();
      while (!ackGot && Date.now() - w0 < 14000) {
        await new Promise(function (r) { setTimeout(r, 900); });
        if (ackGot) break;
        var stR = await sbRpc("qr_status", { p_code: kod });
        if (stR) { var rr = Array.isArray(stR) ? stR[0] : stR; if (rr && rr.acked_at) { ackGot = true; ackOk = (rr.ack_ok !== false); ackErr = rr.ack_err || ""; } }
      }
      if (ackGot && ackOk) {
        addPeer(sid, Date.now(), "Bilgisayar");
        try { localStorage.setItem("p2p_qr_last", JSON.stringify({ sid: sid, at: Date.now(), name: "Bilgisayar" })); } catch (e) {}
        set("\u2714 Bilgisayarda giris yapildi");
        setTimeout(function () { closeScanner(); ensurePhoneAgent(); renderBadge(); }, 1200);
      } else if (ackGot) {
        set("Bilgisayar oturumu acamadi" + (ackErr ? ": " + ackErr : ". Tekrar deneyin."));
        if (sc) sc.busy = false;
      } else {
        set("Bilgisayar yanit vermedi. Bilgisayardaki QR ekrani acik mi? Kodu tekrar okutun.");
        if (sc) sc.busy = false;
      }
      setTimeout(function () { try { c.removeChannel(chx); } catch (e) {} }, 6000);
    }).catch(function (e) { set("Hata: " + (e && e.message ? e.message : e)); if (sc) sc.busy = false; });
  }

  /* QR dugmesi: acik bilgisayar oturumu varsa tarayici yerine oturum penceresi ac */
  try {
    document.addEventListener("click", function (e) {
      var t = e.target, b = null;
      try { b = t && t.closest ? t.closest("#myQrBtn") : null; } catch (er) {}
      if (pop && !document.body.contains(pop)) pop = null;
      if (!b || sc || pop) return;
      if (activePeers().length) {
        e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        openSessionPopup();
      }
    }, true);
  } catch (e) {}

  var __hadSess = hasSession();
  function watchLogout() {
    var h = hasSession();
    if (__hadSess && !h) {
      try { var ap = activePeers(); if (ap.length) logoutPeers(ap); } catch (e) {}
    }
    __hadSess = h;
  }
  function tickAll() { try { watchLogout(); } catch (e) {} try { deskTick(); } catch (e) {} try { compTick(); } catch (e) {} try { ensurePhoneAgent(); prunePeers(); renderBadge(); } catch (e) {} }
  window.P2PQrLogin = { openScanner: openScanner, closeScanner: closeScanner, startDesk: startDesk, hideDesk: hideDesk, hasSession: hasSession, openSessionPopup: openSessionPopup, activePeers: activePeers };
  function boot() { try { css(); } catch (e) {} 
    /* QR_ONLY_AUTO_DESK (t90): desktop QR-only ise QR kartini otomatik ac */
    try {
      var ua = navigator.userAgent || "";
      var isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
      var fine = false;
      try { fine = !!(window.matchMedia && matchMedia('(pointer:fine)').matches); } catch(e1) {}
      var isDesk = (window.__P2P_IS_DESKTOP != null) ? !!window.__P2P_IS_DESKTOP : (!isMobile && (fine || (window.innerWidth >= 820)));
      if (isDesk && window.__P2P_QR_ONLY__ !== false && !hasSession()) {
        setTimeout(function(){ try { startDesk(); } catch(e2) {} }, 30);
      }
    } catch(e0) {}
tickAll(); setInterval(tickAll, 1500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();