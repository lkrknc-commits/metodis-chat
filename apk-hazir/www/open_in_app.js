(function(){
  try { if (window.Capacitor) return; } catch(e) {}
\1if (typeof window !== 'undefined' && window.Capacitor) { /* in-app: disable open_in_app */ }
(function () {
  "use strict";
  var PKG  = "com.metodis.chat";
  var HOST = "blue-mode-869b.lkrknc.workers.dev";
  var BTN  = "openAppBtn";
  var HINT = "androidHintCard";
  var deferredPrompt = null;

  function isAndroid() { return /Android/i.test(navigator.userAgent || ""); }
  function isStandalone() {
    try { if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true; } catch (e) {}
    if (navigator.standalone === true) return true;
    if ((document.referrer || "").indexOf("android-app://") === 0) return true;
    return false;
  }
  function intentUrl() { return "intent://" + HOST + "/#Intent;scheme=https;package=" + PKG + ";end"; }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferredPrompt = e;
    var b = document.getElementById(BTN);
    if (b) { b.textContent = "\ud83d\udcf2 Uygulamay\u0131 Y\u00fckle"; b.classList.add("installable"); }
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    var b = document.getElementById(BTN);
    if (b) b.textContent = "\u2705 Uygulama y\u00fcklendi";
  });

  function visibleApp() {
    var app = document.getElementById("appScreen");
    if (app && app.classList.contains("active")) return true;
    var ov = document.getElementById("authOverlay");
    if (ov && !ov.classList.contains("hidden")) return true;
    var lang = document.getElementById("langScreen");
    if (lang && lang.classList.contains("active")) return true;
    return false;
  }
  function hide() {
    var b = document.getElementById(BTN); if (b) b.remove();
    var h = document.getElementById(HINT); if (h) h.remove();
    try { document.body.classList.remove("has-openapp"); } catch (e) {}
  }
  function tryInstall() {
    if (!deferredPrompt) return false;
    try { deferredPrompt.prompt(); } catch (e) { return false; }
    deferredPrompt = null;
    return true;
  }
  function open() {
    if (tryInstall()) {
      var b0 = document.getElementById(BTN);
      if (b0) b0.textContent = "\u2705 Kurulum penceresi a\u00e7\u0131ld\u0131";
      return;
    }
    var gone = false;
    var mark = function () { if (document.hidden) gone = true; };
    document.addEventListener("visibilitychange", mark);
    try { location.href = intentUrl(); } catch (e) {}
    setTimeout(function () {
      document.removeEventListener("visibilitychange", mark);
      if (gone || document.hidden) return;
      var b = document.getElementById(BTN);
      if (b) {
        b.textContent = "\ud83d\udcf2 Uygulama kurulu de\u011fil \u2014 taray\u0131c\u0131da devam ediliyor";
        b.classList.add("miss");
        setTimeout(hide, 2800);
      }
    }, 1700);
  }
  function show() {
    if (!document.getElementById(BTN)) {
      var b = document.createElement("button");
      b.id = BTN; b.type = "button"; b.className = "open-app-btn";
      b.textContent = deferredPrompt ? "\ud83d\udcf2 Uygulamay\u0131 Y\u00fckle" : "\ud83d\udcf1 Metodis Chat Uygulamas\u0131nda A\u00e7";
      b.addEventListener("click", open);
      document.body.appendChild(b);
      document.body.classList.add("has-openapp");
    }
    /* tek seferlik ipucu: baglanti tarayicida acildiysa varsayilan tarayici secimi */
    var seen = false;
    try { seen = localStorage.getItem("p2p_and_hint") === "1"; } catch (e) {}
    if (!seen && !document.getElementById(HINT) && document.getElementById("openAppBtn")) {
      var card = document.createElement("div");
      card.id = HINT;
      card.style.cssText = "position:fixed;left:12px;right:12px;bottom:96px;z-index:9998;background:#131c2e;border:1px solid rgba(120,150,200,.3);border-radius:14px;padding:12px 14px;color:#c9d8ef;font-size:12.5px;line-height:1.55;box-shadow:0 8px 28px rgba(0,0,0,.45)";
      card.innerHTML = "<b style='color:#e8f0ff'>\ud83d\udca1 Ba\u011flant\u0131lar taray\u0131c\u0131da a\u00e7\u0131ls\u0131n</b><br>" +
        "Gmail'deki onay ba\u011flant\u0131s\u0131na bast\u0131\u011f\u0131n\u0131zda \u00e7\u0131kan listede <b>Chrome</b> se\u00e7ip <b>\u201cHer zaman\u201d</b> deyin \u2014 bir daha sorulmaz." +
        "<div style='margin-top:8px;text-align:right'><button id='androidHintOk' style='background:transparent;border:1px solid rgba(120,150,200,.45);color:#9fb6d4;border-radius:9px;padding:5px 12px;font-size:12px'>Anlad\u0131m</button></div>";
      document.body.appendChild(card);
      var ok = document.getElementById("androidHintOk");
      if (ok) ok.onclick = function () {
        try { localStorage.setItem("p2p_and_hint", "1"); } catch (e) {}
        card.remove();
      };
    }
  }
  var BOTTOM_UI = false; /* giris ekranindaki 3 simge kullaniliyor; alttaki sabit buton kapali */
  function tick() {
    if (!BOTTOM_UI) { hide(); return; }
    if (!isAndroid() || isStandalone()) { hide(); return; }
    if (visibleApp()) show(); else hide();
  }
  window.P2POpenInApp = {
    intentUrl: intentUrl, open: open, show: show, hide: hide,
    isAndroid: isAndroid, isStandalone: isStandalone,
    canInstall: function () { return !!deferredPrompt; }, tryInstall: tryInstall
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setInterval(tick, 1200); });
  else setInterval(tick, 1200);
})();

})();
