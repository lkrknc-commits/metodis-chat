
/* rehber_tab.js  v5  ·  4. ALT SEKME: Sohbetler | Durum | Aramalar | Rehber */
(function () {
  "use strict";
  var SURUM = "5";
  var $ = function (id) { return document.getElementById(id); };
  function toast(m, k) { try { if (typeof window.toast === "function") return window.toast(m, k); } catch (e) {} console.log("[rehber]", m); }

  var kayit = [], yukleniyor = false;

  function norm(raw) {
    try { if (window.P2PInvite && window.P2PInvite.normPhone) { var v = window.P2PInvite.normPhone(raw); if (v) return v; } } catch (e) {}
    var d = String(raw || "").replace(/[^0-9]/g, "");
    return d.length >= 6 ? ("+" + d) : "";
  }
  function anahtar(t) { var d = String(t || "").replace(/[^0-9]/g, ""); return d.length > 10 ? d.slice(-10) : d; }
  function durum(m) { var d = $("rbDurum"); if (d) d.textContent = m || ""; }

  function stilEkle() {
    if ($("rbStil")) return;
    var s = document.createElement("style"); s.id = "rbStil";
    s.textContent = [
      "#rbOverlay{position:fixed;left:0;right:0;top:0;display:none;flex-direction:column;background:#0b1220;z-index:65}",
      "#rbOverlay.on{display:flex}",
      ".rb-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}",
      ".rb-title{flex:1;font-size:15px;font-weight:700;color:#e6edf7}",
      ".rb-x{width:32px;height:32px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#e6edf7;font-size:14px}",
      ".rb-ara{margin:10px 12px 8px;padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:13px}",
      ".rb-tools{display:flex;gap:6px;padding:0 12px 8px}",
      ".rb-tools button{flex:1;padding:9px;border-radius:9px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:12.5px}",
      ".rb-tools button:active{transform:scale(.98)}",
      ".rb-durum{font-size:11.5px;color:#9aa9c2;padding:0 14px 6px;min-height:15px;line-height:1.4}",
      ".rb-list{list-style:none;margin:0;padding:0 8px 20px;overflow-y:auto;flex:1;min-height:0}",
      ".rb-item{display:flex;align-items:center;gap:9px;padding:9px 8px;border-radius:10px}",
      ".rb-item:active{background:rgba(255,255,255,.06)}",
      ".rb-av{width:36px;height:36px;border-radius:50%;flex:0 0 36px;background:rgba(255,255,255,.10);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#cfe0f7;overflow:hidden}",
      ".rb-av img{width:100%;height:100%;object-fit:cover}",
      ".rb-tx{flex:1;min-width:0}",
      ".rb-ad{font-size:13.5px;font-weight:600;color:#e6edf7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-alt{font-size:11.5px;color:#9aa9c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-app{font-size:10px;font-weight:700;color:#22c55e;border:1px solid rgba(34,197,94,.45);border-radius:6px;padding:1px 5px;margin-left:4px;vertical-align:middle}",
      ".rb-act{display:flex;gap:5px;flex:0 0 auto}",
      ".rb-act button{width:32px;height:32px;border-radius:9px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:14px;line-height:1}",
      ".rb-act button.c{color:#3b82f6;border-color:rgba(59,130,246,.4)}",
      ".rb-act button.g{color:#22c55e;border-color:rgba(34,197,94,.45)}",
      ".rb-act button.v{color:#3b82f6;border-color:rgba(59,130,246,.4)}",
      ".rb-bos{padding:22px 16px;text-align:center;color:#9aa9c2;font-size:12.5px;line-height:1.7}"
    ].join("");
    document.head.appendChild(s);
  }

  function kur() {
    if ($("rbTabBtn")) return true;
    var bar = $("tabBar"); if (!bar) return false;
    var btn = document.createElement("button");
    btn.className = "tb-item"; btn.id = "rbTabBtn"; btn.setAttribute("data-tab", "rehber");
    btn.innerHTML = '<span class="tb-ico">\uD83D\uDC65</span><span class="tb-lbl">Rehber</span>';
    bar.appendChild(btn);

    var ov = document.createElement("div"); ov.id = "rbOverlay";
    ov.innerHTML =
      '<input class="rb-ara" id="rbAra" placeholder="Rehberde ara" />' +
      '<div class="rb-tools"><button id="rbYukle">\uD83D\uDCC7 Rehberden Y\u00FCkle</button>' +
      '<button id="rbDavet">\u2709\uFE0F Davet</button></div>' +
      '<div class="rb-durum" id="rbDurum"></div>' +
      '<ul class="rb-list" id="rbList"></ul>';
    document.body.appendChild(ov);

    btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); ac(); }, true);
    Array.prototype.forEach.call(bar.children, function (b) {
      if (b !== btn) b.addEventListener("click", function () { kapat(); }, true);
    });
    var rbK = $("rbKapat"); if (rbK) rbK.addEventListener("click", kapat);
    $("rbYukle").addEventListener("click", function () { rehberOku(true); });
    $("rbDavet").addEventListener("click", function () {
      try { if (window.P2PInvite && window.P2PInvite.open) return window.P2PInvite.open(); } catch (e) {}
      toast("Davet ekran\u0131 a\u00E7\u0131lamad\u0131", "err");
    });
    $("rbAra").addEventListener("input", ciz);
    $("rbList").addEventListener("click", tikla);
    return true;
  }

  function ac() {
    var ov = $("rbOverlay"), bar = $("tabBar");
    if (!ov) return;
    var h = bar && bar.offsetHeight ? bar.offsetHeight : 62;
    ov.style.bottom = h + "px";
    ov.classList.add("on");
    if (bar) Array.prototype.forEach.call(bar.children, function (b) {
      b.classList.toggle("active", b.id === "rbTabBtn");
    });
    if (!kayit.length) rehberOku(false);
    else ciz();
  }
  function kapat() {
    var ov = $("rbOverlay"); if (ov) ov.classList.remove("on");
    var b = $("rbTabBtn"); if (b) b.classList.remove("active");
  }

  function eklenti() {
    var C = window.Capacitor;
    if (!C || !C.Plugins) return null;
    return C.Plugins.Contacts || null;
  }

  async function rehberOku(zorla) {
    if (yukleniyor) return;
    var P = eklenti();
    if (!P) { durum("Rehber yaln\u0131zca uygulamada okunur. Taray\u0131c\u0131da numara ekleyin."); return; }
    yukleniyor = true;
    durum("\u0130zin isteniyor\u2026");

    var izHata = "";
    try {
      var c0 = (typeof P.checkPermissions === "function") ? await P.checkPermissions() : null;
      var st0 = c0 && c0.contacts;
      if (!(st0 === "granted" || st0 === "limited")) {
        var iz = await P.requestPermissions();
        var st = iz && iz.contacts;
        if (st === "granted" || st === "limited") st0 = st;
      }
    } catch (e) { izHata = (e && e.message ? e.message : String(e)); }

    durum("Rehber okunuyor\u2026");
    var ham = [];
    try {
      var res = await P.getContacts({ projection: { name: true, phones: true } });
      ham = (res && (res.contacts || res)) || [];
    } catch (e) {
      var em = (e && e.message ? e.message : String(e));
      var yazi = "Rehber okunamad\u0131: " + em;
      if (izHata) yazi += " (" + izHata + ")";
      if (/write|permission|izin/i.test(em + " " + izHata)) {
        yazi += " \u2014 Ayarlar \u2192 Uygulamalar \u2192 Metodis Chat \u2192 \u0130zinler \u2192 Ki\u015Filer \u2192 \u0130zin ver.";
        if (/write/i.test(em + " " + izHata)) yazi += " Yazma izni istiyorsa APK eski olabilir: g\u00FCncel APK\u2019y\u0131 (APK 11 veya \u00FCst\u00FC) kurun.";
      }
      durum(yazi);
      yukleniyor = false; return;
    }

    var gor = [], tel = [];
    for (var i = 0; i < ham.length && gor.length < 300; i++) {
      var c = ham[i]; if (!c) continue;
      var ph = c.phones || [];
      for (var j = 0; j < ph.length; j++) {
        var num = ph[j] && (ph[j].number || ph[j]);
        var n = norm(num); if (!n) continue;
        gor.push({ ad: (c.name && (c.name.display || c.name.given)) || n, tel: n, uid: null });
        tel.push(n);
        break;
      }
    }
    kayit = gor;
    durum(tel.length ? ("E\u015Fle\u015Ftiriliyor\u2026 " + tel.length + " numara") : "Rehberde numara bulunamad\u0131.");

    var esles = {}, haritaVar = false, donen = 0;
    try {
      if (tel.length && window.P2PCloud && typeof window.P2PCloud.matchContacts === "function") {
        var r = await window.P2PCloud.matchContacts(tel);
        var arr = (r && (r.matches || r)) || [];
        donen = arr.length;
        for (var k = 0; k < arr.length; k++) {
          var m = arr[k] || {};
          var kk = anahtar(m.phone || m.phone_e164 || m.tel || "");
          if (kk) { esles[kk] = m; haritaVar = true; }
        }
      }
    } catch (e) { console.log("[rehber] eslesme hatasi", e); }

    for (var z = 0; z < kayit.length; z++) {
      var e2 = esles[anahtar(kayit[z].tel)];
      if (e2) {
        kayit[z].uid = e2.uid || e2.user_id || e2.id || null;
        kayit[z].kullanici = e2.username || e2.nickname || e2.nick || "";
        if (e2.avatar_url || e2.avatar) kayit[z].avatar = e2.avatar_url || e2.avatar;
      }
    }
    kayit.sort(function (a, b) { return (b.uid ? 1 : 0) - (a.uid ? 1 : 0) || a.ad.localeCompare(b.ad); });
    var say = kayit.filter(function (x) { return x.uid; }).length;
    if (say) durum(say + " ki\u015Fi uygulamada \u00B7 " + kayit.length + " ki\u015Fi listelendi");
    else if (donen && !haritaVar) durum("E\u015Fle\u015Fme haritas\u0131 gelmedi \u00B7 Supabase\u2019te match_contacts_map SQL\u2019ini \u00E7al\u0131\u015Ft\u0131r\u0131n");
    else durum(kayit.length + " ki\u015Fi listelendi \u00B7 uygulamada e\u015Fle\u015Fme yok");
    yukleniyor = false;
    ciz();
  }

  function ciz() {
    var ul = $("rbList"); if (!ul) return;
    var q = ($("rbAra") && $("rbAra").value || "").toLowerCase().trim();
    var list = kayit.filter(function (x) {
      if (!q) return true;
      return (x.ad || "").toLowerCase().indexOf(q) >= 0 || (x.tel || "").indexOf(q) >= 0 || (x.kullanici || "").toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) {
      ul.innerHTML = '<li class="rb-bos">' + (kayit.length ? "Sonu\u00E7 yok." : "\u201C\uD83D\uDCC7 Rehberden Y\u00FCkle\u201D d\u00FC\u011Fmesine bas\u0131n.<br/>Uygulamada olan ki\u015Filer ye\u015Fil etiketle g\u00F6r\u00FCn\u00FCr.") + '</li>';
      return;
    }
    var h = "";
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      var av = x.avatar ? '<img src="' + x.avatar + '" alt="" />' : (x.ad || "?").slice(0, 1).toUpperCase();
      var on = x.uid ? '<span class="rb-app">Uygulamada</span>' : "";
      var act = x.uid
        ? '<button class="c" data-istek="' + x.uid + '" title="Sohbet / Ba\u011Flant\u0131 iste\u011Fi">\uD83D\uDCAC</button>' +
          '<button class="g" data-ses="' + x.uid + '" title="Sesli ara">\uD83D\uDCDE</button>' +
          '<button class="v" data-video="' + x.uid + '" title="G\u00F6r\u00FCnt\u00FCl\u00FC ara">\uD83D\uDCF9</button>'
        : '<button class="g" data-sms="' + x.tel + '" title="SMS davet">\u2709\uFE0F</button>';
      h += '<li class="rb-item"><div class="rb-av">' + av + '</div><div class="rb-tx">' +
           '<div class="rb-ad">' + (x.ad || x.tel) + on + '</div>' +
           '<div class="rb-alt">' + (x.kullanici ? ("@" + x.kullanici + " \u00B7 ") : "") + x.tel + '</div></div>' +
           '<div class="rb-act">' + act + '</div></li>';
    }
    ul.innerHTML = h;
  }

  function kisiCid(uid) {
    try {
      var ct = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {};
      if (ct[uid]) return uid;
      for (var k in ct) { if (ct[k] && (ct[k].profileId === uid || ct[k].uid === uid || ct[k].id === uid)) return k; }
    } catch (e) {}
    return null;
  }
  function ara(kind, uid) {
    var cid = kisiCid(uid);
    if (cid && typeof window.P2PCallBack === "function") {
      try { window.P2PCallBack(cid, kind); return; } catch (e) {}
    }
    var fn = (window.P2PContacts && window.P2PContacts.requestById) || (window.P2PInvite && window.P2PInvite.requestById);
    if (typeof fn === "function") {
      try { fn(uid); toast("Ba\u011Flant\u0131 iste\u011Fi g\u00F6nderildi \u00B7 kabul edilince arayabilirsiniz", "ok"); return; } catch (x) {}
    }
    toast("\u00D6nce sohbet ikonuyla ba\u011Flant\u0131 kurun", "warn");
  }

  function tikla(e) {
    var sv = e.target.closest("[data-video]");
    if (sv) { ara("video", sv.getAttribute("data-video")); return; }
    var sa = e.target.closest("[data-ses]");
    if (sa) { ara("audio", sa.getAttribute("data-ses")); return; }
    var s = e.target.closest("[data-sms]");
    if (s) {
      var tel = s.getAttribute("data-sms");
      var metin = "P2P Smart Chat uygulamas\u0131na kat\u0131l.";
      try { if (window.P2PInvite && window.P2PInvite.inviteText) metin = window.P2PInvite.inviteText() || metin; } catch (x) {}
      var href = "sms:" + tel + "?body=" + encodeURIComponent(metin);
      try { window.location.href = href; } catch (x) {}
      try { window.open(href, "_system"); } catch (x) {}
      return;
    }
    var i = e.target.closest("[data-istek]");
    if (i) {
      var uid = i.getAttribute("data-istek");
      var fn = (window.P2PContacts && window.P2PContacts.requestById) || (window.P2PInvite && window.P2PInvite.requestById);
      if (typeof fn === "function") { try { fn(uid); toast("\u0130stek g\u00F6nderildi", "ok"); } catch (x) { toast("\u0130stek g\u00F6nderilemedi", "err"); } }
      else toast("\u0130stek yolu haz\u0131r de\u011Fil", "err");
    }
  }

  function baslat() {
    stilEkle();
    if (kur()) return;
    var n = 0, t = setInterval(function () { if (kur() || ++n > 40) clearInterval(t); }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", baslat);
  else setTimeout(baslat, 600);

  window.P2PRehber = {
    yenile: function () { return rehberOku(true); },
    liste: function () { return kayit; },
    ac: ac, kapat: kapat, surum: SURUM
  };
})();
