/* ============================================================
   rehber_tab.js  ·  Alt sekme: Sohbetler | Rehber
   ADIM 1: cihaz rehberini oku, uygulama kullanicilariyla eslestir
   ============================================================ */
(function () {
  "use strict";

  var SURUM = "1";
  var $ = function (id) { return document.getElementById(id); };
  function toast(m, k) { try { if (typeof window.toast === "function") return window.toast(m, k); } catch (e) {} console.log("[rehber]", m); }

  var kayit = [];          // { ad, tel, uid, kullanici }
  var yukleniyor = false;

  /* ---------- telefon normalizasyonu (invite.js ile ayni kural) ---------- */
  function norm(raw) {
    try { if (window.P2PInvite && window.P2PInvite.normPhone) return window.P2PInvite.normPhone(raw) || ""; } catch (e) {}
    var s = String(raw || "").replace(/[^0-9+]/g, "");
    return s.replace(/[^0-9]/g, "").length >= 6 ? s : "";
  }
  function anahtar(tel) { return String(tel || "").replace(/[^0-9]/g, ""); }

  /* ---------- stil ---------- */
  function stilEkle() {
    if ($("rbStil")) return;
    var s = document.createElement("style");
    s.id = "rbStil";
    s.textContent = [
      ".rb-seg{display:flex;gap:6px;padding:0 12px 8px}",
      ".rb-seg-btn{flex:1;padding:7px 8px;border-radius:9px;border:1px solid rgba(255,255,255,.10);",
      "background:rgba(255,255,255,.04);color:var(--fg-dim,#9aa9c2);font-size:12.5px;font-weight:600;cursor:pointer}",
      ".rb-seg-btn.active{background:rgba(59,130,246,.18);border-color:rgba(59,130,246,.5);color:#fff}",
      ".rb-panel{display:none;flex-direction:column;min-height:0;flex:1}",
      ".rb-panel.on{display:flex}",
      "#chatList.rb-gizli,.search-wrap.rb-gizli{display:none!important}",
      ".rb-tools{display:flex;gap:6px;padding:0 12px 8px}",
      ".rb-tools button{flex:1;padding:6px;border-radius:8px;border:1px solid rgba(255,255,255,.10);",
      "background:rgba(255,255,255,.05);color:var(--fg,#e6edf7);font-size:12px;cursor:pointer}",
      ".rb-tools button:active{transform:scale(.97)}",
      ".rb-list{list-style:none;margin:0;padding:0 8px 12px;overflow-y:auto;flex:1;min-height:0}",
      ".rb-item{display:flex;align-items:center;gap:9px;padding:8px 8px;border-radius:10px}",
      ".rb-item:hover{background:rgba(255,255,255,.05)}",
      ".rb-av{width:34px;height:34px;border-radius:50%;flex:0 0 34px;background:rgba(255,255,255,.10);",
      "display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#cfe0f7;overflow:hidden}",
      ".rb-av img{width:100%;height:100%;object-fit:cover}",
      ".rb-tx{flex:1;min-width:0}",
      ".rb-ad{font-size:13.5px;font-weight:600;color:var(--fg,#e6edf7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-alt{font-size:11.5px;color:var(--fg-dim,#9aa9c2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-app{font-size:10px;font-weight:700;color:#22c55e;border:1px solid rgba(34,197,94,.45);",
      "border-radius:6px;padding:1px 5px;margin-left:4px;vertical-align:middle}",
      ".rb-act{display:flex;gap:4px;flex:0 0 auto}",
      ".rb-act button{width:30px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,.10);",
      "background:rgba(255,255,255,.05);color:#e6edf7;font-size:13px;cursor:pointer;line-height:1}",
      ".rb-act button.c{color:#3b82f6;border-color:rgba(59,130,246,.4)}",
      ".rb-bos{padding:18px 14px;text-align:center;color:var(--fg-dim,#9aa9c2);font-size:12.5px;line-height:1.6}",
      ".rb-ara{margin:0 12px 8px;padding:7px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.10);",
      "background:rgba(255,255,255,.05);color:var(--fg,#e6edf7);font-size:12.5px;width:calc(100% - 24px);box-sizing:border-box}",
      ".rb-durum{font-size:11px;color:var(--fg-dim,#9aa9c2);padding:0 14px 6px}"
    ].join("");
    document.head.appendChild(s);
  }

  /* ---------- iskelet ---------- */
  function kur() {
    if ($("rbSeg")) return true;
    var liste = $("chatList");
    if (!liste || !liste.parentNode) return false;
    var kutu = liste.parentNode;

    var seg = document.createElement("div");
    seg.className = "rb-seg"; seg.id = "rbSeg";
    seg.innerHTML = '<button class="rb-seg-btn active" data-rb="chats">Sohbetler</button>' +
                    '<button class="rb-seg-btn" data-rb="rehber">Rehber</button>';
    kutu.insertBefore(seg, liste);

    var panel = document.createElement("div");
    panel.className = "rb-panel"; panel.id = "rbPanel";
    panel.innerHTML =
      '<input class="rb-ara" id="rbAra" placeholder="Rehberde ara" />' +
      '<div class="rb-tools">' +
        '<button id="rbYukle">📇 Rehberden Yükle</button>' +
        '<button id="rbDavet">✉️ Davet</button>' +
      '</div>' +
      '<div class="rb-durum" id="rbDurum"></div>' +
      '<ul class="rb-list" id="rbList"></ul>';
    kutu.insertBefore(panel, liste.nextSibling);

    seg.addEventListener("click", function (e) {
      var b = e.target.closest("[data-rb]"); if (!b) return;
      var mod = b.getAttribute("data-rb");
      Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle("active", x === b); });
      if (mod === "rehber") {
        liste.classList.add("rb-gizli");
        var sw = kutu.querySelector(".search-wrap"); if (sw) sw.classList.add("rb-gizli");
        panel.classList.add("on");
        if (!kayit.length) otomatikYukle();
      } else {
        liste.classList.remove("rb-gizli");
        var sw2 = kutu.querySelector(".search-wrap"); if (sw2) sw2.classList.remove("rb-gizli");
        panel.classList.remove("on");
      }
    });

    $("rbYukle").addEventListener("click", function () { rehberOku(true); });
    $("rbDavet").addEventListener("click", function () {
      if (window.P2PInvite && window.P2PInvite.open) window.P2PInvite.open();
      else toast("Davet ekranı yüklenmedi", "err");
    });
    $("rbAra").addEventListener("input", ciz);

    return true;
  }

  /* ---------- cihaz rehberi ---------- */
  function eklenti() {
    var C = window.Capacitor;
    if (!C || !C.Plugins) return null;
    return C.Plugins.Contacts || null;
  }

  async function rehberOku(zorla) {
    if (yukleniyor) return;
    var P = eklenti();
    if (!P) {
      durum("Rehber yalnızca uygulamada okunur. Tarayıcıda manuel numara ekleyin.");
      ciz(); return;
    }
    yukleniyor = true;
    durum("İzin isteniyor…");
    try {
      var iz = await P.requestPermissions().catch(function () { return {}; });
      var st = iz && iz.contacts;
      if (st && st !== "granted" && st !== "limited") {
        durum("Rehber izni verilmedi. Telefon Ayarlar → Uygulamalar → Metodis Chat → İzinler → Kişiler yolundan açın.");
        yukleniyor = false; return;
      }
    } catch (e) {}

    durum("Rehber okunuyor…");
    var ham = [];
    try {
      var res = await P.getContacts({ projection: { name: true, phones: true } });
      ham = (res && res.contacts) || [];
    } catch (e) {
      durum("Rehber okunamadı: " + (e && e.message ? e.message : e));
      yukleniyor = false; return;
    }

    var gorulen = {}, cikti = [];
    ham.forEach(function (c) {
      var ad = (c && c.name && (c.name.display || [c.name.given, c.name.family].filter(Boolean).join(" "))) || "";
      var tels = (c && c.phones) || [];
      tels.forEach(function (p) {
        var t = norm(p && (p.number || p));
        if (!t) return;
        var k = anahtar(t);
        if (gorulen[k]) return;
        gorulen[k] = 1;
        cikti.push({ ad: ad || t, tel: t, uid: "", kullanici: "" });
      });
    });

    if (!cikti.length) { durum("Rehberde numara bulunamadı."); yukleniyor = false; return; }

    kayit = cikti;
    ciz();
    await eslestir();
    yukleniyor = false;
  }

  /* ---------- eslestirme (sunucu) ---------- */
  async function eslestir() {
    var bulut = window.P2PCloud;
    if (!bulut || !bulut.matchContacts) { durum(kayit.length + " kişi · eşleştirme sunucusu yok"); return; }

    var liste = kayit.slice(0, 300);
    var islem = 0, eslesen = 0;
    var sirada = 0, PARALEL = 6;

    durum("Eşleştiriliyor… 0/" + liste.length);

    return new Promise(function (bitir) {
      function sonraki() {
        if (sirada >= liste.length) {
          durum(eslesen > 0 ? (kayit.length + " kişi · " + eslesen + " kişi uygulamada")
                            : (kayit.length + " kişi · uygulamada kimse yok"));
          ciz(); bitir(); return;
        }
        var i = sirada++;
        (async function () {
          var k = liste[i];
          try {
            var r = await bulut.matchContacts([k.tel]);
            if (r && r.length) {
              var u = r[0];
              k.uid = u.id || u.user_id || "";
              k.kullanici = u.name || u.username || "";
              if (k.uid) eslesen++;
            }
          } catch (e) {}
          islem++;
          if (islem % 10 === 0) durum("Eşleştiriliyor… " + islem + "/" + liste.length);
          sonraki();
        })();
      }
      for (var n = 0; n < PARALEL; n++) sonraki();
    });
  }

  async function otomatikYukle() {
    var P = eklenti();
    if (!P) { durum("Rehber yalnızca uygulamada okunur. «✉️ Davet» ile numara ekleyin."); return; }
    rehberOku(false);
  }

  /* ---------- cizim ---------- */
  function durum(t) { var d = $("rbDurum"); if (d) d.textContent = t || ""; }

  function bas(ad) {
    var h = (ad || "?").trim().charAt(0).toUpperCase();
    return h || "?";
  }

  function ciz() {
    var ul = $("rbList"); if (!ul) return;
    var q = ($("rbAra") && $("rbAra").value || "").toLowerCase().trim();
    var l = kayit.filter(function (k) {
      if (!q) return true;
      return (k.ad + " " + k.tel + " " + (k.kullanici || "")).toLowerCase().indexOf(q) >= 0;
    });

    // once uygulamada olanlar
    l.sort(function (a, b) {
      if (!!b.uid - !!a.uid) return (!!b.uid) - (!!a.uid);
      return (a.ad || "").localeCompare(b.ad || "", "tr");
    });

    if (!l.length) {
      ul.innerHTML = '<li class="rb-bos">' +
        (kayit.length ? "Eşleşen kişi yok." : "Rehberi yüklemek için «📇 Rehberden Yükle».") + '</li>';
      return;
    }

    var parca = [];
    l.slice(0, 400).forEach(function (k, i) {
      var ad = k.kullanici ? (k.ad + " · " + k.kullanici) : k.ad;
      var etiket = k.uid ? '<span class="rb-app">Uygulamada</span>' : "";
      var aksiyon = k.uid
        ? '<div class="rb-act">' +
            '<button class="c" data-istek="' + k.uid + '" title="Bağlantı isteği gönder">💬</button>' +
          '</div>'
        : '<div class="rb-act">' +
            '<button data-davet="' + k.tel + '" title="SMS ile davet et">✉️</button>' +
          '</div>';
      parca.push(
        '<li class="rb-item">' +
          '<div class="rb-av">' + bas(k.ad) + '</div>' +
          '<div class="rb-tx">' +
            '<div class="rb-ad">' + kacis(ad) + etiket + '</div>' +
            '<div class="rb-alt">' + kacis(k.tel) + '</div>' +
          '</div>' + aksiyon +
        '</li>'
      );
    });
    ul.innerHTML = parca.join("");
  }

  function kacis(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- tiklama ---------- */
  document.addEventListener("click", function (e) {
    var d = e.target.closest("[data-davet]");
    if (d) {
      var tel = d.getAttribute("data-davet");
      var metin = "";
      try { metin = (window.P2PInvite && window.P2PInvite.inviteText) ? window.P2PInvite.inviteText() : "P2P Smart Chat uygulamasına katıl."; } catch (x) { metin = "P2P Smart Chat"; }
      var href = "sms:" + tel + "?body=" + encodeURIComponent(metin);
      try { window.location.href = href; } catch (x) {}
      try { window.open(href, "_system"); } catch (x) {}
      return;
    }
    var i = e.target.closest("[data-istek]");
    if (i) {
      var uid = i.getAttribute("data-istek");
      if (window.P2PContacts && window.P2PContacts.requestById) {
        try { window.P2PContacts.requestById(uid); } catch (x) { toast("İstek gönderilemedi", "err"); }
      } else toast("İstek yolu hazır değil", "err");
      return;
    }
  });

  /* ---------- baslat ---------- */
  function baslat() {
    stilEkle();
    if (kur()) return;
    var n = 0;
    var t = setInterval(function () {
      if (kur() || ++n > 40) clearInterval(t);
    }, 250);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", baslat);
  else setTimeout(baslat, 600);

  window.P2PRehber = {
    yenile: function () { return rehberOku(true); },
    liste: function () { return kayit; },
    surum: SURUM
  };
})();
