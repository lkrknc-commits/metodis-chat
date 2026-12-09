/* ==========================================================
   Modul: FCM push kaydi (uygulama KAPALIYKEN bildirim)
   - izin ister, FCM token alir, Supabase'e yazar
   - on planda gelen push'u sesli yerel bildirime cevirir
   Mobil olmayan ortamda sessizce devre disi kalir.
   ========================================================== */
(function () {
  "use strict";
  var CH = "metodis_msgs_chat", SES = "ping.wav";
  var durum = { izin: "?", token: "", kayit: "bekliyor", hata: "" };

  function C() { return window.Capacitor || null; }
  function PN() { var c = C(); return (c && c.Plugins && c.Plugins.PushNotifications) || null; }
  function LN() { var c = C(); return (c && c.Plugins && c.Plugins.LocalNotifications) || null; }
  function isNative() { var c = C(); return !!(c && c.isNativePlatform && c.isNativePlatform()); }

  function native(plugin, method, opts) {
    var c = C();
    if (!c || typeof c.nativePromise !== "function") return Promise.reject(new Error("kopru yok"));
    return new Promise(function (res, rej) {
      try {
        var p = c.nativePromise(plugin, method, opts || {});
        if (p && typeof p.then === "function") p.then(res, rej); else res(p);
      } catch (e) { rej(e); }
    });
  }

  var kanalHazir = false;
  function kanalKur() {
    if (kanalHazir) return Promise.resolve(true);
    var ln = LN();
    var call = ln && ln.createChannel
      ? function () { return ln.createChannel({ id: CH, name: "Sohbet bildirimleri", description: "Yeni mesaj ve arama", importance: 4, visibility: 1, sound: SES, vibration: true, lights: true }); }
      : function () { return native("LocalNotifications", "createChannel", { id: CH, name: "Sohbet bildirimleri", description: "Yeni mesaj ve arama", importance: 4, visibility: 1, sound: SES, vibration: true, lights: true }); };
    return Promise.resolve(call()).then(function () { kanalHazir = true; return true; })
      .catch(function () { return false; });
  }

  function tokenKaydet(token) {
    durum.token = token;
    return new Promise(function (res) {
      try {
        var CL = window.P2PCloud;
        if (!CL || !CL.client) { durum.kayit = "bulut yok"; return res(false); }
        var c = CL.client();
        if (!c) { durum.kayit = "istemci yok"; return res(false); }
        Promise.resolve(CL.currentUser()).then(function (u) {
          if (!u) { durum.kayit = "oturum yok"; return res(false); }
          c.from("push_tokens")
            .upsert({ token: token, user_id: u.id, platform: "android", updated_at: new Date().toISOString() },
                    { onConflict: "token" })
            .then(function (r) {
              if (r && r.error) { durum.kayit = "hata: " + r.error.message; durum.hata = r.error.message; res(false); }
              else { durum.kayit = "yazildi"; res(true); }
            })
            .catch(function (e) { durum.kayit = "hata: " + (e && e.message); res(false); });
        }).catch(function () { durum.kayit = "oturum alinamadi"; res(false); });
      } catch (e) { durum.kayit = "hata: " + (e && e.message); res(false); }
    });
  }

  function yerelBildirim(title, body) {
    return kanalKur().then(function (ok) {
      if (!ok) return false;
      var id = (Math.floor(Date.now() / 1000) % 80000) + 2000;
      var opts = { notifications: [{ id: id, title: title || "Metodis Chat", body: body || "", channelId: CH, autoCancel: true }] };
      var ln = LN();
      return Promise.resolve(ln && ln.schedule ? ln.schedule(opts) : native("LocalNotifications", "schedule", opts))
        .then(function () { return true; }).catch(function () { return false; });
    });
  }

  function baglan() {
    if (!isNative()) { durum.izin = "web"; durum.kayit = "native degil"; return Promise.resolve(durum); }
    var pn = PN();
    if (!pn) { durum.izin = "yok"; durum.kayit = "eklenti yok"; return Promise.resolve(durum); }

    pn.addListener("registration", function (t) { tokenKaydet((t && t.value) || ""); });
    pn.addListener("registrationError", function (e) { durum.kayit = "kayit hatasi: " + JSON.stringify(e); });
    pn.addListener("pushNotificationReceived", function (n) {
      var d = (n && n.data) || {};
      yerelBildirim((n && n.title) || "Metodis Chat", (n && n.body) || d.body || "Yeni mesaj");
    });
    pn.addListener("pushNotificationActionPerformed", function () {
      try { var b = document.querySelector('[data-tab="inbox"], #tabInbox, .tabbar'); if (b) b.click(); } catch (e) {}
    });

    return kanalKur()
      .then(function () { return pn.checkPermissions(); })
      .then(function (p) {
        if (p && p.receive === "granted") return p;
        return pn.requestPermissions();
      })
      .then(function (p) {
        durum.izin = (p && p.receive) || "?";
        if (durum.izin !== "granted") { durum.kayit = "izin yok"; return null; }
        return pn.register();
      })
      .then(function () { if (!durum.token) durum.kayit = "token bekleniyor"; return durum; })
      .catch(function (e) { durum.kayit = "hata: " + (e && e.message); return durum; });
  }

  var denendi = false;
  function baslat() {
    if (denendi) return; denendi = true;
    setTimeout(function () { baglan(); }, 1500);
  }

  window.P2PPush = {
    baslat: baglan,
    durum: function () { return durum; },
    yenidenKaydet: function () { return durum.token ? tokenKaydet(durum.token) : baglan(); }
  };

  if (document.readyState === "complete" || document.readyState === "interactive") baslat();
  else document.addEventListener("DOMContentLoaded", baslat);
  window.addEventListener("p2p-login", baslat);
})();
