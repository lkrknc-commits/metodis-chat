/* ==========================================================
   Modül: Bildirim testi + teşhis (Faz 2 / adım 1b)
   - "Test et": izin ister, kanal kurar, bildirim gönderir
   - "Teşhis": ekranda köprü/eklenti durumunu gösterir
   Sonuç ekranda <pre> içinde YAZI olarak görünür (toast'a bağımlı değil).
   ========================================================== */
(function () {
  "use strict";
  var CH = "metodis_msgs";

  function P(name) {
    var C = window.Capacitor;
    return (C && C.Plugins) ? C.Plugins[name] : null;
  }
  function box() { return document.getElementById("notifOut"); }
  function show(lines) {
    var b = box();
    if (!b) { try { alert(lines.join("\n")); } catch (e) {} return; }
    b.style.display = "block";
    b.textContent = lines.join("\n");
  }

  function diag() {
    var L = [], C = window.Capacitor;
    L.push("Capacitor: " + (typeof C));
    if (C) {
      try { L.push("platform: " + (C.getPlatform ? C.getPlatform() : "?")); } catch (e) {}
      try { L.push("native: " + (C.isNativePlatform ? C.isNativePlatform() : "?")); } catch (e) {}
      var ps = (C.Plugins || {});
      L.push("plugins: " + (Object.keys(ps).join(", ") || "(bos)"));
      L.push("LocalNotifications: " + (ps.LocalNotifications ? "VAR" : "YOK"));
      L.push("Badge: " + (ps.Badge ? "VAR" : "YOK"));
    } else {
      L.push("-> koprü yok: sayfa native katmana ulasamiyor");
    }
    L.push("UA: " + navigator.userAgent.slice(0, 110));
    show(L);
    return L;
  }

  async function test() {
    var L = diag(), LN = P("LocalNotifications");
    if (!LN) { L.push("SONUC: eklenti yok, bildirim gonderilemez"); show(L); return; }
    try {
      var cp = await LN.checkPermissions();
      L.push("check: " + JSON.stringify(cp));
      if (cp.display !== "granted") {
        var rp = await LN.requestPermissions();
        L.push("request: " + JSON.stringify(rp));
      }
    } catch (e) { L.push("izin HATA: " + (e && e.message ? e.message : e)); }
    try {
      await LN.createChannel({ id: CH, name: "Metodis mesajlari", importance: 4, visibility: 1, sound: "default", vibration: true });
      L.push("kanal: ok");
    } catch (e) { L.push("kanal HATA: " + (e && e.message ? e.message : e)); }
    try {
      await LN.schedule({ notifications: [{ id: 4711, title: "Metodis Chat", body: "Bildirim sesi calisiyor", channelId: CH, autoCancel: true }] });
      L.push("bildirim: gonderildi");
    } catch (e) { L.push("bildirim HATA: " + (e && e.message ? e.message : e)); }
    show(L);
  }

  function install() {
    if (document.getElementById("notifTestRow")) return true;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return false;
    var d = document.createElement("div");
    d.id = "notifTestRow";
    d.className = "notify-block";
    d.innerHTML =
      '<div class="row-between"><span class="label-mini">Bildirim ve ses testi</span>' +
      '<span><button class="btn ghost" id="notifTestBtn" type="button">Test et</button> ' +
      '<button class="btn ghost" id="notifDiagBtn" type="button">Teshis</button></span></div>' +
      '<pre id="notifOut" style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.45;margin:8px 0 0;padding:8px;border-radius:8px;background:rgba(0,0,0,.35);color:#9ef;max-height:42vh;overflow:auto"></pre>';
    tab.appendChild(d);
    var b1 = document.getElementById("notifTestBtn"), b2 = document.getElementById("notifDiagBtn");
    if (b1) b1.addEventListener("click", function (e) { e.preventDefault(); test(); });
    if (b2) b2.addEventListener("click", function (e) { e.preventDefault(); diag(); });
    return true;
  }

  var tries = 0;
  var t = setInterval(function () { tries++; if (install() || tries >= 20) clearInterval(t); }, 700);

  window.P2PNotifTest = test;
  window.P2PNotifDiag = diag;
  if (document.readyState !== "loading") install();
})();
