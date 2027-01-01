/* Giris ekrani sag ust: Android / Bilgisayar / iPhone kurulum simgeleri */
(function () {
  "use strict";
  var ICONS = "instIcons", SHEET = "instSheet", STYLE = "instIconsStyle";

  function ua() { return navigator.userAgent || ""; }
  function isIOS() { return /iPad|iPhone|iPod/.test(ua()) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function isAndroid() { return /Android/i.test(ua()); }
  function isStandalone() {
    try { if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true; } catch (e) {}
    return navigator.standalone === true;
  }
  function isNativeApp() {
    try {
      var C = window.Capacitor;
      if (C && C.isNativePlatform && C.isNativePlatform()) return true;
    } catch (e) {}
    var u = ua();
    if (/MetodisAPK\//i.test(u)) return true;
    if (/; wv\)/i.test(u)) return true;
    return false;
  }

// Native APK (Capacitor/WebView): bu dosya PWA kurulum/indir butonlarini yonetmesin.
// APK icinde bu akisin calismasi gereksiz ve bazi cihazlarda WebView kapanmasina sebep olabiliyor.
if (isNativeApp()) {
  try {
    var b1 = document.getElementById('deskInstallBtn');
    if (b1) b1.style.display = 'none';
    var b2 = document.getElementById('qrApkDlBtn');
    if (b2) b2.style.display = 'none';
  } catch (e) {}
  return;
}

  function plat() { return isIOS() ? "ios" : isAndroid() ? "android" : "desktop"; }
  function indirHref() { return location.pathname.replace(/[^/]*$/, "") + "indir/index.html"; }

  var CSS = [
    "#" + ICONS + "{position:fixed;top:10px;right:10px;z-index:9990;display:flex;gap:6px;align-items:center}",
    "#" + ICONS + ".hide{display:none}",
    "#" + ICONS + " button{width:36px;height:36px;border-radius:12px;border:1px solid rgba(120,150,200,.32);background:rgba(18,27,42,.82);color:#cfe0f7;font-size:16px;line-height:1;display:grid;place-items:center;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;backdrop-filter:blur(8px);transition:transform .15s,border-color .15s,background .15s}",
    "#" + ICONS + " button:hover{transform:translateY(-1px);border-color:rgba(120,180,255,.7);background:rgba(28,44,68,.95)}",
    "#" + ICONS + " button.here{border-color:rgba(90,176,255,.85);box-shadow:0 0 0 2px rgba(90,176,255,.18)}",
    "#" + SHEET + "{position:fixed;inset:0;z-index:9995;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(4,9,17,.72);backdrop-filter:blur(4px)}",
    "#" + SHEET + ".hide{display:none}",
    "#" + SHEET + " .is-card{width:min(420px,100%);background:#121b2b;border:1px solid rgba(120,150,200,.26);border-radius:18px;padding:20px;color:#e9eef7;box-shadow:0 24px 70px rgba(0,0,0,.6);font:14.5px/1.55 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
    "#" + SHEET + " h3{margin:0 0 3px;font-size:17px}",
    "#" + SHEET + " .is-sub{margin:0 0 13px;color:#93a4bd;font-size:12.5px}",
    "#" + SHEET + " ol{margin:0 0 13px;padding-left:20px;color:#c9d8ef;font-size:13.5px}",
    "#" + SHEET + " ol li{margin:7px 0}",
    "#" + SHEET + " .is-note{background:rgba(90,176,255,.1);border:1px solid rgba(90,176,255,.3);color:#bcd8f7;border-radius:11px;padding:10px 12px;font-size:12.5px;margin:0 0 14px}",
    "#" + SHEET + " .is-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}",
    "#" + SHEET + " .is-row button,#" + SHEET + " .is-row a{border-radius:11px;padding:10px 16px;font-size:13.5px;font-weight:600;border:1px solid rgba(120,150,200,.32);background:#1a2536;color:#e9eef7;cursor:pointer;text-decoration:none;font-family:inherit}",
    "#" + SHEET + " .is-row a.primary{background:linear-gradient(180deg,#2f8fe0,#1f6fbd);border-color:transparent;color:#fff}"
  ].join("");

  var TEXT = {
    android: {
      icon: "\uD83E\uDD16", title: "Android uygulaması", sub: "APK kurulumu",
      steps: ["\u201cAPK indir\u201d d\u00fc\u011fmesine bas\u0131p dosyay\u0131 indirin.",
              "\u0130ndirilen dosyay\u0131 a\u00e7\u0131n; Chrome \u201cBu t\u00fcr dosyalara izin verilsin mi?\u201d diye sorarsa izin verin.",
              "Kurulum bitince uygulamay\u0131 a\u00e7\u0131n ve giri\u015f yap\u0131n."],
      note: "APK hen\u00fcz yay\u0131nlanmad\u0131ysa Android\u2019de \u015fimdilik taray\u0131c\u0131dan \u201cAna ekrana ekle\u201d diyerek kullanabilirsiniz."
    },
    desktop: {
      icon: "\uD83D\uDCBB", title: "Bilgisayara kur", sub: "Windows \u00b7 macOS \u00b7 Linux",
      steps: ["Siteyi Chrome veya Edge ile a\u00e7\u0131n.",
              "Adres \u00e7ubu\u011funun sa\u011f\u0131ndaki \u2295 (\u201cY\u00fckle\u201d / \u201cInstall\u201d) simgesine bas\u0131n.",
              "K\u0131sayol masa\u00fcst\u00fcne eklenir; uygulama kendi penceresinde a\u00e7\u0131l\u0131r."],
      note: "macOS\u2019ta Safari kullan\u0131yorsan\u0131z: Dosya \u2192 Dock\u2019a Ekle. Ayr\u0131 kurulum dosyas\u0131 gerekmez."
    },
    ios: {
      icon: "\uD83C\uDF4E", title: "iPhone / iPad\u2019e ekle", sub: "Safari \u00b7 Ana Ekrana Ekle",
      steps: ["Bu sayfay\u0131 Safari ile a\u00e7\u0131n (Chrome de\u011fil).",
              "Alttaki Payla\u015f simgesine dokunun.",
              "\u201cAna Ekrana Ekle\u201d \u2192 \u201cEkle\u201d deyin."],
      note: "iPhone\u2019a APK kurulamaz; Apple buna izin vermez. Bu y\u00f6ntem uygulamay\u0131 ana ekrana simge olarak ekler."
    }
  };

  function css() {
    if (document.getElementById(STYLE)) return;
    var s = document.createElement("style");
    s.id = STYLE; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function build() {
    if (isNativeApp()) return;
    css();
    if (document.getElementById(ICONS)) return;
    var w = document.createElement("div");
    w.id = ICONS; w.className = "hide";
    ["android", "desktop", "ios"].forEach(function (k) {
      var b = document.createElement("button");
      b.type = "button"; b.setAttribute("data-k", k);
      b.textContent = TEXT[k].icon;
      b.title = TEXT[k].title; b.setAttribute("aria-label", TEXT[k].title);
      if (k === plat()) b.className = "here";
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); openSheet(k); });
      w.appendChild(b);
    });
    document.body.appendChild(w);
  }

  function closeSheet() {
    var s = document.getElementById(SHEET);
    if (s) s.remove();
  }

  function openSheet(k) {
    if (isNativeApp()) return;
    closeSheet();
    var t = TEXT[k] || TEXT.desktop;
    var s = document.createElement("div");
    s.id = SHEET;
    var steps = t.steps.map(function (x) { return "<li>" + x + "</li>"; }).join("");
    s.innerHTML =
      '<div class="is-card" role="dialog" aria-modal="true">' +
        "<h3>" + t.icon + " " + t.title + "</h3>" +
        '<p class="is-sub">' + t.sub + "</p>" +
        "<ol>" + steps + "</ol>" +
        '<p class="is-note">' + t.note + "</p>" +
        '<div class="is-row"><button type="button" id="isClose">Kapat</button>' +
        '<a class="primary" href="' + indirHref() + '">\u0130ndirme sayfas\u0131</a></div>' +
      "</div>";
    document.body.appendChild(s);
    var card = s.querySelector(".is-card");
    if (card) card.addEventListener("click", function (e) { e.stopPropagation(); });
    s.addEventListener("click", closeSheet);
    var c = document.getElementById("isClose");
    if (c) c.onclick = closeSheet;
  }

  function shown(el) {
    if (!el) return false;
    try {
      var cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
    } catch (e) { return false; }
    return el.offsetParent !== null || el.getBoundingClientRect().height > 0;
  }
  function authVisible() {
    var call = document.querySelector(".call-overlay");
    if (call && shown(call)) return false;
    var app = document.getElementById("appScreen");
    if (shown(app)) return false;
    if (shown(document.getElementById("authOverlay"))) return true;
    if (shown(document.getElementById("langScreen"))) return true;
    if (shown(document.getElementById("onboardScreen"))) return true;
    return false;
  }

  function tick() {
    build();
    var w = document.getElementById(ICONS);
    if (!w) return;
    if (isStandalone() || isNativeApp() || !authVisible()) {
      w.classList.add("hide");
      closeSheet();
    } else {
      w.classList.remove("hide");
    }
  }

  window.P2PInstall = { open: openSheet, close: closeSheet, platform: plat, indirHref: indirHref };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setInterval(tick, 900); tick(); });
  else { setInterval(tick, 900); tick(); }
})();


// Desktop install button bridge (Bilgisayarda kur)
(function(){
  if (document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('p2p-qr-only')) { try { var b=document.getElementById('deskInstallBtn'); if(b) b.style.display='none'; } catch(e){} return; }

  try{
    var deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', function(e){
      try{ e.preventDefault(); }catch(_){}
      deferredPrompt = e;
    });
    window.__p2pPromptInstall = async function(){
      if(!deferredPrompt) return false;
      try{
        deferredPrompt.prompt();
        var r = await deferredPrompt.userChoice;
        deferredPrompt = null;
        return !!(r && r.outcome === 'accepted');
      }catch(e){ return false; }
    };
    window.addEventListener('p2p-install-click', function(){
      // Try native prompt first
      if (window.__p2pPromptInstall) { window.__p2pPromptInstall(); return; }
    });
  }catch(e){}
})();


/* === QR-only: Desktop = PWA install, Mobile = APK download === */
(function(){
  try {
    var APK_URL = "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/metodis.apk";

    function isDesktop(){
      if (window.__P2P_IS_DESKTOP === true) return true;
      try {
        var ua = navigator.userAgent || "";
        var isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
        var fine = false;
        try { fine = !!(window.matchMedia && matchMedia('(pointer:fine)').matches); } catch(e) {}
        var w = Math.max(window.innerWidth||0, (window.screen&&screen.width)||0);
        return !isMobile && (fine || w >= 620);
      } catch(e2) {
        return false;
      }
    }

    // Capture PWA install prompt
    window.__P2P_BIP = null;
    window.addEventListener('beforeinstallprompt', function(e){
      try {
        e.preventDefault();
        window.__P2P_BIP = e;
        // If our QR button exists, enable it
        var b = document.getElementById('qrDlBtn') || document.getElementById('qrApkDlBtn');
        if (b && b.dataset && b.dataset.mode === 'pwa') {
          b.disabled = false;
        }
      } catch(_){}
    });

    function toastMsg(t){
      try { if (typeof toast === 'function') { toast(t,'warn'); return; } } catch(e) {}
      try { alert(t); } catch(e2) {}
    }

    function ensureQrButton(){
      // If HTML already has a button, reuse it; otherwise create a small fixed one.
      var btn = document.getElementById('qrApkDlBtn') || document.getElementById('qrDlBtn');

      // Only show this helper in QR-only desktop mode
      var qrOnly = document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('p2p-qr-only');
      if (!qrOnly) return;

      if (!btn) {
        btn = document.createElement('button');
        btn.id = 'qrDlBtn';
        btn.className = 'btn primary block';
        btn.style.cssText = 'position:fixed;left:14px;right:14px;bottom:14px;z-index:99999;max-width:520px;margin:0 auto;';
        document.body.appendChild(btn);
      }

      // Force-hide the top icon if present
      var top = document.getElementById('deskInstallBtn');
      if (top) { try { top.style.display = 'none'; } catch(e){} }

      if (isDesktop()) {
        // Desktop: PWA install
        btn.textContent = 'Uygulamayı kur (Desktop)';
        btn.dataset.mode = 'pwa';
        // If no prompt captured yet, keep enabled but show instructions
        btn.onclick = function(){
          try {
            var p = window.__P2P_BIP;
            if (p && p.prompt) {
              p.prompt();
              // userChoice exists in modern chromium
              if (p.userChoice) {
                p.userChoice.finally(function(){ window.__P2P_BIP = null; });
              } else {
                window.__P2P_BIP = null;
              }
            } else {
              toastMsg('Kurulum için Chrome menüsünden “Uygulamayı yükle / Install app” seçeneğini kullanın.');
            }
          } catch(e) {
            toastMsg('Kurulum açılamadı. Chrome menüsünden “Uygulamayı yükle / Install app” deneyin.');
          }
        };
      } else {
        // Mobile/other: APK download
        btn.textContent = 'Android APK indir';
        btn.dataset.mode = 'apk';
        btn.onclick = function(){
          try { window.location.href = APK_URL; } catch(e){ try { window.open(APK_URL,'_blank'); } catch(_){} }
        };
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureQrButton);
    } else {
      ensureQrButton();
    }

  } catch (e) {}
})();

