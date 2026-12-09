
/* Metodis — bildirim kanali bekcisi
   Her acilista kanalin VAR oldugunu ve sesinin ping.wav oldugunu dogrular.
   Yoksa veya sesse: siler, yeniden kurar. */
(function () {
  "use strict";
  var CH = "metodis_msgs_chat", SES = "ping.wav";

  function cap() { try { return window.Capacitor || null; } catch (e) { return null; } }
  function ln(method, opt) {
    var c = cap(); if (!c) return Promise.reject(new Error("Capacitor yok"));
    if (c.Plugins && c.Plugins.LocalNotifications && typeof c.Plugins.LocalNotifications[method] === "function")
      return Promise.resolve(c.Plugins.LocalNotifications[method](opt || {}));
    if (typeof c.nativePromise === "function") return c.nativePromise("LocalNotifications", method, opt || {});
    return Promise.reject(new Error("kopru yok"));
  }
  function kanalAyari(ch) {
    var s = "";
    try {
      if (typeof ch.sound === "string") s = ch.sound;
      else if (ch.sound && typeof ch.sound === "object") s = ch.sound.name || ch.sound.value || JSON.stringify(ch.sound);
      else if (typeof ch.soundName === "string") s = ch.soundName;
    } catch (e) {}
    return String(s || "");
  }
  function kur() {
    return ln("deleteChannel", { id: CH }).catch(function () { return null; }).then(function () {
      return ln("createChannel", { id: CH, name: "Metodis mesajlari", description: "Yeni mesaj bildirimleri",
        importance: 4, visibility: 1, sound: SES, vibration: true, lights: true, lightColor: "#25d366" });
    });
  }
  function kontrol() {
    return ln("listChannels", {}).then(function (r) {
      var list = (r && (r.channels || r)) || [];
      var ch = null;
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].id === CH) { ch = list[i]; break; } }
      if (!ch) return kur().then(function () { return "kanal yoktu, olusturuldu"; });
      var s = kanalAyari(ch);
      if (s.indexOf("ping") >= 0) return "kanal saglam (" + s + ")";
      return kur().then(function () { return "kanal sessizdi (" + (s || "bos") + "), yeniden kuruldu"; });
    }).catch(function (e) { return "kontrol edilemedi: " + (e && e.message ? e.message : e); });
  }

  window.P2PKanalKontrol = kontrol;
  function basla() { kontrol().then(function (m) { try { console.log("[kanal]", m); } catch (e) {} }); }
  if (document.readyState === "complete") setTimeout(basla, 1200);
  else window.addEventListener("load", function () { setTimeout(basla, 1200); });
})();
