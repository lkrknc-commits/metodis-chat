/* QR ile bilgisayara giris (t6)
   - Bilgisayar (giris ekrani): QR gosterir -> P2PWEB:<kod>
   - Telefon: ana ekrandaki QR dugmesi kamerayi acar, kodu okur, oturumu gonderir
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
    if (!acCl) acCl = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
    return acCl;
  }
  function hasSession() {
    try {
      for (var k in localStorage) {
        if (/^sb-.*-auth-token$/.test(k)) {
          var v = localStorage.getItem(k) || "";
          if (v.indexOf("access_token") >= 0) return true;
        }
      }
    } catch (e) {}
    return false;
  }
  function code8() {
    var a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    var r = null;
    try { r = (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(8)) : null; } catch (e) {}
    for (var i = 0; i < 8; i++) s += a[(r ? r[i] : Math.floor(Math.random() * 256)) % a.length];
    return s;
  }

  /* ---------- stil ---------- */
  function css() {
    if (document.getElementById("qrLoginCss")) return;
    var s = document.createElement("style");
    s.id = "qrLoginCss";
    s.textContent = [
      "#qrDesk{position:fixed;right:16px;bottom:16px;z-index:9991;width:262px;background:#121b2b;border:1px solid rgba(120,150,200,.3);border-radius:16px;padding:14px;color:#e9eef7;box-shadow:0 18px 50px rgba(0,0,0,.55);font:13px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
      "#qrDesk .qrd-t{font-weight:700;font-size:14px;margin-bottom:2px}",
      "#qrDesk .qrd-sub{color:#93a4bd;font-size:11.5px;margin-bottom:9px}",
      "#qrDesk .qrd-box{background:#fff;border-radius:10px;padding:8px;display:flex;align-items:center;justify-content:center;min-height:120px}",
      "#qrDesk .qrd-box img,#qrDesk .qrd-box canvas{display:block;max-width:100%}",
      "#qrDesk .qrd-st{color:#bcd8f7;font-size:11.5px;margin-top:8px;min-height:16px;text-align:center}",
      "#qrDesk .qrd-btn{width:100%;margin-top:8px;padding:8px;border-radius:10px;border:1px solid rgba(120,150,200,.35);background:#1a2536;color:#e9eef7;font:600 12px system-ui,sans-serif;cursor:pointer}",
      "#qrScanWrap{position:fixed;inset:0;z-index:10050;background:#05080f;display:flex;flex-direction:column;color:#e9eef7;font:14px/1.45 system-ui,sans-serif}",
      "#qrScanWrap .qrs-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#0d1522;border-bottom:1px solid rgba(120,150,200,.2)}",
      "#qrScanWrap .qrs-head b{font-size:15px}",
      "#qrScanWrap #qrScanX{width:38px;height:38px;border-radius:12px;border:1px solid rgba(120,150,200,.3);background:#1a2536;color:#e9eef7;font-size:16px;cursor:pointer}",
      "#qrScanWrap .qrs-view{flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#000}",
      "#qrScanWrap video{width:100%;height:100%;object-fit:cover}",
      "#qrScanWrap .qrs-st{padding:12px 16px;text-align:center;color:#bcd8f7;font-size:13px;background:#0d1522;border-top:1px solid rgba(120,150,200,.2)}"
    ].join("");
    document.head.appendChild(s);
  }

  /* ---------- bilgisayar tarafi ---------- */
  var curCode = "", ch = null, timer = null;
  function setSt(t) { var e = document.getElementById("qrDeskSt"); if (e) e.textContent = t; }
  function stopDesk() {
    if (timer) { clearInterval(timer); timer = null; }
    if (ch) { try { rtc().removeChannel(ch); } catch (e) {} ch = null; }
  }
  function listenDesk() {
    var c = rtc();
    if (ch) { try { c.removeChannel(ch); } catch (e) {} }
    ch = c.channel("p2p_qr_" + curCode, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "sess" }, function (m) {
      var p = (m && m.payload) || {};
      if (p.code !== curCode || !p.access_token) return;
      setSt("Oturum alindi, aciliyor...");
      applySession(p.access_token, p.refresh_token);
    });
    try { ch.subscribe(function (st) { if (st === "SUBSCRIBED" && document.getElementById("qrDesk") && !/alindi|aciliyor/.test((document.getElementById("qrDeskSt") || {}).textContent || "")) setSt("QR bekleniyor..."); }); } catch (e) {}
  }
  function applySession(at, rtok) {
    authClient().auth.setSession({ access_token: at, refresh_token: rtok || at }).then(function (r) {
      if (r && r.error) { setSt("Oturum alinamadi: " + r.error.message); return; }
      setSt("Giris yapildi, yukleniyor...");
      setTimeout(function () { location.reload(); }, 500);
    }).catch(function (e) { setSt("Hata: " + (e && e.message ? e.message : e)); });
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
      p.innerHTML = '<div class="qrd-t">\uD83D\uDCF1 Telefonla giris</div>' +
        '<div class="qrd-sub">Telefonda ustteki <b>QR</b> simgesine basip bu kodu okutun. Hesabiniz bu ekranda acilir.</div>' +
        '<div id="qrDeskBox" class="qrd-box"></div>' +
        '<div id="qrDeskSt" class="qrd-st">QR bekleniyor...</div>' +
        '<button type="button" id="qrDeskRef" class="qrd-btn">Yeni kod</button>';
      document.body.appendChild(p);
      document.getElementById("qrDeskRef").onclick = function () { startDesk(); };
    }
    curCode = code8();
    var box = document.getElementById("qrDeskBox");
    if (box) {
      box.innerHTML = "";
      try {
        if (window.QRCode) new window.QRCode(box, { text: PFX + curCode, width: 200, height: 200, correctLevel: window.QRCode.CorrectLevel.M });
        else box.textContent = PFX + curCode;
      } catch (e) { box.textContent = PFX + curCode; }
    }
    listenDesk();
    scheduleDesk();
  }
  function hideDesk() { stopDesk(); var p = document.getElementById("qrDesk"); if (p) p.remove(); }
  function deskTick() {
    if (!window.supabase || !SB_KEY) return;
    var ua = navigator.userAgent || "";
    var wide = (Math.max(window.innerWidth || 0, (window.screen && screen.width) || 0) >= 760) && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    var need = wide && !hasSession();
    if (need && !document.getElementById("qrDesk")) startDesk();
    if (!need && document.getElementById("qrDesk")) hideDesk();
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
  function sendSession(kod) {
    var st = document.getElementById("qrScanSt");
    function set(t) { if (st) st.textContent = t; }
    authClient().auth.getSession().then(async function (gs) {
      var s = gs && gs.data ? gs.data.session : null;
      if (!s || !s.access_token) { set("Bu telefonda acik oturum yok."); if (sc) sc.busy = false; return; }
      set("Gonderiliyor...");
      var c = rtc();
      var chx = c.channel("p2p_qr_" + kod, { config: { broadcast: { self: false } } });
      await new Promise(function (res) {
        var done = false;
        try { chx.subscribe(function (status) { if (!done && status === "SUBSCRIBED") { done = true; res(); } }); } catch (e) {}
        setTimeout(function () { if (!done) { done = true; res(); } }, 4000);
      });
      await new Promise(function (r) { setTimeout(r, 350); });
      var res = null;
      try { res = await chx.send({ type: "broadcast", event: "sess", payload: { code: kod, access_token: s.access_token, refresh_token: s.refresh_token || "" } }); } catch (e) { res = "err"; }
      if (res === "ok") { set("\u2714 Bilgisayarda giris yapildi"); setTimeout(closeScanner, 1200); }
      else { set("Gonderilemedi (" + res + "). Tekrar deneyin."); if (sc) sc.busy = false; }
      setTimeout(function () { try { c.removeChannel(chx); } catch (e) {} }, 5000);
    }).catch(function (e) { set("Hata: " + (e && e.message ? e.message : e)); if (sc) sc.busy = false; });
  }

  window.P2PQrLogin = { openScanner: openScanner, closeScanner: closeScanner, startDesk: startDesk, hideDesk: hideDesk, hasSession: hasSession };
  function boot() { try { deskTick(); } catch (e) {} setInterval(function () { try { deskTick(); } catch (e) {} }, 1500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
