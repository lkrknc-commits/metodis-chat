/* ==========================================================
   Modül: Bildirim testi (Faz 2 / adım 1)
   - Android bildirim iznini ister
   - Kanal oluşturur (yüksek öncelik, ses)
   - Test bildirimi gönderir
   - Rozet dener
   Profilde "Bildirim testi" satırı ekler.
   ========================================================== */
(function () {
  "use strict";
  var CAP = window.Capacitor || null;
  function P(name) { return (CAP && CAP.Plugins) ? CAP.Plugins[name] : null; }
  function isNative() { return !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform()); }
  function say(m) { if (typeof window.toast === "function") { try { window.toast(m, "ok"); return; } catch (e) {} } }
  var CH = "metodis_msgs";

  async function ensureChannel(LN) {
    try {
      await LN.createChannel({
        id: CH,
        name: "Metodis mesajları",
        description: "Yeni mesaj ve arama bildirimleri",
        importance: 4,
        visibility: 1,
        sound: "default",
        vibration: true
      });
      return true;
    } catch (e) { return false; }
  }

  async function test() {
    var out = [];
    var LN = P("LocalNotifications");
    if (!LN) { out.push("eklenti yok (eski APK)"); say(out.join(" · ")); return; }

    try {
      var perm = await LN.checkPermissions();
      if (perm.display !== "granted") perm = await LN.requestPermissions();
      out.push("izin " + (perm.display || "?"));
      if (perm.display !== "granted") { say("Bildirim izni verilmedi: " + out.join(" · ")); return; }
    } catch (e) { out.push("izin hata: " + e.message); }

    var chOk = await ensureChannel(LN);
    out.push("kanal " + (chOk ? "ok" : "yok"));

    try {
      await LN.schedule({
        notifications: [{
          id: 4711,
          title: "Metodis Chat",
          body: "Bildirim sesi çalışıyor ✅",
          channelId: CH,
          autoCancel: true
        }]
      });
      out.push("bildirim gönderildi");
    } catch (e) { out.push("bildirim hata: " + e.message); }

    var B = P("Badge");
    if (B) {
      try { await B.set({ count: 3 }); out.push("rozet 3"); }
      catch (e) { out.push("rozet hata: " + e.message); }
    } else { out.push("rozet eklentisi yok"); }

    say(out.join(" · "));
  }

  function install() {
    if (document.getElementById("notifTestRow")) return true;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return false;
    var box = document.createElement("div");
    box.id = "notifTestRow";
    box.className = "notify-block";
    box.innerHTML =
      '<div class="row-between"><span class="label-mini">🔔 Bildirim ve ses testi</span>' +
      '<button class="btn ghost" id="notifTestBtn" type="button">Test et</button></div>';
    tab.appendChild(box);
    var b = document.getElementById("notifTestBtn");
    if (b) b.addEventListener("click", function (e) { e.preventDefault(); test(); });
    return true;
  }

  // sınırlı deneme: 20 x 700 ms = 14 sn, sonra durur (kalıcı zamanlayıcı yok)
  var tries = 0;
  var t = setInterval(function () {
    tries++;
    if (install() || tries >= 20) clearInterval(t);
  }, 700);

  window.P2PNotifTest = test;
  if (document.readyState !== "loading") install();
})();
