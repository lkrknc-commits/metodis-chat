/* ==========================================================
   Canli altyazi + ceviri (native SpeechRecognizer)
   - Opak, kaydirilabilir panel; 500 segment bellek; TXT kaydi
   - Ceviri: canli altyazi alicinin profil diline cevrilir
   - Paket: { type:"CC", id, seq, from, lang, original, translated, toLang, final }
   ========================================================== */
(function () {
  "use strict";
  if (window.__P2PCaptionsLoaded) return;
  window.__P2PCaptionsLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var NAME = { tr: "Turkce", en: "English", ru: "Russian", de: "Deutsch", zh: "中文" };
  var LOC = { tr: "tr-TR", en: "en-US", ru: "ru-RU", de: "de-DE", zh: "zh-CN" };
  var MAXSEG = 500, MAXINTERIM_SEND_MS = 250;

  var CAPDEL_KEY = "p2p_cap_del_v1";
  function capH32(x){ var h=5381; x=String(x||""); for(var i=0;i<x.length;i++) h=((h<<5)+h+x.charCodeAt(i))|0; return (h>>>0).toString(36); }
  function capDKey(x){ return capH32(String((x&&x.who)||"")+"\u0001"+String((x&&x.original)||"")); }
  function capDelLoad(){ try{ var a=JSON.parse(localStorage.getItem(CAPDEL_KEY)||"{}"); if(a&&typeof a==="object") return a; }catch(e){} return {}; }
  function capDelSave(){ try{ var ks=Object.keys(S.del); if(ks.length>600){ ks.sort(function(a,b){ return S.del[a]-S.del[b]; }); for(var i=0;i<ks.length-400;i++) delete S.del[ks[i]]; } localStorage.setItem(CAPDEL_KEY, JSON.stringify(S.del)); }catch(e){} }
  function capIsDel(x){ try{ return !!(S.del[x.id] || S.del[capDKey(x)]); }catch(e){ return false; } }
  var S = { on: false, overlay: null, segs: [], seq: 0, interim: {}, autoScroll: true, unread: 0, del: capDelLoad(),
            lastInterimSent: {}, seen: {}, nativeStarted: false, note: "", peerLang: "", sessionActive: false, userClosed: false,
            buf: "", bufLang: "", flushTm: null, lastEmit: "", lastEmitAt: 0 };

  function profile() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function myId() { var p = profile(); return p.id || p.profileId || ""; }
  function myName() { var p = profile(); return p.nick || p.fullName || p.full_name || "Katilimci"; }
  function myLang() {
    try { var s = String(localStorage.getItem("p2p_lang") || "").slice(0, 2).toLowerCase(); if (NAME[s]) return s; } catch (e) {}
    try { if (window.I18N && typeof window.I18N.getLang === "function") { var l = String(window.I18N.getLang() || "").slice(0, 2).toLowerCase(); if (NAME[l]) return l; } } catch (e) {}
    try { var p = profile(); var pl = String(p.lang || p.profLang || p.language || p.dil || "").slice(0, 2).toLowerCase(); if (NAME[pl]) return pl; } catch (e) {}
    var n = String(navigator.language || "tr").slice(0, 2).toLowerCase();
    return NAME[n] ? n : "tr";
  }
  // Dil seçimi bu görüşmeye özeldir; eski cihaz ayarı sonraki profili geçersiz kılmaz.
  var callSpeechLang = "";
  function speechChoice() { return callSpeechLang; }
  function loc(l) { l = l || myLang(); return LOC[l] || (l + "-" + l.toUpperCase()); }
  function peerLang() { return langCode(S.peerLang || window.__p2pCapPeerLang); }
  function langCode(v) { return String(v || "").trim().slice(0, 2).toLowerCase(); }
  function serviceLang(v) { return v === "zh" ? "zh-CN" : v; }
  function autoAllowed() { try { return localStorage.getItem("p2p_cap_auto") !== "0"; } catch (e) { return true; } }
  function updateAutoBtn() { var b = $("p2pCapAuto"); if (b) { var on = autoAllowed(); b.textContent = "Oto ceviri: " + (on ? "Acik" : "Kapali"); b.title = b.textContent; b.setAttribute("aria-pressed", String(on)); } }
  function idbOpen(cb) {
    try {
      if (!window.indexedDB) { cb(null); return; }
      var rq = indexedDB.open("p2p_settings", 1);
      rq.onupgradeneeded = function () { try { if (!rq.result.objectStoreNames.contains("kv")) rq.result.createObjectStore("kv"); } catch (e) {} };
      rq.onsuccess = function () { cb(rq.result); };
      rq.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function autoLoadIdb() {
    idbOpen(function (db) {
      if (!db) return;
      try {
        var g = db.transaction("kv", "readonly").objectStore("kv").get("cap_auto");
        g.onsuccess = function () { try { if (g.result === "0" || g.result === "1") localStorage.setItem("p2p_cap_auto", g.result); } catch (e) {} updateAutoBtn(); try { db.close(); } catch (e) {} };
        g.onerror = function () { try { db.close(); } catch (e) {} };
      } catch (e) { try { db.close(); } catch (x) {} }
    });
  }
  function setAuto(v) {
    var val = v ? "1" : "0";
    try { localStorage.setItem("p2p_cap_auto", val); } catch (e) {}
    idbOpen(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(val, "cap_auto");
        tx.oncomplete = function () { try { db.close(); } catch (e) {} };
        tx.onerror = function () { try { db.close(); } catch (e) {} };
      } catch (e) { try { db.close(); } catch (x) {} }
    });
    updateAutoBtn();
  }
  function safeName(s) { return String(s || "kisi").replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_").slice(0, 40) || "kisi"; }
  function ts(d) {
    d = d || new Date(); function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  function fname(d) {
    d = d || new Date(); function p(n) { return (n < 10 ? "0" : "") + n; }
    var peer = "";
    try { peer = (window.__p2pCapPeerName || ""); } catch (e) {}
    if (!peer) { try { var cid = window.__p2pActiveChat; if (typeof cid === "string" && cid.indexOf("g:") !== 0) peer = cid.slice(0, 12); } catch (e) {} }
    return "p2p-altyazi-" + safeName(peer) + "-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + ".txt";
  }

  /* ---- eski web tabanli canli ceviri modulunu sustur (cekirdek ceviri fonksiyonuna dokunmadan) ---- */
  try { localStorage.setItem("p2p_call_tr_on", "0"); } catch (e) {}
  try { if (window.P2PTranslate && window.P2PTranslate.state) window.P2PTranslate.state.on = false; } catch (e) {}
  try { if (window.P2PTranslate && typeof window.P2PTranslate.stopListening === "function") window.P2PTranslate.stopListening(); } catch (e) {}
  function hideOld() {
    try {
      var b = $("trToggle"); if (b) b.style.display = "none";
      var f = $("trFlowCall"); if (f) f.style.display = "none";
    } catch (e) {}
  }

  /* ---- CSS ---- */
  function css() {
    if ($("p2pCapCss")) return;
    var st = document.createElement("style"); st.id = "p2pCapCss";
    st.textContent =
      "#capToggle{position:fixed;right:12px;bottom:88px;z-index:100001;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(15,23,42,.92);color:#e6edf7;font-size:19px;cursor:pointer;display:none}" +
      "#capToggle.on{background:#15803d;border-color:#22c55e;color:#fff}" +
      "#p2pCapPanel{position:fixed;left:8px;bottom:96px;top:auto;right:auto;width:40vw;height:20vh;min-width:170px;min-height:96px;max-width:none;max-height:none;z-index:100000;display:none;flex-direction:column;border-radius:12px;border:1px solid rgba(34,197,94,.32);background:rgba(11,18,32,.97);-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:0 14px 40px rgba(0,0,0,.55);color:#fff;overflow:hidden;isolation:isolate;-webkit-text-size-adjust:100%;text-size-adjust:100%}" +
      "#p2pCapPanel.on{display:flex}" +
      "#p2pCapHead{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.12);background:rgba(12,12,16,.98);flex:none}" +
      "#p2pCapTitle{flex:1;font-size:12px;letter-spacing:.04em;color:#4ade80;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "#p2pCapPanel button.capbtn{font-size:11px;padding:5px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;cursor:pointer;flex:none}" +
      "#p2pCapList{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:8px 10px 10px;display:flex;flex-direction:column;gap:8px;-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;background:rgba(12,12,16,.96);scrollbar-width:thin;scrollbar-color:#2f8f5b rgba(255,255,255,.06)}" +
      "#p2pCapList::-webkit-scrollbar{width:7px}" +
      "#p2pCapList::-webkit-scrollbar-thumb{background:#2f8f5b;border-radius:6px}" +
      "#p2pCapList::-webkit-scrollbar-track{background:rgba(255,255,255,.06)}" +
      "#p2pCapType{display:none;align-items:center;gap:6px;padding:6px 8px;border-top:1px solid rgba(255,255,255,.12);background:rgba(12,12,16,.98);flex:none}" +
      "#p2pCapType.on{display:flex}" +
      "#p2pCapTypeIn{flex:1;min-width:0;font-size:13px;padding:6px 8px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#e6edf7}" +
      "#p2pCapTypeSend{font-size:13px;padding:6px 10px;border-radius:8px;border:0;background:#2563eb;color:#fff;cursor:pointer;flex:none}" +
      ".cap-liked{border-left-color:#fbbf24}" +
      ".cap-liked .cap-dst{color:#fde68a}" +
      ".cap-line-menu{position:fixed;z-index:100003;display:flex;flex-direction:column;min-width:170px;background:#101a2a;border:1px solid #2b3b57;border-radius:10px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,.55)}" +
      ".cap-line-menu button{background:transparent;border:0;color:#e6edf7;text-align:left;padding:9px 12px;font-size:13px;border-radius:8px;cursor:pointer;white-space:nowrap}" +
      ".cap-seg{border-left:2px solid #22c55e;padding:2px 0 2px 8px;flex:none}" +
      ".cap-who{font-size:11px;color:#4ade80;margin-bottom:1px}" +
      ".cap-src{font-size:14px;line-height:1.4;color:#c7d2e0}" +
      ".cap-dst{font-size:15px;line-height:1.4;color:#ffffff;font-weight:600;margin-top:2px}" +
      ".cap-interim{font-size:14px;color:#9fb6d6;font-style:italic;border-left:2px dashed rgba(160,180,210,.5);padding-left:8px;flex:none}" +
      ".cap-note{font-size:12px;color:#fbbf24;padding:4px 2px}" +
      "#p2pCapJump{position:absolute;right:10px;bottom:10px;z-index:2;display:none;font-size:12px;padding:6px 10px;border-radius:20px;border:0;background:#2563eb;color:#fff;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.5)}" +
      "#p2pCapJump.on{display:block}" +
      "#p2pCapMenu{position:absolute;top:40px;right:10px;z-index:5;display:none;flex-direction:column;min-width:190px;padding:4px;border-radius:10px;border:1px solid #2b3b57;background:#101a2a;box-shadow:0 8px 24px rgba(0,0,0,.55)}" +
      "#p2pCapMenu.on{display:flex}" +
      "#p2pCapMenu button{background:transparent;border:0;color:#e6edf7;text-align:left;padding:9px 12px;font-size:13px;border-radius:8px;cursor:pointer;white-space:nowrap}" +
      "#p2pCapMenu button:hover{background:rgba(255,255,255,.08)}" +
      "@media(max-width:720px){#p2pCapPanel{left:8px;right:auto;width:40vw;top:auto;bottom:120px;height:20vh}}" +
      "@media(max-height:480px){#p2pCapPanel{top:auto;bottom:96px;height:20vh}}" +
      "#p2pCapPanel.cap-group{box-sizing:border-box;left:0;bottom:0;width:30vw;height:20vh;min-width:0;min-height:0}" +
      "#p2pCapLangLabel,#p2pCapSttLabel{display:flex;flex-direction:column;gap:4px;padding:5px;font-size:12px;color:#e6edf7}" +
      "#p2pCapLang,#p2pCapStt{box-sizing:border-box;width:100%;min-width:0;color:#fff;background:#17243a;border:1px solid #50617c;border-radius:4px;font:inherit;padding:3px}" +
      "#p2pCapPanel.cap-group #p2pCapHead{gap:3px;padding:2px 4px}" +
      "#p2pCapPanel.cap-group #p2pCapTitle{min-width:0}" +
      "#p2pCapPanel.cap-group button.capbtn{padding:3px 4px}" +
      "#p2pCapPanel.cap-group #p2pCapAuto,#p2pCapPanel.cap-group #p2pCapPause{font-size:0}" +
      "#p2pCapPanel.cap-group #p2pCapAuto::after{content:'CC';font-size:11px}" +
      "#p2pCapPanel.cap-group #p2pCapAuto[aria-pressed=true]{color:#86efac}" +
      "#p2pCapPanel.cap-group #p2pCapPause::after{content:'↻';font-size:11px}" +
      "#p2pCapPanel.cap-group #p2pCapList{padding:4px 5px;gap:4px;overflow-wrap:anywhere}" +
      "#p2pCapPanel.cap-group #p2pCapMenu{inset:0;min-width:0;overflow-y:auto}" +
      "#p2pCapPanel.cap-group #p2pCapMenu button{white-space:normal;padding:4px}" +
      "#p2pCapPanel.cap-group #p2pCapType{gap:3px;padding:2px 3px}" +
      "#p2pCapPanel.cap-group #p2pCapTypeIn,#p2pCapPanel.cap-group #p2pCapTypeSend{padding:2px 4px}" +
      // Telefonda altyazi kutusu, masaustu yuzdelerinden bagimsiz boyutlanir.
      "@media (max-width:720px), (pointer:coarse) and (max-height:600px){" +
        "#p2pCapPanel,#p2pCapPanel.cap-group{box-sizing:border-box;left:max(8px,env(safe-area-inset-left));right:auto;width:min(92vw,calc(100vw - max(8px,env(safe-area-inset-left)) - max(8px,env(safe-area-inset-right))));min-width:0;height:clamp(min(160px,42vh),32vh,300px);height:clamp(min(160px,42dvh),32dvh,300px);min-height:0}" +
        "#p2pCapPanel.cap-group{bottom:max(8px,env(safe-area-inset-bottom))}" +
        "#p2pCapPanel #p2pCapTitle{min-width:0}#p2pCapPanel #p2pCapList{padding:6px 8px;gap:6px}" +
      "}" +
      "@media (orientation:landscape) and (max-width:720px) and (max-height:600px), (orientation:landscape) and (pointer:coarse) and (max-height:600px){" +
        "#p2pCapPanel,#p2pCapPanel.cap-group{width:min(max(260px,62vw),calc(100vw - max(8px,env(safe-area-inset-left)) - max(8px,env(safe-area-inset-right))));height:clamp(min(138px,45vh),38vh,230px);height:clamp(min(138px,45dvh),38dvh,230px)}" +
      "}" +
      "@media (max-width:720px), (pointer:coarse) and (max-height:600px){#p2pCapList .cap-src,#p2pCapList .cap-interim{font-size:14px;line-height:1.4}#p2pCapList .cap-dst{font-size:15px;line-height:1.4}#p2pCapList .cap-who,#p2pCapList .cap-note{font-size:12px}#p2pCapList .cap-seg{padding-left:4px}#p2pCapList{overflow-wrap:anywhere;-webkit-text-size-adjust:100%;text-size-adjust:100%}}";
    document.head.appendChild(st);
  }

  /* ---- overlay ---- */
  function visibleOverlay() {
    var a = $("callOverlay");
    if (a && !a.classList.contains("hidden")) { try { if (a.getClientRects().length) return a; } catch (e) { return a; } }
    var b = $("cv2Wrap"); if (b) return b;
    return null;
  }
  function isGroupCall(ov) {
    if (ov && ov.id === "callOverlay" && ov.classList.contains("grp-on")) return true;
    try {
      var g = window.P2PCallGrp && window.P2PCallGrp.durum();
      return !!(g && g.room && (g.state === "out" || g.state === "live"));
    } catch (e) { return false; }
  }
  function ensureUi() {
    css(); hideOld();
    if (!navigator.userAgent) return;
    var ov = visibleOverlay();
    if (!ov) {
      var t0 = $("capToggle"); if (t0) t0.style.display = "none";
      var p0 = $("p2pCapPanel"); if (p0) p0.classList.remove("on");
      return;
    }
    if (!S.overlay) S.overlay = ov;
    if (!$("capToggle")) {
      var b = document.createElement("button");
      b.id = "capToggle"; b.type = "button"; b.title = "Canli altyazi"; b.textContent = "CC";
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); toggle(); };
      document.body.appendChild(b);
    }
    if (!$("p2pCapPanel")) {
      var p = document.createElement("div"); p.id = "p2pCapPanel";
      p.innerHTML =
        '<div id="p2pCapHead"><span id="p2pCapTitle">Canli altyazi</span>' +
          '<button class="capbtn" id="p2pCapAuto" type="button">Oto ceviri: Acik</button>' +
          '<button class="capbtn" id="p2pCapPause" type="button" title="Tekrar Başlat" style="display:none">Tekrar Baslat</button>' +
          '<button class="capbtn" id="p2pCapMenuBtn" type="button" title="Secenekler" aria-label="Secenekler">⋮</button>' +
        '</div>' +
        '<div id="p2pCapMenu">' +
          '<label id="p2pCapLangLabel">Konuşma dilim<select id="p2pCapLang"><option value="">Profil dilim</option>' +
          Object.keys(LOC).map(function (l) { return '<option value="' + l + '">' + NAME[l] + '</option>'; }).join("") +
          '</select></label>' +
          '<label id="p2pCapSttLabel">Tanıma motoru<select id="p2pCapStt"><option value="whisper">Whisper (bulut · yüksek doğruluk)</option><option value="device">Cihaz tanıması</option></select></label>' +
          '<button type="button" data-capm="bottom">⬇ En sona git</button>' +
          '<button type="button" data-capm="save">💾 TXT olarak kaydet</button>' +
          '<button type="button" data-capm="clear">🗑 Geçmişi temizle</button>' +
        '</div>' +
        '<div id="p2pCapList"></div>' +
        '<div id="p2pCapType"><input id="p2pCapTypeIn" type="text" placeholder="Yazarak ekle..." /><button id="p2pCapTypeSend" type="button">➤</button></div>' +
        '<button id="p2pCapJump" type="button">Yeni altyazilar ↓</button>';
      document.body.appendChild(p);
      var speechSelect = $("p2pCapLang"); speechSelect.value = speechChoice();
      speechSelect.onchange = function () {
        callSpeechLang = speechSelect.value;
        $("p2pCapMenu").classList.remove("on");
        if (S.on) startNative(speechSelect.value || myLang(), true);
      };
      var sttSel = $("p2pCapStt");
      if (sttSel) {
        try { sttSel.value = localStorage.getItem("p2p_cap_stt") || "whisper"; } catch (e) {}
        sttSel.onchange = function () {
          try { localStorage.setItem("p2p_cap_stt", sttSel.value); } catch (e) {}
          $("p2pCapMenu").classList.remove("on");
          if (S.on) startNative(speechChoice() || myLang(), true);
        };
      }
      $("p2pCapMenuBtn").onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); $("p2pCapMenu").classList.toggle("on"); };
      $("p2pCapMenu").onclick = function (ev) {
        var bt = ev.target.closest ? ev.target.closest("button[data-capm]") : null; if (!bt) return;
        ev.preventDefault(); ev.stopPropagation(); var a = bt.getAttribute("data-capm"); $("p2pCapMenu").classList.remove("on");
        if (a === "bottom") { var ls = $("p2pCapList"); if (ls) { S.autoScroll = true; ls.scrollTop = ls.scrollHeight; } }
        else if (a === "save") saveTxt();
        else if (a === "clear") { for (var di = 0; di < S.segs.length; di++) { S.del[S.segs[di].id] = 1; S.del[capDKey(S.segs[di])] = Date.now(); } capDelSave(); S.segs = []; S.interim = {}; S.note = ""; S.unread = 0; render(); }
      };
      if (!window.__p2pCapDocClose) { window.__p2pCapDocClose = true; document.addEventListener("click", function (ev) { try { var m = $("p2pCapMenu"); if (!m || !m.classList.contains("on")) return; if (ev.target.closest && (ev.target.closest("#p2pCapMenu") || ev.target.closest("#p2pCapMenuBtn"))) return; m.classList.remove("on"); } catch (e) {} }, true); }
      $("p2pCapAuto").onclick = function () { setAuto(!autoAllowed()); };
      updateAutoBtn();
      $("p2pCapPause").onclick = function () { if (!S.on) return; startNative(null, true); };
      var list = $("p2pCapList");
      list.addEventListener("scroll", function () {
        var near = (list.scrollHeight - list.scrollTop - list.clientHeight) < 28;
        S.autoScroll = near;
        if (near) { S.unread = 0; $("p2pCapJump").classList.remove("on"); }
      });
      $("p2pCapJump").onclick = function () { S.autoScroll = true; S.unread = 0; $("p2pCapJump").classList.remove("on"); list.scrollTop = list.scrollHeight; };
      (function () {
        if (list.__lpBound) return; list.__lpBound = true;
        var lp = null, sx = 0, sy = 0;
        list.addEventListener("pointerdown", function (ev) {
          var seg = ev.target.closest ? ev.target.closest(".cap-seg") : null; if (!seg) return;
          if (ev.pointerType === "mouse" && ev.button !== 0) return;
          sx = ev.clientX; sy = ev.clientY; var idx = parseInt(seg.getAttribute("data-i"), 10);
          if (lp) clearTimeout(lp);
          lp = setTimeout(function () { lp = null; try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {} capLineMenu(idx, sx - 30, sy - 70); }, 520);
        });
        list.addEventListener("pointermove", function (ev) { if (lp && (Math.abs(ev.clientX - sx) > 12 || Math.abs(ev.clientY - sy) > 12)) { clearTimeout(lp); lp = null; } });
        list.addEventListener("pointerup", function () { if (lp) { clearTimeout(lp); lp = null; } });
        list.addEventListener("pointercancel", function () { if (lp) { clearTimeout(lp); lp = null; } });
        list.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
        var ti = $("p2pCapTypeIn"), tsb = $("p2pCapTypeSend");
        if (tsb) tsb.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); var v = ti ? String(ti.value || "").trim() : ""; if (!v) return; if (ti) ti.value = ""; handleFinal(v); };
        if (ti) ti.onkeydown = function (ev) { if (ev.key === "Enter") { ev.preventDefault(); if (tsb) tsb.click(); } };
      })();
    }
    var t = $("capToggle"); if (t) t.style.display = "block";
    var pn = $("p2pCapPanel"); if (pn) { pn.classList.toggle("on", !!S.on || !!S.note); pn.classList.toggle("cap-group", isGroupCall(ov)); }
    t.classList.toggle("on", !!S.on);
  }

  /* ---- panel ---- */
  function setTitle() {
    var el = $("p2pCapTitle"); if (!el) return;
    el.textContent = "Canlı altyazı · " + (NAME[myLang()] || myLang());
    var spoken = speechChoice() || myLang();
    el.title = "Altyazı dili: " + (NAME[myLang()] || myLang()) + " · Mikrofon: " + (NAME[spoken] || spoken);
    var label = $("p2pCapLang"); if (label) label.options[0].textContent = "Profil dilim: " + (NAME[myLang()] || myLang());
  }
  function segEl(s) {
    var d = document.createElement("div"); d.className = "cap-seg" + (s.liked ? " cap-liked" : "");
    var w = document.createElement("div"); w.className = "cap-who";
    w.textContent = (s.who || "Katilimci") + " (" + (s.lang || "?") + ") · " + ts(s.at ? new Date(s.at) : new Date());
    var o = document.createElement("div"); o.className = "cap-src"; o.textContent = s.original || "";
    d.appendChild(w); d.appendChild(o);
    if (s.translated) { var t = document.createElement("div"); t.className = "cap-dst"; t.textContent = s.translated; d.appendChild(t); }
    if (s.translationFailed) { var n = document.createElement("div"); n.className = "cap-note"; n.textContent = "Çeviri alınamadı"; d.appendChild(n); }
    return d;
  }
  function render() {
    var list = $("p2pCapList"); if (!list) return;
    setTitle();
    list.innerHTML = "";
    if (S.note) { var n = document.createElement("div"); n.className = "cap-note"; n.textContent = S.note; list.appendChild(n); }
    var from = 0;
    for (var i = from; i < S.segs.length; i++) { if (capIsDel(S.segs[i])) continue; var el = segEl(S.segs[i]); el.setAttribute("data-i", String(i)); list.appendChild(el); }
    Object.keys(S.interim).forEach(function (id) {
      var it = S.interim[id]; if (!it || !it.text) return;
      var d = document.createElement("div"); d.className = "cap-interim";
      d.textContent = (it.who || "Sen") + ": " + it.text + " …";
      if (it.translated || it.translationFailed) {
        var dst = document.createElement("div");
        dst.className = it.translated ? "cap-dst" : "cap-note";
        dst.textContent = it.translated || "Çeviri alınamadı";
        d.appendChild(dst);
      }
      list.appendChild(d);
    });
    if (S.autoScroll) list.scrollTop = list.scrollHeight;
    else if (S.unread > 0) { var j = $("p2pCapJump"); if (j) j.classList.add("on"); }
  }
  function closeCapMenu() { var m = $("capLineMenu"); if (m) try { m.remove(); } catch (e) {} }
  function showType(on) { var t = $("p2pCapType"); if (t) t.classList.toggle("on", !!on); }
  function capLineMenu(idx, x, y) {
    closeCapMenu();
    var s = S.segs[idx]; if (!s) return;
    var m = document.createElement("div"); m.id = "capLineMenu"; m.className = "cap-line-menu";
    m.innerHTML = '<button type="button" data-clm="like">' + (s.liked ? "💔 Beğeniyi kaldır" : "👍 Beğen") + '</button>' +
                  '<button type="button" data-clm="share">📤 Paylaş</button>' +
                  '<button type="button" data-clm="del">🗑 Sil</button>';
    m.style.left = Math.max(8, Math.min((window.innerWidth || 360) - 190, x || 12)) + "px";
    m.style.top = Math.max(8, Math.min((window.innerHeight || 640) - 160, y || 80)) + "px";
    document.body.appendChild(m);
    m.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest("button[data-clm]") : null; if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      var a = b.getAttribute("data-clm"); closeCapMenu();
      if (a === "like") { s.liked = !s.liked; render(); }
      else if (a === "share") {
        var txt = (s.who ? s.who + ": " : "") + (s.original || "") + (s.translated ? "\n→ " + s.translated : "");
        try { if (navigator.share) navigator.share({ text: txt }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) {}
      }
      else if (a === "del") { S.del[s.id] = 1; S.del[capDKey(s)] = Date.now(); capDelSave(); var k = S.segs.indexOf(s); if (k > -1) S.segs.splice(k, 1); render(); }
    });
    if (!window.__capLineDocClose) {
      window.__capLineDocClose = true;
      document.addEventListener("pointerdown", function (ev) {
        try { var mm = $("capLineMenu"); if (!mm) return; if (ev.target.closest && ev.target.closest("#capLineMenu")) return; mm.remove(); } catch (e) {}
      }, true);
    }
  }
  function addSeg(s) {
    if (!s || !s.original) return;
    if (capIsDel(s)) return;
    var ex = null; for (var i = S.segs.length - 1; i >= Math.max(0, S.segs.length - 20); i--) if (S.segs[i].id === s.id) { ex = S.segs[i]; break; }
    if (ex) { Object.assign(ex, s); } else { S.segs.push(s); if (S.segs.length > MAXSEG) S.segs.splice(0, S.segs.length - MAXSEG); }
    delete S.interim[s.id];
    if (!S.autoScroll) S.unread++;
    render();
  }

  /* ---- transport (PeerJS broadcast + Supabase Realtime yedek) ---- */
  var RT = (function () {
    var ch = null, sid = "", tx = {}, seen = {};
    function client() { try { return (window.P2PCloud && window.P2PCloud.client && window.P2PCloud.client()) || null; } catch (e) { return null; } }
    function key(p) { return (p.id || "") + "|" + (p.final ? "F" : "P") + "|" + (p.seq || 0); }
    function mark(p) { var k = key(p); seen[k] = Date.now(); }
    function was(p) { var v = seen[key(p)]; return !!(v && (Date.now() - v) < 120000); }
    function peers() {
      var out = [];
      try { var v = window.__p2pCallPeers; if (typeof v === "function") v = v(); if (Array.isArray(v)) for (var i = 0; i < v.length; i++) { var x = v[i]; var id = typeof x === "string" ? x : (x && (x.id || x.uid || x.peer)) || ""; if (id) out.push(String(id)); } else if (v && typeof v === "object") out = out.concat(Object.keys(v)); } catch (e) {}
      try { var ac = window.__p2pActiveChat; if (typeof ac === "function") ac = ac(); if (typeof ac === "string" && ac && ac.indexOf("g:") !== 0) out.push(ac); } catch (e) {}
      try { if (window.__p2pCapPeerId) out.push(String(window.__p2pCapPeerId)); } catch (e) {}
      var u = []; for (var j = 0; j < out.length; j++) if (out[j] && out[j] !== myId() && u.indexOf(out[j]) < 0) u.push(out[j]);
      return u;
    }
    function ensure() {
      var c = client(), id = myId(); if (!c || !id) return;
      if (ch && sid === id) return;
      try { if (ch) c.removeChannel(ch); } catch (e) {}
      sid = id;
      try {
        ch = c.channel("capcc:" + id, { config: { broadcast: { self: false } } });
        ch.on("broadcast", { event: "cap" }, function (msg) { var p = (msg && msg.payload) || {}; if (!p || p.from === myId()) return; receive(p); });
        ch.subscribe();
      } catch (e) { ch = null; }
    }
    function sendTo(c, pid, pkt) {
      var e = tx[pid]; if (!e) e = tx[pid] = { ch: null, on: false };
      if (e.ch && e.on) { try { e.ch.send({ type: "broadcast", event: "cap", payload: pkt }); } catch (err) {} return; }
      if (!e.ch) { try { e.ch = c.channel("capcc:" + pid, { config: { broadcast: { self: false } } }); } catch (err) { return; } }
      if (e.ch) { try { e.ch.subscribe(function (st) { if (st === "SUBSCRIBED") { e.on = true; try { e.ch.send({ type: "broadcast", event: "cap", payload: pkt }); } catch (err) {} } else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") { e.on = false; } }); } catch (err) {} }
    }
    function publish(pkt) {
      ensure(); var c = client(); if (!c) return;
      var ps = peers(); for (var i = 0; i < ps.length; i++) sendTo(c, ps[i], pkt);
    }
    return { ensure: ensure, publish: publish };
  })();
  function broadcastCC(p) {
    try { if (window.__p2pBroadcast) window.__p2pBroadcast(p); } catch (e) {}
    try { RT.publish(p); } catch (e) {}
  }

  // Canlı altyazı, sohbetin kaynak dilden bağımsız önbelleğini kullanmaz.
  function captionTranslation(text, from, to) {
    var explicit = from && from !== to ? from : "";
    function json(url, opts, ms) {
      return new Promise(function (resolve) {
        var ctl = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () { resolve(null); if (ctl) ctl.abort(); }, ms);
        if (ctl) opts.signal = ctl.signal;
        Promise.resolve().then(function () { return fetch(url, opts); }).then(function (r) {
          return r.ok ? r.json() : null;
        }).then(function (r) { clearTimeout(timer); resolve(r); }, function () { clearTimeout(timer); resolve(null); });
      });
    }
    function result(dst, detected, source) {
      dst = String(dst || "").trim(); detected = langCode(detected);
      if (dst && dst !== text) return { text: dst, detected: source !== "auto" ? source : detected };
      // Açıkça farklı bir kaynak varsa değişmemiş sonuç çeviri değildir.
      if (!explicit && source === "auto" && dst === text && detected === to) return { text: "", detected: detected };
      return null;
    }
    function google(source) {
      var url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + encodeURIComponent(serviceLang(source)) + "&tl=" + encodeURIComponent(serviceLang(to)) + "&dt=t&q=" + encodeURIComponent(text);
      return json(url, { cache: "no-store" }, 2200).then(function (j) {
        var parts = j && j[0];
        var dst = Array.isArray(parts) ? parts.map(function (p) { return p && typeof p[0] === "string" ? p[0] : ""; }).join("") : "";
        return result(dst, j && j[2], source);
      });
    }
    function edge() {
      var c = window.P2P_CONFIG || {};
      if (!c.url || !c.anonKey) return Promise.resolve(null);
      var source = explicit || "auto";
      return json(String(c.url).replace(/\/+$/, "") + "/functions/v1/tr", {
        method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", apikey: c.anonKey, Authorization: "Bearer " + c.anonKey },
        body: JSON.stringify({ q: text, to: to, from: source })
      }, 2600).then(function (j) {
        var r = j && j.ok && j.results && j.results[0];
        return r ? result(r.text, r.src || j.from, source) : null;
      });
    }
    return google(explicit || "auto").then(function (r) {
      if (r) return r;
      return explicit ? google("auto") : null;
    }).then(function (r) { return r || edge(); });
  }

  // Android bazen ara metin veriyor fakat o söz için onFinal gelmiyor.
  // Akış durulursa son ara metni çevir; normal final gelirse işini o devralır.
  function clearPeerInterim(key) {
    var it = S.interim[key];
    if (it && it.timer) clearTimeout(it.timer);
    delete S.interim[key];
  }
  function showPeerInterim(key, text, who, lang) {
    clearPeerInterim(key);
    if (!text) return;
    var it = { text: text, who: who, translated: "" };
    S.interim[key] = it;
    var target = myLang();
    it.timer = setTimeout(function () {
      if (S.interim[key] !== it) return;
      captionTranslation(text, lang, target).then(function (dst) {
        if (S.interim[key] !== it || myLang() !== target) return;
        if (dst) { it.translated = dst.text; }
        else { it.translationFailed = true; }
        render();
      });
    }, 900);
  }

  /* ---- gelen CC paketi ---- */
  var capRecvTextSeen = {};
  function receive(p) {
    if (!p || typeof p !== "object") return;
    if (!p.id) p.id = "r" + Date.now() + "_" + (p.seq || Math.random());
    if (p.from && p.from === myId()) return;
    var who = p.who || p.name || "Katilimci";
    var k = JSON.stringify([p.from || who, p.id, !!p.final, p.original || ""]);
    if (S.seen[k]) return; S.seen[k] = Date.now();
    if (p.final && p.original) {
      var ck = String(p.from || who) + "|" + String(p.original).replace(/\s+/g, " ").trim().toLowerCase();
      var prevTs = capRecvTextSeen[ck];
      if (prevTs && (Date.now() - prevTs) < 6000) return;
      capRecvTextSeen[ck] = Date.now();
      if (Object.keys(capRecvTextSeen).length > 300) capRecvTextSeen = {};
    }
    var lang = String(p.lang || "").trim().slice(0, 2).toLowerCase();
    if (!/^[a-z]{2}$/.test(lang)) lang = "";
    var interimKey = "peer:" + (p.from || p.id);
    if (!p.final) {
      showPeerInterim(interimKey, String(p.original || "").trim(), who, lang);
      render(); return;
    }
    if (!p.original) return;
    clearPeerInterim(interimKey);
    if (!p.from) { /* Eski paketlerde gönderen kimliği olmayabilir. */
      Object.keys(S.interim).forEach(function (id) { if (id.indexOf("peer:") === 0 && S.interim[id].who === who) clearPeerInterim(id); });
    }
    var my = myLang();
    var seg = { id: p.id, seq: p.seq || 0, who: who, lang: lang || "?", original: String(p.original), translated: "", toLang: "", at: Date.now(), final: true };
    if (p.translated) {
      var tl = String(p.toLang || "").slice(0, 2).toLowerCase();
      if (tl === my && String(p.translated).trim() && String(p.translated).trim() !== seg.original.trim()) { seg.translated = String(p.translated); seg.toLang = my; }
    }
    addSeg(seg);
    // Konuşma dili profil dili değildir. Grup üyeleri ortak hedefi değiştiremez.
    if (!isGroupCall(visibleOverlay()) && NAME[langCode(p.profileLang)] && p.from) S.peerLang = langCode(p.profileLang);
    if (!capIsDel(seg) && !seg.translated) {
      var tryTr = function (attempt) {
        captionTranslation(seg.original.trim(), lang, my).then(function (dst) {
          if (S.segs.indexOf(seg) < 0 || capIsDel(seg) || myLang() !== my) return;
          if ((!dst || !dst.text) && attempt < 2) { setTimeout(function () { tryTr(attempt + 1); }, 500); return; }
          if (dst && dst.text) { seg.translated = dst.text; seg.toLang = my; seg.translationFailed = false; }
          if (dst && dst.detected) seg.lang = dst.detected;
          if (!dst || !dst.text) { seg.translationFailed = true; }
          render();
        }, function () { if (attempt < 2) { setTimeout(function () { tryTr(attempt + 1); }, 500); } else { seg.translationFailed = true; render(); } });
      };
      tryTr(0);
    }
  }

  /* ---- native olaylari ---- */
  var recognition = { mode: "", token: 0, lang: "" };
  function stopNativeEngine() {
    try { if (window.P2PSpeechCaptions) return Promise.resolve(window.P2PSpeechCaptions.stop()).catch(function () {}); } catch (e) {}
    return Promise.resolve();
  }
  function nativeStop() {
    recognition.token++; recognition.mode = "";
    try { stopWhisper(); } catch (e) {}
    stopNativeEngine(); stopWeb(); S.nativeStarted = false;
  }
  function fallbackToWeb(token, stopNative) {
    if (!S.on || recognition.mode !== "native" || recognition.token !== token) return;
    recognition.mode = "web"; S.nativeStarted = false;
    delete S.interim.local;
    var stopped = stopNative ? stopNativeEngine() : Promise.resolve();
    stopped.then(function () {
      if (S.on && recognition.mode === "web" && recognition.token === token) startWeb();
    });
  }
  var W = { rec: null, want: false, tok: 0 };
  function stopWeb() { W.tok = (W.tok || 0) + 1; W.want = false; try { if (W.rec) { W.rec.onend = null; W.rec.onerror = null; W.rec.onresult = null; W.rec.stop(); } } catch (e) {} W.rec = null; }
  function startWeb() {
    if (!S.on || recognition.mode !== "web" || W.rec) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { S.note = "Tarayıcı konuşma tanıması bu cihazda yok. Aşağıdaki kutuya yazarak ekleyebilirsiniz (çeviri yine yapılır)."; showType(true); render(); return; }
    S.note = ""; var myTok = (W.tok = (W.tok || 0) + 1); W.want = true;
    var r;
    try { r = new SR(); } catch (e) { webStartFailed(myTok); return; }
    r.lang = loc(recognition.lang); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = function (ev) {
      if (myTok !== W.tok || !S.on) return;
      W.errs = 0;
      var interim = "", fin = "", fconf = 0;
      for (var i = ev.resultIndex; i < ev.results.length; i++) { var res = ev.results[i]; if (res.isFinal) { fin += res[0].transcript; if (typeof res[0].confidence === "number") fconf = res[0].confidence; } else interim += res[0].transcript; }
      if (fin.trim()) { delete S.interim["local"]; pushFinalPart(fin.trim(), recognition.lang, fconf); }
      if (interim.trim()) handlePartial(interim.trim());
    };
    r.onerror = function (e) { if (myTok !== W.tok) return;
      var er = (e && e.error) || "";
      if (er === "not-allowed") { W.want = false; S.note = "Mikrofon izni verilmedi."; showType(true); render(); return; }
      if (er === "network" || er === "service-not-allowed" || er === "language-not-supported" || er === "audio-capture") {
        W.errs = (W.errs || 0) + 1;
        if (W.errs >= 2) { W.want = false; S.note = "Konuşma tanıma bu cihazda çalışmıyor (" + er + "). Aşağıdaki kutuya yazarak ekleyebilirsiniz."; showType(true); render(); }
      }
    };
    r.onend = function () { if (myTok !== W.tok) return; W.rec = null; if (!W.want || !S.on) return; setTimeout(function () { if (myTok === W.tok && W.want && S.on) { try { startWeb(); } catch (e) {} } }, 350); };
    try { W.rec = r; r.start(); } catch (e) {
      r.onend = null; r.onerror = null; r.onresult = null; W.rec = null;
      webStartFailed(myTok);
    }
  }
  function webStartFailed(token) {
    W.errs = (W.errs || 0) + 1;
    if (W.errs >= 2) { W.want = false; S.note = "Konuşma tanıma bu cihazda başlatılamadı. Aşağıdaki kutuya yazarak ekleyebilirsiniz (çeviri yine yapılır)."; showType(true); render(); return; }
    setTimeout(function () { if (token === W.tok && W.want && S.on) startWeb(); }, 350);
  }
  /* ---- cumle birlestirme (tum diller): gecici parcalar tek cumlede toplanir ---- */
  var CAP_TERM_RE = /[.!?\u2026\u3002\uff01\uff1f\u061f\u06d4\u0964\n]\s*$/;
  var CAP_CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/;
  function capDedup(prev, txt) {
    txt = String(txt || "").replace(/\s+/g, " ").trim();
    if (!txt) return "";
    // ardisik kelime tekrari: "bakiyoruz bakiyoruz" -> "bakiyoruz"
    txt = txt.replace(/\b(\S+)(\s+\1\b)+/gi, "$1");
    // bosluksuz dillerde (CJK/Tay) ayni kisa blok tekrari
    txt = txt.replace(/^(.{2,12})\1+$/, "$1");
    prev = String(prev || "").trim();
    if (!prev) return txt;
    var a = prev.split(/\s+/), b = txt.split(/\s+/);
    // yeni parca onceki kelimenin tekrariyla basliyorsa at
    if (b.length && a.length && b[0].toLowerCase() === a[a.length - 1].toLowerCase()) return b.slice(1).join(" ");
    // yeni parcanin basi oncekinin sonuyla ortusuyorsa (tanima yeniden baslarken) at
    var tail = prev.slice(-Math.min(prev.length, 40)).toLowerCase(), low = txt.toLowerCase();
    for (var n = Math.min(low.length, tail.length, 24); n >= 4; n--) {
      if (tail.slice(-n) === low.slice(0, n)) { txt = txt.slice(n).trim(); break; }
    }
    return txt;
  }
  function capLastSpace(x) { for (var i = x.length - 1; i > 0; i--) if (/\s/.test(x[i])) return i; return -1; }
  function capFlushFinal() {
    try { clearTimeout(S.flushTm); } catch (e) {}
    S.flushTm = null;
    var txt = String(S.buf || "").trim(), lg = S.bufLang || recognition.lang || "";
    S.buf = ""; S.bufLang = "";
    if (!txt || !S.on) return;
    emitFinal(txt, lg);
  }
  function pushFinalPart(txt, spokenLang, conf) {
    if (!S.on) return;
    var t = capDedup(S.buf, txt);
    if (!t) return;
    if (spokenLang) S.bufLang = spokenLang;
    if (S.buf) S.buf += (CAP_CJK_RE.test(S.buf.slice(-1)) && CAP_CJK_RE.test(t.slice(0, 1))) ? t : (" " + t);
    else S.buf = t;
    var now = Date.now(), low = S.buf.trim().toLowerCase();
    if (S.lastEmit && low === S.lastEmit && now - S.lastEmitAt < 12000) return;
    try { clearTimeout(S.flushTm); } catch (e) {}
    if (S.buf.length >= 180) {
      var cut = CAP_CJK_RE.test(S.buf) ? -1 : capLastSpace(S.buf.slice(0, 180));
      var head, rest;
      if (cut > 60) { head = S.buf.slice(0, cut); rest = S.buf.slice(cut).trim(); }
      else { head = S.buf.slice(0, 180); rest = S.buf.slice(180).trim(); }
      S.buf = rest; S.bufLang = rest ? S.bufLang : "";
      emitFinal(head.trim(), spokenLang || recognition.lang || myLang());
      if (S.buf) S.flushTm = setTimeout(capFlushFinal, 1100);
      return;
    }
    var weak = (typeof conf === "number" && conf > 0 && conf < 0.30 && S.buf.length < 15);
    if (CAP_TERM_RE.test(S.buf) && !weak) S.flushTm = setTimeout(capFlushFinal, 220);
    else S.flushTm = setTimeout(capFlushFinal, 1100);
  }
  function emitFinal(txt, spokenLang) {
    if (!S.on) return;
    S.lastEmit = String(txt || "").trim().toLowerCase(); S.lastEmitAt = Date.now();
    var sourceLang = spokenLang || recognition.lang || speechChoice() || myLang();
    var id = "c" + Date.now() + "_" + (++S.seq);
    var seg = { id: id, seq: S.seq, who: myName(), lang: sourceLang, original: txt, translated: "", at: Date.now(), final: true };
    addSeg(seg);
    var pkt = { t: "CC", type: "CC", id: id, seq: seg.seq, from: myId(), who: myName(), lang: sourceLang, profileLang: myLang(), original: txt, translated: "", toLang: "", final: true };
    var ov = visibleOverlay(), to = isGroupCall(ov) ? "" : peerLang();
    if (!to || to === sourceLang || !S.sessionActive || capIsDel(seg)) { broadcastCC(pkt); return; }
    // Birebirde alıcı tarayıcı servise erişemese bile konuşan cihazın
    // çevirisini aynı CC paketi taşıyabilir. Kaynak metin süresiz beklemez.
    var sent = false;
    function send(dst) {
      if (sent) return;
      sent = true;
      if (!S.sessionActive || visibleOverlay() !== ov || S.segs.indexOf(seg) < 0 || capIsDel(seg)) return;
      if (dst && dst.text) { pkt.translated = dst.text; pkt.toLang = to; }
      broadcastCC(pkt);
    }
    var timer = setTimeout(send, 900);
    var trOnce = function (attempt) {
      captionTranslation(txt, sourceLang, to).then(function (dst) {
        if ((!dst || !dst.text) && attempt < 1) { trOnce(attempt + 1); return; }
        clearTimeout(timer); send(dst);
        if (!dst || !dst.text || S.segs.indexOf(seg) < 0 || capIsDel(seg)) return;
        seg.translated = dst.text; seg.toLang = to; render();
      }, function () { if (attempt < 1) { trOnce(attempt + 1); return; } clearTimeout(timer); send(); });
    };
    trOnce(0);
  }

  /* ---- Whisper (Cloudflare Workers AI) motoru: bulut STT, yuksek dogruluk ---- */
  function speechEngine() { try { return localStorage.getItem("p2p_cap_stt") || "whisper"; } catch (e) { return "whisper"; } }
  function whisperUrl() {
    try { var c = window.P2P_CONFIG || {}; if (c.backupWorker) return String(c.backupWorker).replace(/\/+$/, "") + "/stt"; } catch (e) {}
    return "";
  }
  function whisperPossible() {
    return !!(whisperUrl() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
  }
  var WS = { active: false, token: 0, stream: null, ctx: null, src: null, proc: null,
    pre: [], procBuf: [], buf: [], speech: false, silenceMs: 0, voiced: 0, noise: 0.004,
    queue: [], sending: false, fails: 0, lastText: "", lang: "", myTok: 0 };
  var WS_RATE = 16000, WS_FRAME = 480, WS_PRE = 4800, WS_MAXSEG = 16000 * 9;
  function wsB64(bytes) {
    var s = ""; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function wsWavBase64(i16) {
    var n = i16.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf), o = 0;
    function str(s) { for (var i = 0; i < s.length; i++) dv.setUint8(o++, s.charCodeAt(i)); }
    function u32(v) { dv.setUint32(o, v, true); o += 4; }
    function u16(v) { dv.setUint16(o, v, true); o += 2; }
    str("RIFF"); u32(36 + n * 2); str("WAVE"); str("fmt "); u32(16); u16(1); u16(1); u32(WS_RATE); u32(WS_RATE * 2); u16(2); u16(16); str("data"); u32(n * 2);
    for (var i = 0; i < n; i++) { dv.setInt16(o, i16[i], true); o += 2; }
    return wsB64(new Uint8Array(buf));
  }
  function wsResample(f32, inRate) {
    if (inRate === WS_RATE) return f32;
    var ratio = inRate / WS_RATE, n = Math.floor(f32.length / ratio), out = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i * ratio, i0 = Math.floor(x), fr = x - i0; out[i] = (f32[i0] || 0) * (1 - fr) + (f32[i0 + 1] || 0) * fr; }
    return out;
  }
  function wsRms(f, len) { var s = 0; for (var i = 0; i < len; i++) { var v = f[i]; s += v * v; } return Math.sqrt(s / Math.max(1, len)); }
  function wsAuth() {
    try {
      var cl = window.P2PCloud && window.P2PCloud.client && window.P2PCloud.client();
      if (!cl || !cl.auth || !cl.auth.getSession) return Promise.resolve("");
      return Promise.resolve(cl.auth.getSession()).then(function (r) { return (r && r.data && r.data.session && r.data.session.access_token) || ""; }, function () { return ""; });
    } catch (e) { return Promise.resolve(""); }
  }
  // Whisper'in sessizlikte uydurdugu klasik hayalet cumleler (yalniz kisa parcalarda suzulur)
  var WS_HALLU = /^(thank you( very much)?\.?|thanks( for watching)?\.?|thank you for watching\.?|please subscribe\.?|subscribe\.?|bye(-bye)?\.?|you\.?|okay\.?|m\.?|\W+|altyaz[ıi].*|subtitles?.*|amara\.org.*|transcribed by.*)$/i;
  function wsClean(t, dur) {
    t = String(t || "").replace(/\s+/g, " ").trim();
    if (!t) return "";
    t = t.replace(/\b(\S+)(\s+\1\b){2,}/gi, "$1");
    if (dur && dur < 1.3 && WS_HALLU.test(t)) return "";
    return t;
  }
  function wsSegment() {
    var arr = WS.buf; WS.buf = []; WS.speech = false; var voicedSec = WS.voiced / WS_RATE; WS.voiced = 0;
    var sil = WS.silenceMs; WS.silenceMs = 0;
    if (!arr || arr.length < WS_RATE * 0.4) return;
    if (voicedSec < 0.40) return; // sadece anlamli konusma parcalari gonderilir
    var trim = Math.max(0, Math.round(((sil - 180) / 1000) * WS_RATE));
    var n = Math.max(0, arr.length - trim);
    if (n < arr.length * 0.5) n = arr.length;
    var i16 = new Int16Array(n);
    for (var k = 0; k < n; k++) i16[k] = Math.max(-32768, Math.min(32767, Math.round(arr[k] * 32767)));
    if (WS.queue.length >= 4) WS.queue.shift();
    WS.queue.push(i16);
    wsPump();
  }
  function wsPump() {
    if (!WS.active || WS.sending || !WS.queue.length) return;
    var i16 = WS.queue.shift(); WS.sending = true;
    var tok = WS.myTok, lg = WS.lang || recognition.lang;
    var dur = i16.length / WS_RATE;
    wsAuth().then(function (jwt) {
      if (!WS.active || tok !== WS.token) { WS.sending = false; return; }
      if (!jwt) { WS.sending = false; wsFallback(tok, "oturum yok"); return; }
      return fetch(whisperUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + jwt },
        body: JSON.stringify({ audio: wsWavBase64(i16), lang: (lg || "").slice(0, 2), mime: "audio/wav" })
      }).then(function (resp) { return resp.json().catch(function () { return null; }); }).then(function (j) {
        WS.sending = false;
        if (!WS.active || tok !== WS.token) return;
        if (!j || !j.ok) { wsFallback(tok, (j && j.error) || "stt_failed"); return; }
        WS.fails = 0;
        try { delete S.interim["local"]; } catch (e) {}
        var txt = wsClean(j.text, dur);
        if (txt) {
          var clean = capDedup(WS.lastText, txt);
          if (clean) {
            WS.lastText = txt;
            var low = clean.toLowerCase(), now = Date.now();
            if (!(S.lastEmit && low === S.lastEmit && now - S.lastEmitAt < 8000)) {
              emitFinal(clean, lg || recognition.lang);
            }
          }
        }
        wsPump();
      });
    }).catch(function (e) { WS.sending = false; if (WS.active && tok === WS.token) wsFallback(tok, String((e && e.message) || e)); });
  }
  function wsFallback(token, why) {
    if (!WS.active || token !== WS.token || !S.on) return;
    WS.fails = (WS.fails || 0) + 1;
    if (WS.fails < 3) { S.note = "Whisper hatası (" + why + "), tekrar deneniyor…"; render(); return; }
    stopWhisper();
    S.note = "Whisper kullanılamadı, cihaz tanımasına geçildi.";
    render();
    try { localStorage.setItem("p2p_cap_stt", "device"); var ss = $("p2pCapStt"); if (ss) ss.value = "device"; } catch (e) {}
    recognition.token++;
    startNative(recognition.lang, false);
  }
  function stopWhisper() {
    WS.active = false; WS.token++; WS.lastText = ""; WS.fails = 0; WS.sending = false; WS.queue = [];
    WS.buf = []; WS.pre = []; WS.procBuf = []; WS.speech = false; WS.silenceMs = 0; WS.voiced = 0;
    try { if (WS.proc) { WS.proc.onaudioprocess = null; WS.proc.disconnect(); } } catch (e) {}
    try { if (WS.src) WS.src.disconnect(); } catch (e) {}
    try { if (WS.ctx && WS.ctx.state !== "closed") WS.ctx.close(); } catch (e) {}
    try { if (WS.stream) WS.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
    WS.proc = WS.src = WS.ctx = WS.stream = null;
    try { delete S.interim["local"]; } catch (e) {}
  }
  function beginWhisper(token, lang) {
    var myTok = ++WS.token;
    WS.active = true; WS.lastText = ""; WS.fails = 0; WS.sending = false; WS.queue = []; WS.buf = []; WS.pre = []; WS.procBuf = [];
    WS.speech = false; WS.silenceMs = 0; WS.voiced = 0; WS.noise = 0.004; WS.myTok = myTok; WS.lang = lang || "";
    var AC = window.AudioContext || window.webkitAudioContext;
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }).then(function (stream) {
      if (!S.on || token !== recognition.token || recognition.mode !== "whisper" || !WS.active || myTok !== WS.token) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} return; }
      WS.stream = stream;
      WS.ctx = new AC();
      try { if (WS.ctx.state === "suspended") WS.ctx.resume(); } catch (e) {}
      WS.src = WS.ctx.createMediaStreamSource(stream);
      WS.proc = WS.ctx.createScriptProcessor(4096, 1, 1);
      WS.proc.onaudioprocess = function (ev) {
        if (!WS.active || myTok !== WS.token) return;
        var inp = ev.inputBuffer, ch0 = inp.getChannelData(0), ch1 = inp.numberOfChannels > 1 ? inp.getChannelData(1) : null;
        var f = new Float32Array(ch0.length);
        for (var i = 0; i < ch0.length; i++) f[i] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
        var rr = wsResample(f, inp.sampleRate);
        for (var j = 0; j < rr.length; j++) WS.procBuf.push(rr[j] > 1 ? 1 : (rr[j] < -1 ? -1 : rr[j]));
        while (WS.procBuf.length >= WS_FRAME) {
          var fr = WS.procBuf.slice(0, WS_FRAME); WS.procBuf = WS.procBuf.slice(WS_FRAME);
          var rms = wsRms(fr, fr.length);
          var thr = Math.max(0.008, WS.noise * 2.5);
          if (rms >= thr) {
            if (!WS.speech) { WS.speech = true; WS.silenceMs = 0; WS.voiced = 0; WS.buf = WS.pre.slice(); WS.pre = []; }
            for (var k2 = 0; k2 < fr.length; k2++) WS.buf.push(fr[k2]);
            WS.voiced += fr.length; WS.silenceMs = 0;
          } else if (!WS.speech) {
            WS.noise = WS.noise * 0.96 + rms * 0.04;
            WS.pre.push.apply(WS.pre, fr);
            if (WS.pre.length > WS_PRE) WS.pre = WS.pre.slice(WS.pre.length - WS_PRE);
          } else {
            for (var k3 = 0; k3 < fr.length; k3++) WS.buf.push(fr[k3]);
            WS.silenceMs += 30;
            if (WS.silenceMs >= 550) wsSegment();
          }
          if (WS.speech && WS.buf.length >= WS_MAXSEG) wsSegment();
        }
      };
      WS.src.connect(WS.proc);
      WS.proc.connect(WS.ctx.destination);
      S.note = ""; render();
    }).catch(function (e) {
      if (token !== recognition.token) return;
      WS.active = false;
      var er = String((e && e.name) || "");
      if (er === "NotAllowedError" || er === "SecurityError") { nativeStop(); S.note = "Mikrofon izni verilmedi."; showType(true); render(); return; }
      S.note = "Whisper mikrofonu açılamadı, cihaz tanımasına geçildi.";
      try { localStorage.setItem("p2p_cap_stt", "device"); var ss = $("p2pCapStt"); if (ss) ss.value = "device"; } catch (e2) {}
      var l2 = recognition.lang; recognition.token++;
      startNative(l2, false);
    });
  }

  function startNative(lang, restart) {
    if (!S.on) return;
    stopWeb(); stopWhisper(); W.errs = 0;
    var token = ++recognition.token;
    var prevMode = recognition.mode;
    var stopFirst = restart && (prevMode === "native" || prevMode === "switching");
    recognition.lang = lang || speechChoice() || myLang();
    recognition.mode = "switching";
    S.note = ""; delete S.interim.local; showType(false); render();
    if (speechEngine() === "whisper" && whisperPossible()) {
      stopNativeEngine().then(function () {
        if (!S.on || recognition.token !== token) return;
        recognition.mode = "whisper";
        beginWhisper(token, recognition.lang);
      });
      return;
    }
    (stopFirst ? stopNativeEngine() : Promise.resolve()).then(function () {
      if (!S.on || recognition.token !== token) return;
      recognition.mode = "native";
      beginNative(token);
    });
  }
  function beginNative(token) {
    var N = window.P2PSpeechCaptions;
    if (!N || !N.hasNative || !N.hasNative()) { fallbackToWeb(token, false); return; }
    Promise.resolve().then(function () { return N.isAvailable(); }).then(function (ok) {
      if (!S.on || recognition.token !== token || recognition.mode !== "native") return;
      if (!ok) { fallbackToWeb(token, false); return; }
      S.note = "";
      var pn = $("p2pCapPause"); if (pn) pn.style.display = "none";
      return Promise.resolve(N.start({ lang: loc(recognition.lang) })).then(function () {
        if (!S.on || recognition.token !== token || recognition.mode !== "native") return;
        S.nativeStarted = true; render();
      });
    }).catch(function () { fallbackToWeb(token, true); });
  }
  function handlePartial(txt) {
    S.interim["local"] = { text: txt, who: "Sen" }; render();
    var now = Date.now(); if (now - (S.lastInterimSent["local"] || 0) < MAXINTERIM_SEND_MS) return;
    S.lastInterimSent["local"] = now;
    broadcastCC({ t: "CC", type: "CC", id: "li" + Math.floor(now / 1000), seq: 0, from: myId(), who: myName(), lang: recognition.lang, original: txt, translated: "", final: false });
  }
  function bindNative() {
    var N = window.P2PSpeechCaptions; if (!N) return;
    N.on("onPartial", function (d) {
      if (!S.on || recognition.mode !== "native") return;
      var txt = String((d && d.text) || "").trim(); if (!txt) return;
      handlePartial(txt);
    });
    N.on("onFinal", function (d) {
      if (!S.on || recognition.mode !== "native") return;
      var txt = String((d && d.text) || "").trim(); if (!txt) return;
      delete S.interim["local"]; render();
      pushFinalPart(txt, recognition.lang, (typeof d.confidence === "number" ? d.confidence : 0));
    });
    N.on("onState", function (d) {
      if (!S.on || recognition.mode !== "native") return; var st = (d && d.state) || (d && d.value) || "";
      var pn = $("p2pCapPause");
      if (st === "stopped" || st === "paused") { if (pn) pn.style.display = st === "paused" ? "inline-block" : "none"; }
      else if (st === "listening") { if (pn) pn.style.display = "none"; }
    });
    N.on("onError", function (d) {
      if (!S.on || recognition.mode !== "native") return; var code = String((d && d.code) || "error");
      if (code === "permission_denied") { nativeStop(); delete S.interim.local; S.note = "Mikrofon izni verilmedi."; showType(true); render(); return; }
      if (code === "restart_limit") { S.note = "Altyazı duraklatıldı — Tekrar Başlat"; render(); var pn = $("p2pCapPause"); if (pn) pn.style.display = "inline-block"; return; }
      if (code === "network") { S.note = "Konuşma tanıma ağ hatası."; render(); }
      if (code === "start_failed" || code === "recognizer_unavailable") fallbackToWeb(recognition.token, true);
    });
  }

  /* ---- ac/kapa ---- */
  function toggle(forceOn) {
    css(); ensureUi();
    var want = (forceOn === true) ? true : (forceOn === false ? false : !S.on);
    if (want === S.on) return;
    S.on = want;
    S.userClosed = !want;
    if (S.on) {
      S.note = ""; S.autoScroll = true; S.unread = 0; S.seen = {}; S.lastInterimSent = {}; W.errs = 0; showType(false);
      try { clearTimeout(S.flushTm); } catch (e) {} S.flushTm = null; S.buf = ""; S.bufLang = ""; S.lastEmit = ""; S.lastEmitAt = 0;
      startNative();
    } else {
      try { clearTimeout(S.flushTm); } catch (e) {} S.flushTm = null; S.buf = ""; S.bufLang = "";
      nativeStop(); S.interim = {}; S.note = ""; var pn = $("p2pCapPause"); if (pn) pn.style.display = "none";
    }
    try { localStorage.setItem("p2p_cap_on", S.on ? "1" : "0"); } catch (e) {}
    var p = $("p2pCapPanel"); if (p) p.classList.toggle("on", !!S.on || !!S.note);
    var t = $("capToggle"); if (t) t.classList.toggle("on", !!S.on);
    render(); ensureUi();
  }

  /* ---- TXT kaydet ---- */
  function buildTxt() {
    var out = [];
    for (var i = 0; i < S.segs.length; i++) {
      var s = S.segs[i];
      out.push("[" + ts(s.at ? new Date(s.at) : new Date()) + "] " + (s.who || "Katilimci") + " (" + (s.lang || "?") + "): " + (s.original || ""));
      if (s.translated) out.push("[" + ts(s.at ? new Date(s.at) : new Date()) + "] Ceviri (" + (s.toLang || peerLang() || myLang()) + "): " + s.translated);
    }
    return out.join("\r\n") + (out.length ? "\r\n" : "");
  }
  function notice(msg) {
    S.note = msg; render();
    try {
      var d = document.createElement("div");
      d.style.cssText = "position:fixed;left:50%;bottom:190px;transform:translateX(-50%);z-index:100002;background:rgba(12,12,16,.96);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:9px 14px;font-size:13px;max-width:90vw;text-align:center";
      d.textContent = msg; document.body.appendChild(d);
      setTimeout(function () { try { d.remove(); } catch (e) {} }, 4500);
    } catch (e) {}
  }
  function saveTxt() {
    if (!S.segs.length) { notice("Kaydedilecek altyazi yok."); return; }
    var txt = buildTxt(), name = fname(), data = "\ufeff" + txt;
    var cap = window.Capacitor, fs = cap && cap.Plugins && cap.Plugins.Filesystem;
    if (fs && typeof fs.writeFile === "function") {
      var tryWrite = function (dir) { try { return Promise.resolve(fs.writeFile({ path: name, data: data, directory: dir, encoding: "utf8", recursive: true })); } catch (e) { return Promise.reject(e); } };
      tryWrite("DOCUMENTS").then(function (r) { notice("Kaydedildi: " + ((r && r.uri) || ("Documents/" + name))); }, function () {
        return tryWrite("DOWNLOADS").then(function (r) { notice("Kaydedildi: " + ((r && r.uri) || ("Downloads/" + name))); });
      }).catch(function () {
        return tryWrite("CACHE").then(function (r) { notice("Kaydedildi (onbellek): " + ((r && r.uri) || name)); });
      }).catch(function (e) { notice("Kaydedilemedi: " + ((e && e.message) || "izin yok")); });
      return;
    }
    try {
      var blob = new Blob([data], { type: "text/plain;charset=utf-8" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { try { a.remove(); URL.revokeObjectURL(a.href); } catch (e) {} }, 1500);
      notice("Indirildi: " + name);
    } catch (e) { notice("Kaydedilemedi: " + ((e && e.message) || "hata")); }
  }

  /* ---- otomatik acma (profil dilleri farkliysa) ---- */
  function autoOpen() {
    if (!autoAllowed()) return;
    if (S.userClosed) return;
    var pl = peerLang(); if (!pl) return;
    if (pl === myLang()) return;
    if (S.on) return;
    toggle(true);
  }

  /* ---- P2PExt + overlay izleyici ---- */
  var prevExt = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prevExt === "function") { try { prevExt(t, rid, d); } catch (e) {} }
    if (t === "CC" || (d && (d.type === "CC" || d.t === "CC"))) receive(d);
  };

  var wasVisible = false;
  function watch() {
    try {
      css(); hideOld(); ensureUi();
      var ov = visibleOverlay(); var vis = !!ov;
      if (vis && !wasVisible) {
        S.sessionActive = true; S.segs = []; S.seq = 0; S.interim = {}; S.seen = {}; S.note = ""; S.autoScroll = true; S.unread = 0;
        S.peerLang = ""; S.on = false; S.nativeStarted = false; S.userClosed = false;
        RT.ensure(); bindOnce();
        render();
        setTimeout(autoOpen, 900);
      }
      if (!vis && wasVisible) {
        if (S.on) toggle(false); else nativeStop();
        callSpeechLang = ""; var sl = $("p2pCapLang"); if (sl) sl.value = "";
        S.sessionActive = false; S.segs = []; S.interim = {}; S.note = ""; render();
        var p = $("p2pCapPanel"); if (p) p.classList.remove("on");
        var t = $("capToggle"); if (t) t.style.display = "none";
      }
      wasVisible = vis;
      if (vis && S.on) setTitle();
      if (vis && S.sessionActive && !S.on) {
        // autoOpen tekrar denemesi: peer lang sonradan gelirse
        if (!S._autoTry || Date.now() - S._autoTry > 1500) { S._autoTry = Date.now(); autoOpen(); }
      }
    } catch (e) {}
  }
  var bound = false;
  function bindOnce() { if (bound) return; bound = true; bindNative(); }
  bindOnce();
  setInterval(watch, 800);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();

  window.P2PCaptions = {
    myLang: myLang, toggle: toggle, on: function () { toggle(true); }, off: function () { toggle(false); },
    saveTxt: saveTxt, buildTxt: buildTxt, segments: function () { return S.segs; },
    receive: receive, state: S, setPeerLang: function (l) { S.peerLang = String(l || "").slice(0, 2).toLowerCase(); },
    setAuto: setAuto, autoOn: function () { return autoAllowed(); }
  };
  try { autoLoadIdb(); } catch (e) {}
})();
