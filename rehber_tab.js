/* rehber_tab.js  v11 ·  4. ALT SEKME: Sohbetler | Durum | Aramalar | Rehber */
(function () {
  "use strict";
  var SURUM = "11";
  var $ = function (id) { return document.getElementById(id); };
  function toast(m, k) { try { if (typeof window.toast === "function") return window.toast(m, k); } catch (e) {} console.log("[rehber]", m); }

  var kayit = [], yukleniyor = false, sonOkuma = 0, izinSoruldu = false, sekme = "rehber";

  function norm(raw) {
    try { if (window.P2PInvite && window.P2PInvite.normPhone) { var v = window.P2PInvite.normPhone(raw); if (v) return v; } } catch (e) {}
    var d = String(raw || "").replace(/[^0-9]/g, "");
    return d.length >= 6 ? ("+" + d) : "";
  }
  function anahtar(t) { var d = String(t || "").replace(/[^0-9]/g, ""); return d.length > 10 ? d.slice(-10) : d; }
  function durum(m) { var d = $("rbDurum"); if (d) d.textContent = m || ""; }
  function yerelOku() {
    try { return JSON.parse(localStorage.getItem("p2p_yerel_rehber_v1") || "[]") || []; } catch (e) { return []; }
  }
  function yerelYaz(liste) {
    try { localStorage.setItem("p2p_yerel_rehber_v1", JSON.stringify(liste || [])); } catch (e) {}
  }
  function listeSirala(a, b) { return (b.uid ? 1 : 0) - (a.uid ? 1 : 0) || String(a.ad || "").localeCompare(String(b.ad || "")); }

  function stilEkle() {
    if ($("rbStil")) return;
    var s = document.createElement("style"); s.id = "rbStil";
    s.textContent = [
      "#rbOverlay{position:fixed;left:0;right:0;top:0;display:none;flex-direction:column;background:#0b1220;z-index:65}",
      "#rbOverlay.on{display:flex}",
      ".rb-ara{margin:10px 12px 6px;padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:13px}",
      ".rb-tabs{display:flex;gap:8px;padding:0 12px 6px}",
      ".rb-tabs button{flex:1;padding:8px 4px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#9aa9c2;font-size:12px;font-weight:600;white-space:nowrap}",
      ".rb-tabs button.on{background:rgba(34,197,94,.16);border-color:rgba(34,197,94,.45);color:#4ade80}",
      ".rb-tools{display:flex;gap:6px;padding:0 12px 8px}",
      ".rb-tools button{flex:1;padding:9px 4px;border-radius:9px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:12px}",
      ".rb-tools button:active{transform:scale(.98)}",
      ".rb-ekle{display:none;flex-direction:column;gap:6px;padding:10px 12px 10px;border-top:1px solid rgba(255,255,255,.08)}",
      ".rb-ekle.on{display:flex}",
      ".rb-ekle input{padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#e6edf7;font-size:13px}",
      ".rb-durum{font-size:11.5px;color:#9aa9c2;padding:0 14px 6px;min-height:15px;line-height:1.4}",
      ".rb-list{list-style:none;margin:0;padding:0 8px 20px;overflow-y:auto;flex:1;min-height:0}",
      ".rb-item{display:flex;align-items:center;gap:9px;padding:9px 8px;border-radius:10px}",
      ".rb-item:active{background:rgba(255,255,255,.06)}",
      ".rb-av{width:36px;height:36px;border-radius:50%;flex:0 0 36px;background:rgba(255,255,255,.10);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#cfe0f7;overflow:hidden}",
      ".rb-av img{width:100%;height:100%;object-fit:cover}",
      ".rb-tx{flex:1;min-width:0}",
      ".rb-ad{font-size:13.5px;font-weight:600;color:#e6edf7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-alt{font-size:11.5px;color:#9aa9c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rb-act{display:flex;gap:10px;flex:0 0 auto;margin-left:4px}",
      ".rb-act button{width:36px;height:36px;border-radius:10px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.05);color:#e6edf7;font-size:15px;line-height:1}",
      ".rb-act button.c{color:#3b82f6;border-color:rgba(59,130,246,.4)}",
      ".rb-act button.g{color:#22c55e;border-color:rgba(34,197,94,.45)}",
      ".rb-act button.v{color:#3b82f6;border-color:rgba(59,130,246,.4)}",
      ".rb-bos{padding:22px 16px;text-align:center;color:#9aa9c2;font-size:12.5px;line-height:1.7}",
      "#caAdd{display:none!important}"
    ].join("");
    document.head.appendChild(s);
  }

  function kur() {
    if ($("rbTabBtn")) return true;
    var bar = $("tabBar"); if (!bar) return false;
    var btn = document.createElement("button");
    btn.className = "tb-item"; btn.id = "rbTabBtn"; btn.setAttribute("data-tab", "rehber");
    btn.innerHTML = '<span class="tb-ico"><img src="icons/book.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></span><span class="tb-lbl">Rehber</span>';
    bar.appendChild(btn);

    var ov = document.createElement("div"); ov.id = "rbOverlay";
    ov.innerHTML =
      '<input class="rb-ara" id="rbAra" placeholder="Rehberde ara" />' +
      '<div class="rb-tabs">' +
        '<button id="rbSekRehber" class="on">\uD83D\uDC65 Rehber</button>' +
        '<button id="rbEkle">\u2795 Ki\u015Fi Ekle</button>' +
        '<button id="rbSekApp">\uD83D\uDCF1 App Kullananlar</button>' +
      '</div>' +
      '<div class="rb-ekle" id="rbEkleBox">' +
        '<input id="rbEkAd" placeholder="Ad" maxlength="40" />' +
        '<input id="rbEkSoyad" placeholder="Soyad" maxlength="40" />' +
        '<input id="rbEkTel" placeholder="Telefon (+90 5xx xxx xx xx)" inputmode="tel" maxlength="22" />' +
        '<div class="rb-tools" style="padding:0">' +
          '<button id="rbEkKaydet">\uD83D\uDCBE Kaydet</button>' +
          '<button id="rbEkIptal">Vazge\u00E7</button>' +
        '</div>' +
        '<div class="rb-durum" id="rbEkDurum"></div>' +
      '</div>' +
      '<div class="rb-durum" id="rbDurum"></div>' +
      '<ul class="rb-list" id="rbList"></ul>';
    document.body.appendChild(ov);

    btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); ac(); }, true);
    Array.prototype.forEach.call(bar.children, function (b) {
      if (b !== btn) b.addEventListener("click", function () { kapat(); }, true);
    });
    $("rbSekRehber").addEventListener("click", function () { sekmeAyarla("rehber"); });
    $("rbSekApp").addEventListener("click", function () { sekmeAyarla("app"); });
    $("rbEkle").addEventListener("click", function () { var b = $("rbEkleBox"); ekleKutu(!(b && b.classList.contains("on"))); });
    $("rbEkIptal").addEventListener("click", function () { ekleKutu(false); });
    $("rbEkKaydet").addEventListener("click", kisiKaydet);
    $("rbAra").addEventListener("input", ciz);
    $("rbList").addEventListener("click", tikla);
    return true;
  }

  function sekmeAyarla(t) {
    sekme = (t === "app") ? "app" : "rehber";
    ekleKutu(false);
    var a = $("rbSekRehber"), b = $("rbSekApp");
    if (a) a.classList.toggle("on", sekme === "rehber");
    if (b) b.classList.toggle("on", sekme === "app");
    ciz();
  }

  function ekleKutu(on) {
    var b = $("rbEkleBox"); if (!b) return;
    b.classList.toggle("on", !!on);
    var e = $("rbEkDurum"); if (e) e.textContent = "";
    if (on) { try { $("rbEkAd").focus(); } catch (x) {} }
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
    if (Date.now() - sonOkuma > 20000) rehberOku(false);
    else ciz();
  }
  function kapat() {
    var ov = $("rbOverlay"); if (ov) ov.classList.remove("on");
    var b = $("rbTabBtn"); if (b) b.classList.remove("active");
    ekleKutu(false);
  }

  function eklenti() {
    var C = window.Capacitor;
    if (!C || !C.Plugins) return null;
    return C.Plugins.Contacts || null;
  }

  async function hamEslestir(tel) {
    if (!(window.P2PCloud && typeof window.P2PCloud.matchContacts === "function")) return [];
    var r = null;
    try { r = await window.P2PCloud.matchContacts(tel); } catch (e) { return []; }
    if (Array.isArray(r)) return r;
    if (r && Array.isArray(r.matches)) return r.matches;
    return [];
  }

  /* Sunucu eşleşen kullanıcıyı döndürdü ama numarayı döndürmediyse:
     numara listesini yarıya bölerek hangi numaranın eşleştiğini bul (numara bazlı, isimden değil). */
  async function numaraCoz(tel) {
    var out = {}, cagri = 0;
    async function dal(liste) {
      if (!liste.length || cagri > 80) return;
      cagri++;
      var arr = await hamEslestir(liste);
      if (!arr.length) return;
      if (liste.length === 1) { out[anahtar(liste[0])] = arr[0] || {}; return; }
      if (arr.length >= liste.length) {
        for (var z = 0; z < liste.length; z++) out[anahtar(liste[z])] = arr[z] || arr[0] || {};
        return;
      }
      var mid = Math.floor(liste.length / 2);
      await dal(liste.slice(0, mid));
      await dal(liste.slice(mid));
    }
    await dal(tel);
    return out;
  }

  async function eslestir(tel) {
    var esles = {}, haritaVar = false, donen = 0;
    try {
      if (tel.length && window.P2PCloud && typeof window.P2PCloud.matchContacts === "function") {
        var boyut = 200;
        for (var i = 0; i < tel.length; i += boyut) {
          var dilim = tel.slice(i, i + boyut);
          var r = null;
          try { r = await window.P2PCloud.matchContacts(dilim); } catch (e1) { console.log("[rehber] eslesme hatasi", e1); continue; }
          var arr = (r && (r.matches || r)) || [];
          donen += arr.length;
          var eksik = 0;
          for (var k = 0; k < arr.length; k++) {
            var m = arr[k] || {};
            var kk = anahtar(m.phone || m.phone_e164 || m.tel || "");
            if (kk) { esles[kk] = m; haritaVar = true; }
            else eksik++;
          }
          /* numarasız gelen eşleşmeler: numarayı yarıya bölerek bul */
          if (eksik) {
            try {
              var coz = await numaraCoz(dilim);
              for (var q in coz) { if (coz[q]) { esles[q] = coz[q]; haritaVar = true; } }
            } catch (e2) { console.log("[rehber] numara cozum hatasi", e2); }
          }
        }
      }
    } catch (e) { console.log("[rehber] eslesme hatasi", e); }
    return { esles: esles, haritaVar: haritaVar, donen: donen };
  }

  function uygulaEslesme(esles) {
    for (var z = 0; z < kayit.length; z++) {
      var e2 = esles[anahtar(kayit[z].tel)];
      if (e2) {
        kayit[z].uid = e2.uid || e2.user_id || e2.id || null;
        kayit[z].kullanici = e2.username || e2.nickname || e2.nick || "";
        if (e2.avatar_url || e2.avatar) kayit[z].avatar = e2.avatar_url || e2.avatar;
      }
    }
  }

  function yerelBirlestir() {
    var yerelL = yerelOku(), gorulen = {}, eklenen = 0, i, y;
    for (i = 0; i < kayit.length; i++) { if (kayit[i] && kayit[i].tel) gorulen[anahtar(kayit[i].tel)] = true; }
    for (y = 0; y < yerelL.length; y++) {
      var yt = yerelL[y] && yerelL[y].tel; if (!yt) continue;
      var yk = anahtar(yt);
      if (gorulen[yk]) continue;
      gorulen[yk] = true;
      kayit.push({ ad: yerelL[y].ad || yt, tel: yt, uid: null });
      eklenen++;
    }
    if (eklenen) kayit.sort(listeSirala);
    return eklenen;
  }

  async function rehberOku(zorla) {
    if (yukleniyor) return;
    yerelBirlestir();
    var P = eklenti();
    if (!P) { durum("Rehber yaln\u0131zca uygulamada okunur. Taray\u0131c\u0131da \u201C\u2795 Ki\u015Fi Ekle\u201D ile numara ekleyin."); ciz(); return; }
    yukleniyor = true;
    if (zorla) izinSoruldu = false;
    durum("\u0130zin isteniyor\u2026");

    var izHata = "", izinVar = false;
    try {
      var c0 = (typeof P.checkPermissions === "function") ? await P.checkPermissions() : null;
      var st0 = c0 && c0.contacts;
      izinVar = (st0 === "granted" || st0 === "limited");
      if (!izinVar && (zorla || !izinSoruldu)) {
        izinSoruldu = true;
        var iz = await P.requestPermissions();
        var st = iz && iz.contacts;
        izinVar = (st === "granted" || st === "limited");
      }
    } catch (e) { izHata = (e && e.message ? e.message : String(e)); }
    if (izinVar) { try { localStorage.removeItem("metodis_izin_red_v1"); } catch (e) {} }
    else if (izinSoruldu && !zorla) { try { localStorage.setItem("metodis_izin_red_v1", "1"); } catch (e) {} }
    if (!izinVar && !zorla) { yukleniyor = false; ciz(); return; }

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
      yukleniyor = false; ciz(); return;
    }

    var gor = [], tel = [], gorulen = {};
    for (var i = 0; i < ham.length; i++) {
      var c = ham[i]; if (!c) continue;
      var ph = c.phones || [];
      var adC = (c.name && (c.name.display || c.name.given)) || "";
      for (var j = 0; j < ph.length; j++) {
        var num = ph[j] && (ph[j].number || ph[j]);
        var n = norm(num); if (!n || n.replace(/[^0-9]/g, "").length < 8) continue;
        var ky = anahtar(n);
        if (gorulen[ky]) continue;
        gorulen[ky] = true;
        gor.push({ ad: adC || n, tel: n, uid: null });
        tel.push(n);
      }
    }
    /* Kişi Ekle ile eklenen yerel kişileri birleştir (telefon rehberine yazılamamış olsa bile kalır) */
    var yerelL = yerelOku();
    for (var y = 0; y < yerelL.length; y++) {
      var yt = yerelL[y] && yerelL[y].tel; if (!yt) continue;
      var yk = anahtar(yt);
      if (gorulen[yk]) continue;
      gorulen[yk] = true;
      gor.push({ ad: yerelL[y].ad || yt, tel: yt, uid: null });
      tel.push(yt);
    }
    kayit = gor;
    sonOkuma = Date.now();
    durum(tel.length ? ("E\u015Fle\u015Ftiriliyor\u2026 " + tel.length + " numara") : "Rehberde numara bulunamad\u0131.");

    var E = { esles: {}, haritaVar: false, donen: 0 };
    try { E = await eslestir(tel); } catch (e) {}
    uygulaEslesme(E.esles);
    kayit.sort(listeSirala);
    var say = kayit.filter(function (x) { return x.uid; }).length;
    if (say) durum(say + " ki\u015Fi uygulamada \u00B7 " + (kayit.length - say) + " ki\u015Fi rehberde");
    else if (E.donen && !E.haritaVar) durum("E\u015Fle\u015Fme haritas\u0131 gelmedi \u00B7 Supabase\u2019te match_contacts_map SQL\u2019ini \u00E7al\u0131\u015Ft\u0131r\u0131n");
    else durum(kayit.length + " ki\u015Fi listelendi \u00B7 uygulamada e\u015Fle\u015Fme yok");
    yukleniyor = false;
    ciz();
  }

  async function kisiKaydet() {
    function ed(m) { var d = $("rbEkDurum"); if (d) d.textContent = m || ""; }
    var ad = (($("rbEkAd") && $("rbEkAd").value) || "").trim();
    var soyad = (($("rbEkSoyad") && $("rbEkSoyad").value) || "").trim();
    var hamT = (($("rbEkTel") && $("rbEkTel").value) || "").trim();
    var tel = norm(hamT);
    if (!ad) { ed("Ad girin."); return; }
    if (!tel || tel.replace(/[^0-9]/g, "").length < 10) { ed("Ge\u00E7erli telefon numaras\u0131 girin (en az 10 hane)."); return; }
    var tamAd = (ad + " " + soyad).trim();
    var yazHata = "";
    var P = eklenti();
    if (P) {
      try {
        if (typeof P.checkPermissions === "function") {
          var c0 = await P.checkPermissions();
          var st0 = c0 && c0.contacts;
          if (!(st0 === "granted" || st0 === "limited") && typeof P.requestPermissions === "function") await P.requestPermissions();
        }
      } catch (e) {}
      try {
        var govde = { name: { given: ad, family: soyad || "" }, phones: [{ number: tel, type: "mobile" }] };
        if (typeof P.createContact === "function") await P.createContact({ contact: govde });
        else if (typeof P.saveContact === "function") await P.saveContact({ contact: govde });
        else throw new Error("eklenti ki\u015Fi eklemeyi desteklemiyor");
      } catch (e) { yazHata = (e && e.message ? e.message : String(e)); }
    }
    var i, varMi = -1;
    for (i = 0; i < kayit.length; i++) { if (anahtar(kayit[i].tel) === anahtar(tel)) { varMi = i; break; } }
    if (varMi >= 0) { kayit[varMi].ad = tamAd; kayit[varMi].tel = tel; }
    else { kayit.push({ ad: tamAd, tel: tel, uid: null }); }
    /* yerel kalıcı listeye de yaz (createContact başarısız olsa bile kişi kaybolmaz) */
    try {
      var yerel = yerelOku(), yVar = false;
      for (i = 0; i < yerel.length; i++) {
        if (anahtar(yerel[i].tel) === anahtar(tel)) { yerel[i].ad = tamAd; yerel[i].tel = tel; yerel[i].ts = Date.now(); yVar = true; break; }
      }
      if (!yVar) yerel.push({ ad: tamAd, tel: tel, uid: null, ts: Date.now() });
      yerelYaz(yerel);
    } catch (e) {}
    try { var E = await eslestir([tel]); uygulaEslesme(E.esles); } catch (e) {}
    kayit.sort(listeSirala);
    var yeniUid = null;
    for (i = 0; i < kayit.length; i++) { if (anahtar(kayit[i].tel) === anahtar(tel)) yeniUid = kayit[i].uid; }
    if ($("rbEkAd")) $("rbEkAd").value = "";
    if ($("rbEkSoyad")) $("rbEkSoyad").value = "";
    if ($("rbEkTel")) $("rbEkTel").value = "";
    ekleKutu(false);
    ciz();
    if (yazHata) { toast("Telefon rehberine yaz\u0131lamad\u0131: " + yazHata + " \u00B7 uygulamaya eklendi", "warn"); durum("Ki\u015Fi uygulamaya eklendi (telefon rehberine yaz\u0131lamad\u0131: " + yazHata + ")"); }
    else if (yeniUid) { toast("Ki\u015Fi eklendi \u00B7 uygulamay\u0131 kullan\u0131yor \u2192 App Kullananlar", "ok"); durum("Ki\u015Fi eklendi \u00B7 uygulamay\u0131 kullan\u0131yor \u2192 \uD83D\uDCF1 App Kullananlar sekmesinde"); }
    else { toast("Ki\u015Fi eklendi", "ok"); durum("Ki\u015Fi eklendi: " + tamAd); }
  }

  function ciz() {
    var ul = $("rbList"); if (!ul) return;
    var q = ($("rbAra") && $("rbAra").value || "").toLowerCase().trim();
    var list = kayit.filter(function (x) {
      if (sekme === "app" && !x.uid) return false;
      if (!q) return true;
      return (x.ad || "").toLowerCase().indexOf(q) >= 0 || (x.tel || "").indexOf(q) >= 0 || (x.kullanici || "").toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) {
      var bos = sekme === "app"
        ? "Uygulamay\u0131 kullanan ki\u015Fi yok.<br/>Rehberdeki ki\u015Filer e\u015Fle\u015Fince burada g\u00F6r\u00FCn\u00FCr."
        : (kayit.length ? "Sonu\u00E7 yok." : "Rehberde ki\u015Fi yok. Rehber otomatik okunur; \u201C\u2795 Ki\u015Fi Ekle\u201D ile ki\u015Fi ekleyebilirsiniz.");
      ul.innerHTML = '<li class="rb-bos">' + bos + '</li>';
      return;
    }
    var h = "";
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      var av = x.avatar ? '<img src="' + x.avatar + '" alt="" />' : (x.ad || "?").slice(0, 1).toUpperCase();
      var act;
      if (x.uid) {
        act = '<button class="g" data-sohbet="' + x.uid + '" title="Sohbet" style="display:flex;align-items:center;justify-content:center"><img src="icons/chat.png?v=1" alt="" style="width:20px;height:20px;object-fit:contain;display:block"/></button>' +
              '<button class="g" data-ses="' + x.uid + '" title="Sesli ara">\uD83D\uDCDE</button>' +
              '<button class="v" data-video="' + x.uid + '" title="G\u00F6r\u00FCnt\u00FCl\u00FC ara">\uD83D\uDCF9</button>';
      } else {
        act = '<button class="g" data-sms="' + x.tel + '" title="SMS davet" style="display:flex;align-items:center;justify-content:center"><img src="icons/chat.png?v=1" alt="" style="width:20px;height:20px;object-fit:contain;display:block"/></button>';
      }
      h += '<li class="rb-item"><div class="rb-av">' + av + '</div><div class="rb-tx">' +
           '<div class="rb-ad">' + (x.ad || x.tel) + '</div>' +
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
    if (cid) {
      var ad = "";
      try { var ct = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {}; ad = (ct[cid] && ct[cid].nick) || ""; } catch (e) {}
      try {
        if (window.P2PCallV2 && typeof window.P2PCallV2.ara === "function") {
          window.P2PCallV2.ara(kind === "video" ? "video" : "audio", cid, ad);
          return;
        }
      } catch (e) {}
      if (typeof window.P2PCallBack === "function") {
        try { window.P2PCallBack(cid, kind); return; } catch (e) {}
      }
    }
    var fn = (window.P2PContacts && window.P2PContacts.requestById) || (window.P2PInvite && window.P2PInvite.requestById);
    if (typeof fn === "function") {
      try { fn(uid); toast("Ba\u011Flant\u0131 iste\u011Fi g\u00F6nderildi \u00B7 kabul edilince arayabilirsiniz", "ok"); return; } catch (x) {}
    }
    toast("\u00D6nce sohbet ikonuyla ba\u011Flant\u0131 kurun", "warn");
  }

  function sohbet(uid) {
    var cid = kisiCid(uid);
    if (cid) {
      try { if (window.P2PFeat && typeof window.P2PFeat.showTab === "function") window.P2PFeat.showTab("chats"); } catch (e) {}
      try { if (typeof window.P2PRefresh === "function") window.P2PRefresh(); } catch (e) {}
      try { if (typeof window.__p2pOpenChat === "function") { if (window.__p2pOpenChat(cid)) { kapat(); return; } } } catch (e) {}
      var li = null;
      try { li = document.querySelector('#chatList li[data-cid="' + cid + '"]'); } catch (e) {}
      if (li) { try { li.click(); } catch (e) {} kapat(); return; }
      toast("Sohbet Sohbetler sekmesinde", "ok");
      kapat();
      return;
    }
    var fn = (window.P2PContacts && window.P2PContacts.requestById) || (window.P2PInvite && window.P2PInvite.requestById);
    if (typeof fn === "function") {
      try { fn(uid); toast("Ba\u011Flant\u0131 iste\u011Fi g\u00F6nderildi \u00B7 kabul edilince sohbet a\u00E7\u0131l\u0131r", "ok"); return; } catch (x) {}
    }
    toast("\u00D6nce sohbet ikonuyla ba\u011Flant\u0131 kurun", "warn");
  }

  function tikla(e) {
    var sv = e.target.closest("[data-video]");
    if (sv) { ara("video", sv.getAttribute("data-video")); return; }
    var sa = e.target.closest("[data-ses]");
    if (sa) { ara("audio", sa.getAttribute("data-ses")); return; }
    var ss = e.target.closest("[data-sohbet]");
    if (ss) { sohbet(ss.getAttribute("data-sohbet")); return; }
    var s = e.target.closest("[data-sms]");
    if (s) {
      e.preventDefault(); e.stopPropagation();
      var tel = s.getAttribute("data-sms") || "";
      if (!tel) return;
      var metin = "Metodis Smart Chat uygulamas\u0131na kat\u0131l.";
      try { if (window.P2PInvite && window.P2PInvite.inviteText) metin = window.P2PInvite.inviteText() || metin; } catch (x) {}
      var smsNo = String(tel).replace(/[^0-9+]/g, "");
      var rakam = String(tel).replace(/\D/g, "");
      if (rakam.length === 10 && rakam[0] === "5") rakam = "90" + rakam;
      if (rakam.length === 11 && rakam[0] === "0") rakam = "90" + rakam.slice(1);

      function acWhatsApp() {
        var url = "https://wa.me/" + rakam + "?text=" + encodeURIComponent(metin);
        try {
          if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
            window.Capacitor.Plugins.Browser.open({ url: url });
            return;
          }
        } catch (x) {}
        window.open(url, "_blank");
      }
      function acSms() {
        var href = "smsto:" + smsNo + "?body=" + encodeURIComponent(metin);
        try { window.location.href = href; } catch (x) { try { window.open(href, "_system"); } catch (y) {} }
      }
      function acDiger() {
        if (navigator.share) {
          navigator.share({ title: "Metodis Chat Davet", text: metin, url: "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/app-release.apk" }).catch(function () {});
        } else {
          try {
            navigator.clipboard.writeText(metin);
            toast("Davet metni kopyaland\u0131", "ok");
          } catch (x) { try { prompt("Davet metnini kopyala:", metin); } catch (y) {} }
        }
      }

      var eski = document.getElementById("p2p-davet-menu");
      if (eski) eski.remove();
      var menu = document.createElement("div");
      menu.id = "p2p-davet-menu";
      menu.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#1e1e1e;color:#fff;padding:16px;border-radius:12px;min-width:240px;box-shadow:0 8px 32px rgba(0,0,0,.5);font-family:sans-serif;";
      menu.innerHTML =
        "<div style='font-weight:600;margin-bottom:12px'>Davet g\u00f6nder</div>" +
        "<button data-a='wa' style='display:block;width:100%;margin:6px 0;padding:10px;border:0;border-radius:8px;background:#25D366;color:#000;font-weight:600'>WhatsApp</button>" +
        "<button data-a='sms' style='display:block;width:100%;margin:6px 0;padding:10px;border:0;border-radius:8px;background:#3b82f6;color:#fff;font-weight:600'>SMS</button>" +
        "<button data-a='diger' style='display:block;width:100%;margin:6px 0;padding:10px;border:0;border-radius:8px;background:#374151;color:#fff'>Di\u011fer uygulamalar</button>" +
        "<button data-a='kapat' style='display:block;width:100%;margin:10px 0 0;padding:8px;border:0;border-radius:8px;background:transparent;color:#aaa'>\u0130ptal</button>";
      document.body.appendChild(menu);
      menu.addEventListener("click", function (ev) {
        var b = ev.target.closest ? ev.target.closest("button") : null;
        if (!b) return;
        var a = b.getAttribute("data-a");
        menu.remove();
        if (a === "wa") acWhatsApp();
        else if (a === "sms") acSms();
        else if (a === "diger") acDiger();
      });
      return;
    }
  }

  /* otomatik rehber okuma: izin verilmişse düğmeye basmadan arka planda tazeler */
  function otoOku() {
    try {
      var P = eklenti(); if (!P || typeof P.checkPermissions !== "function") return;
      Promise.resolve(P.checkPermissions()).then(function (c) {
        var st = c && c.contacts;
        if (st === "granted" || st === "limited") {
          if (!yukleniyor && (Date.now() - sonOkuma > 20000)) rehberOku(false);
        } else if (!izinSoruldu) {
          var red = false;
          try { red = localStorage.getItem("metodis_izin_red_v1") === "1"; } catch (e) {}
          if (!red && !yukleniyor && (Date.now() - sonOkuma > 20000)) rehberOku(false);
        }
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(otoOku, 800); });
  try {
    var Ap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (Ap && typeof Ap.addListener === "function") Ap.addListener("appStateChange", function (s) { if (s && s.isActive) setTimeout(otoOku, 800); });
  } catch (e) {}

  function baslat() {
    stilEkle();
    if (kur()) { setTimeout(otoOku, 1500); setInterval(otoOku, 60000); return; }
    var n = 0, t = setInterval(function () {
      if (kur()) { clearInterval(t); setTimeout(otoOku, 1500); setInterval(otoOku, 60000); }
      else if (++n > 40) clearInterval(t);
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", baslat);
  else setTimeout(baslat, 600);

  window.P2PRehber = {
    yenile: function () { return rehberOku(true); },
    liste: function () { return kayit; },
    sekme: sekmeAyarla,
    kisiEkle: function () { ekleKutu(true); },
    ac: ac, kapat: kapat, surum: SURUM
  };
})();
