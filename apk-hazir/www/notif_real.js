/* ==========================================================
   Modul: Gercek mesaj/arama bildirimlerini calisan kanala baglar
   Sorun: notify_logout.js ve native_bridge.js bildirimi
   channelId OLMADAN gonderiyor -> Android varsayilan (sessiz)
   kanala dusuyor.
   Cozum: schedule cagrisina channelId enjekte et + kanali
   ping.wav ile bir kez olustur.
   ========================================================== */
(function () {
  "use strict";
  var CH = "metodis_msgs_v7";
  var SES = "ping.wav";
  var seq = 0;

  function cap() { return window.Capacitor || null; }

  /* SADECE nativePromise: sarmalayiciyi atlar, sonsuz dongu olmaz */
  function native(plugin, method, opts) {
    var C = cap();
    if (!C || typeof C.nativePromise !== "function") return Promise.reject(new Error("kopru yok"));
    return new Promise(function (res, rej) {
      try {
        var p = C.nativePromise(plugin, method, opts || {});
        if (p && typeof p.then === "function") p.then(res, rej); else res(p);
      } catch (e) { rej(e); }
    });
  }

  var kanalHazir = false, kanalDenendi = false;
  function kanalKur() {
    if (kanalHazir) return Promise.resolve(true);
    if (kanalDenendi) return Promise.resolve(false);
    kanalDenendi = true;
    return native("LocalNotifications", "createChannel", {
      id: CH,
      name: "Sohbet bildirimleri",
      description: "Yeni mesaj ve gelen arama bildirimleri",
      importance: 4,
      visibility: 1,
      sound: SES,
      vibration: true,
      lights: true
    }).then(function () { kanalHazir = true; return true; })
      .catch(function () { kanalDenendi = false; return false; });
  }

  /* --- sembol: mesaj 💬, arama 📞, goruntulu arama 📹 --- */
  function sembol(title, body) {
    var t = String(title == null ? "" : title), b = String(body == null ? "" : body);
    if (/^\s*(💬|📞|📹)/.test(t)) return t;
    if (/gelen (sesli |goruntulu |görüntülü )?arama|sizi .*ar[ıi]yor/i.test(t + " " + b)) {
      return (/goruntulu|görüntülü|video/i.test(t + " " + b) ? "📹 " : "📞 ") + (t || "Gelen arama");
    }
    return "💬 " + (t || "Metodis Chat");
  }
  /* Bildirimi bizim kanaldan gonder */
  function gonder(title, body) {
    return kanalKur().then(function (ok) {
      if (!ok) return false;
      var id = (Math.floor(Date.now() / 1000) % 80000) + 2000 + (seq++ % 500);
      return native("LocalNotifications", "schedule", {
        notifications: [{
          id: id,
          title: sembol(title, body),
          body: body || "",
          channelId: CH,
          autoCancel: true
        }]
      }).then(function () { return true; }).catch(function () { return false; });
    });
  }

  /* 1) Eklenti sarmalayicisinin schedule'ini sar: channelId ekle */
  function sarSchedule() {
    var C = cap();
    var LN = C && C.Plugins && C.Plugins.LocalNotifications;
    if (!LN || typeof LN.schedule !== "function") return false;
    if (LN.__metodisSarmal) return true;
    var orig = LN.schedule.bind(LN);
    LN.schedule = function (opts) {
      var o = opts || {};
      var list = o.notifications || [];
      for (var i = 0; i < list.length; i++) {
        if (!list[i].channelId) list[i].channelId = CH;
      }
      kanalKur();
      return orig(o);
    };
    LN.__metodisSarmal = true;
    return true;
  }

  /* 2) NativeBridge.notify'yi ele gecir (nativePromise kullaniyor, sarmalayiciyi atlar) */
  function sarBridge() {
    var NB = window.NativeBridge;
    if (!NB || typeof NB.notify !== "function") return false;
    if (NB.__metodisSarmal) return true;
    var orig = NB.notify;
    NB.__origNotify = orig;
    NB.notify = function (title, body) {
      gonder(title, body).then(function (ok) {
        if (!ok) { try { orig.call(NB, title, body); } catch (e) {} }
      });
      return true;
    };
    NB.__metodisSarmal = true;
    return true;
  }

  function kur() {
    var a = sarSchedule();
    var b = sarBridge();
    if (a || b) kanalKur();
    return a || b;
  }

  /* Kucuk test dugmesi (profil icinde, varsa) */
  function dugme() {
    return true; /* dene satiri Guvenlik menusunden kaldirildi */
    if (document.getElementById("notifRealRow")) return true;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return false;
    var d = document.createElement("div");
    d.id = "notifRealRow";
    d.className = "notify-block";
    d.innerHTML =
      '<div class="row-between"><span class="label-mini">Ger\u00e7ek bildirim yolu</span>' +
      '<button class="btn ghost" id="notifRealBtn" type="button">Dene</button></div>' +
      '<pre id="notifRealOut" style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.45;margin:8px 0 0;padding:8px;border-radius:8px;background:rgba(0,0,0,.35);color:#9ef"></pre>';
    tab.appendChild(d);
    var b = document.getElementById("notifRealBtn");
    if (b) b.addEventListener("click", function (e) {
      e.preventDefault();
      gonder("Metodis Chat", "Yeni mesaj: gercek yol testi").then(function (ok) {
        var o = document.getElementById("notifRealOut");
        if (o) {
          o.style.display = "block";
          o.textContent = ok
            ? "gercek yol: bildirim gonderildi\nkanal: " + CH + "\nses: " + SES
            : "gercek yol: BASARISIZ\nkopru yok veya kanal kurulamadi";
        }
        if (typeof window.refreshBadge === "function") { try { window.refreshBadge(); } catch (e) {} }
      });
    });
    return true;
  }

  var n = 0;
  var t = setInterval(function () {
    n++;
    var a = kur();
    var b = dugme();
    if ((a && b) || n >= 20) clearInterval(t);
  }, 700);

  kur();
  window.P2PRealNotif = gonder;
  window.P2PRealNotifKur = kur;
  if (document.readyState !== "loading") { kur(); dugme(); }
})();
