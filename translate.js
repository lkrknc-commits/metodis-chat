
/* ===== ORTAK ÇEVİRİ ÇEKİRDEĞİ: Supabase Edge Function (/tr) → Google → MyMemory yedekli ===== */
(function () {
  var LSKEY = "p2p_tr_cache_v3", MAX = 800;
  try { localStorage.removeItem("p2p_tr_cache_v2"); } catch (e) {}
  var mem = {};
  function load() { try { return JSON.parse(localStorage.getItem(LSKEY) || "{}") || {}; } catch (e) { return {}; } }
  var disk = load();
  function save() { try { localStorage.setItem(LSKEY, JSON.stringify(disk)); } catch (e) {} }
  function prune() {
    var ks = Object.keys(disk); if (ks.length <= MAX) return;
    ks.sort(function (a, b) { return (disk[a].at || 0) - (disk[b].at || 0); });
    for (var idx = 0; idx < ks.length - MAX; idx++) delete disk[ks[idx]];
  }
  function store(key, val) { val.at = Date.now(); disk[key] = val; mem[key] = val; prune(); save(); }
  function fetchJSON(url, ms, opts) {
    return new Promise(function (res) {
      var done = false, ctl = window.AbortController ? new AbortController() : null;
      var tm = setTimeout(function () { if (done) return; done = true; try { if (ctl) ctl.abort(); } catch (e) {} res(null); }, ms || 6500);
      var o = opts || { cache: "no-store" };
      if (ctl && !o.signal) o.signal = ctl.signal;
      fetch(url, o).then(function (r) { return r.json(); }).then(function (j) { if (done) return; done = true; clearTimeout(tm); res(j); })
        .catch(function () { if (done) return; done = true; clearTimeout(tm); res(null); });
    });
  }
  function scriptLang(t) {
    if (/[\u4e00-\u9fff]/.test(t)) return "zh";
    if (/[\u0400-\u04ff]/.test(t)) return "ru";
    return "";
  }
  function guess(t) {
    var s = scriptLang(t); if (s) return s;
    if (/[ğışçöüĞİŞÇÖÜ]/.test(t)) return "tr";
    var x = " " + t.toLowerCase() + " ";
    if (/\b(der|die|das|und|ich|du|nicht|heute|hallo|danke|ja|nein|ist|mit)\b/.test(x)) return "de";
    if (/\b(merhaba|nasıl|neden|bugün|evet|hayır|tamam|için|sen|ben|çok)\b/.test(x)) return "tr";
    if (/\b(the|and|you|are|hello|how|what|today|yes|no|thanks|this|with|i|am|is)\b/.test(x)) return "en";
    return "en";
  }
  /* Supabase Edge Function "tr": anahtar istemcide olmadan sunucudan Google'a gider; veri saklamaz. */
  function fnUrl() {
    try {
      var c = window.P2P_CONFIG || {};
      if (c.url) return String(c.url).replace(/\/+$/, "") + "/functions/v1/tr";
    } catch (e) {}
    return "";
  }
  function fnKey() { try { var c = window.P2P_CONFIG || {}; return c.anonKey || ""; } catch (e) { return ""; } }
  function fnTranslate(text, to, from) {
    var u = fnUrl(); if (!u) return Promise.resolve(null);
    var key = fnKey();
    return fetchJSON(u, 3500, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": key, "Authorization": "Bearer " + key },
      body: JSON.stringify({ q: text, to: to, from: from || "auto" }),
      cache: "no-store"
    }).then(function (j) {
      if (!j || !j.ok) { return null; }
      var r = j.results && j.results[0];
      if (!r || !r.text) return null;
      var src = String(r.src || j.from || "").slice(0, 2).toLowerCase();
      return { text: r.text, src: src || guess(text), same: r.same === true };
    }, function () { return null; });
  }
  var inflight = {};
  function translate(text, to, from) {
    text = String(text || "").trim(); to = String(to || "").slice(0, 2).toLowerCase();
    if (!text || !to) return Promise.resolve(null);
    var key = to + "|" + text;
    if (mem[key]) return Promise.resolve({ text: mem[key].text, src: mem[key].src, cached: true });
    if (disk[key]) { mem[key] = disk[key]; return Promise.resolve({ text: disk[key].text, src: disk[key].src, cached: true }); }
    if (inflight[key]) return inflight[key];
    var job = fnTranslate(text, to, from || "auto").then(function (fr) {
      if (fr && fr.text) {
        var src = fr.src || guess(text);
        if (src === to || fr.same) { return { text: text, src: src, same: true }; }
        var v = { text: fr.text, src: src }; store(key, v); return v;
      }
      return null;
    }).then(function (r) {
      if (r) return r;
      var g1 = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + to + "&dt=t&q=" + encodeURIComponent(text);
      return fetchJSON(g1, 4500).then(function (j) {
        var out = (Array.isArray(j) && Array.isArray(j[0])) ? j[0].map(function (x) { return x[0] || ""; }).join("") : "";
        var src = (j && j[2]) ? String(j[2]).slice(0, 2).toLowerCase() : "";
        if (src && src === to) return { text: text, src: src, same: true };
        if (out && out.trim()) { var rr = { text: out, src: src || guess(text) }; store(key, rr); return rr; }
        return null;
      });
    }).then(function (r) {
      if (r) return r;
      return { text: text, src: guess(text), failed: true };
    }).then(function (r) { delete inflight[key]; return r; }, function () { delete inflight[key]; return { text: text, src: guess(text), failed: true }; });
    inflight[key] = job;
    return job;
  }
  window.__P2PTr = { translate: translate, guess: guess, scriptLang: scriptLang,
    clear: function () { mem = {}; disk = {}; save(); } };
})();

/* ==========================================================
   Modül: Görüşme içi canlı çeviri + sohbet içi çeviri (tek dosya)
   - Çağrı: 🌐 düğmesi (gri/yeşil), şeffaf akan alan, otomatik dil algılama
   - Sohbet (birebir + grup): başlıkta 🌐 düğmesi, aynı akan alan
   - Çeviri her zaman kullanıcının profil diline yapılır; aynı dil ise yapılmaz
   ========================================================== */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var NAME = { tr: "Türkçe", en: "English", ru: "Русский", de: "Deutsch", zh: "中文", fr: "Français", es: "Español", it: "Italiano", pt: "Português", nl: "Nederlands", pl: "Polski", uk: "Українська", ar: "العربية", fa: "فارسی", ja: "日本語", ko: "한국어", hi: "हिन्दी", id: "Indonesia", az: "Azərbaycan", kk: "Қазақша", uz: "Oʻzbek", bg: "Български", ro: "Română", el: "Ελληνικά", he: "עברית", th: "ไทย", vi: "Tiếng Việt", sv: "Svenska", cs: "Čeština", hu: "Magyar", da: "Dansk", fi: "Suomi", no: "Norsk", hr: "Hrvatski", sr: "Српски", sk: "Slovenčina", sl: "Slovenščina" };
  var LOC = { tr: "tr-TR", en: "en-US", ru: "ru-RU", de: "de-DE", zh: "zh-CN" };
  function locOf(l) { return LOC[l] || (l ? (l + "-" + String(l).toUpperCase()) : "tr-TR"); }
  var ROT = ["tr", "en", "de", "ru", "zh"];
  var ST = { on: false, want: false, rec: null, listening: false, cache: {}, lines: [], speak: false, tmp: "", note: "", backoff: 0, langIdx: -1, lastOk: 0, tok: 0, buf: "", flushTm: null, sig: "", lastTry: 0 };
  ST.lastFin = ""; ST.lastFinTs = 0; ST.sBuf = "";
  function recLang() { try { var x = String(localStorage.getItem("p2p_tr_reclang") || "").toLowerCase(); if (x && NAME[x]) return x; } catch (e) {} return myLang(); }
  try { ST.on = localStorage.getItem("p2p_call_tr_on") === "1"; } catch (e) {}
  try { ST.speak = localStorage.getItem("p2p_tr_speak") === "1"; } catch (e) {}

  function profile() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function myName() { var p = profile(); return p.nick || p.fullName || p.full_name || "Katılımcı"; }
  function myLang() {
    try { var pj0 = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; var pl0 = String(pj0.lang || pj0.profLang || pj0.language || pj0.dil || "").slice(0, 2).toLowerCase(); if (pl0 && NAME[pl0]) return pl0; } catch (e) {}
    try { var s = String(localStorage.getItem("p2p_lang") || "").slice(0, 2).toLowerCase(); if (NAME[s]) return s; } catch (e) {}
    try { if (window.I18N && typeof window.I18N.getLang === "function") { var l = String(window.I18N.getLang() || "").slice(0, 2).toLowerCase(); if (NAME[l]) return l; } } catch (e) {}
    try { var p = profile(); var pl = String(p.lang || p.profLang || "").slice(0, 2).toLowerCase(); if (NAME[pl]) return pl; } catch (e) {}
    var n = String(navigator.language || "tr").slice(0, 2).toLowerCase();
    return NAME[n] ? n : "tr";
  }
  function scriptLang(t) {
    if (/[\u4e00-\u9fff]/.test(t)) return "zh";
    if (/[\u0400-\u04ff]/.test(t)) return "ru";
    return "";
  }
  function guessLang(t) {
    var s = scriptLang(t); if (s) return s;
    if (/[ğışçöüĞİŞÇÖÜ]/.test(t)) return "tr";
    var x = " " + t.toLowerCase() + " ";
    if (/\b(merhaba|nasıl|neden|bugün|evet|hayır|tamam|için|bir|sen|ben|ne|çok)\b/.test(x)) return "tr";
    if (/\b(der|die|das|und|ich|du|nicht|heute|hallo|danke|ja|nein|ist|mit)\b/.test(x)) return "de";
    if (/\b(the|and|you|are|hello|how|what|today|yes|no|thanks|this|with|i|am|is)\b/.test(x)) return "en";
    return "en";
  }

  /* sl=auto: dil algılanır; src === hedef ise çeviri yok (ortak çekirdek) */
  function trAuto(text, to) { return window.__P2PTr.translate(text, to); }
  function guessLang(t) { return window.__P2PTr.guess(t); }
  function scriptLang(t) { return window.__P2PTr.scriptLang(t); }

  function css() {
    if ($("trCallCss")) return;
    var st = document.createElement("style");
    st.id = "trCallCss";
    st.textContent =
      "#trFlowCall{position:absolute;left:8px;right:8px;bottom:96px;z-index:6;display:none;flex-direction:column;gap:5px;justify-content:flex-end;pointer-events:none;max-height:46%;overflow:hidden;padding:10px 10px 12px;border-radius:12px;" +
        "background:rgba(5,8,15,.96);text-shadow:0 1px 2px rgba(0,0,0,.75)}" +
      "#trFlowCall.on{display:flex}" +
      ".call-overlay.grp-on #trFlowCall{right:76px;max-height:48%}" +
      ".call-overlay.tr-on .call-chat{background:rgba(8,13,24,.97)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;z-index:7}" +
      ".call-overlay.tr-on .call-chat-list .cm{background:rgba(255,255,255,.11)}" +
      ".call-overlay.tr-chat-open #trFlowCall{right:328px}" +
      "@media(max-width:720px){.call-overlay.tr-chat-open #trFlowCall{display:none!important}}" +
      "#trFlowList{display:flex;flex-direction:column;gap:5px;justify-content:flex-start;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding-right:4px;scrollbar-width:thin;scrollbar-color:#2f8f5b rgba(255,255,255,.06)}" +
      "#trFlowList>:first-child{margin-top:auto}" +
      "#trFlowList::-webkit-scrollbar{width:7px}" +
      "#trFlowList::-webkit-scrollbar-thumb{background:#2f8f5b;border-radius:6px}" +
      "#trFlowList::-webkit-scrollbar-track{background:rgba(255,255,255,.06)}" +
      ".tr-fl-lbl{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:11px;color:#22c55e;background:rgba(34,197,94,.10);border:1px solid rgba(34,197,94,.30);border-radius:20px;padding:3px 10px;margin-bottom:2px}" +
      ".tr-fl-line{border-left:2px solid #22c55e;padding:2px 0 2px 9px}" +
      ".tr-fl-who{font-size:10.5px;color:#34d399;margin-bottom:1px}" +
      ".tr-fl-src{font-size:12px;color:#c3d2e6;line-height:1.35}" +
      ".tr-fl-dst{font-size:14px;color:#ffffff;line-height:1.38;font-weight:500}" +
      ".tr-fl-mrow{display:flex;gap:6px;align-items:center;pointer-events:auto;margin-top:2px}" +
      ".tr-fl-mrow input{flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#eaf2fb;border-radius:10px;padding:8px 10px;font-size:13px}" +
      ".tr-fl-mrow button{width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(26,42,68,.85);color:#eaf2fb;font-size:15px;cursor:pointer;flex:none}" +
      ".tr-ctl .cbtn.tr-on,#trToggle.tr-on{color:#22c55e;background:rgba(34,197,94,.15);border-color:rgba(34,197,94,.55);box-shadow:0 0 0 3px rgba(34,197,94,.12)}";
    document.head.appendChild(st);
  }

  function inject() {
    var ov = $("callOverlay"); if (!ov) return;
    css();
    if (!$("trToggle")) {
      var top = ov.querySelector(".call-top-right");
      var btn = document.createElement("button");
      btn.id = "trToggle"; btn.type = "button"; btn.className = "cbtn sm";
      btn.title = "Canlı çeviri"; btn.textContent = "🌐";
      btn.onclick = function (e) { e.preventDefault(); e.stopPropagation(); toggle(); };
      if (top) top.appendChild(btn); else ov.appendChild(btn);
    }
    if (!$("trFlowCall")) {
      var f = document.createElement("div");
      f.id = "trFlowCall";
      f.innerHTML =
        '<div class="tr-fl-lbl" id="trFlowLbl">Canlı çeviri</div>' +
        '<div class="tr-fl-mrow"><select id="trRecLang" title="Konuşma tanıma dili" style="flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#eaf2fb;border-radius:10px;padding:6px 8px;font-size:12px">' + trLangOpts() + '</select></div>' +
        '<div id="trFlowList"></div>' +
        '<div class="tr-fl-mrow">' +
          '<input id="trManual" maxlength="240" placeholder="⌨️ Yazarak çevir ve gönder…" autocomplete="off" enterkeyhint="send">' +
          '<button id="trManualSend" type="button" title="Gönder">➤</button>' +
          '<button id="trSpeak" type="button" title="Sesli oku">🔊</button>' +
        '</div>';
      ov.appendChild(f);
      $("trManualSend").onclick = manualSend;
      $("trManual").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); manualSend(); } });
      var slx = $("trRecLang");
      if (slx) { try { slx.value = localStorage.getItem("p2p_tr_reclang") || ""; } catch (e) {} slx.onchange = function () { try { if (slx.value) localStorage.setItem("p2p_tr_reclang", slx.value); else localStorage.removeItem("p2p_tr_reclang"); } catch (e) {} try { stopListening(); } catch (e) {} if (ST.on) startListening(); }; }
      $("trSpeak").onclick = function () { ST.speak = !ST.speak; try { localStorage.setItem("p2p_tr_speak", ST.speak ? "1" : "0"); } catch (e) {} paint(); };
    }
    paint();
  }

  function trLangOpts() {
    var o = '<option value="">Otomatik (' + (NAME[myLang()] || myLang()) + ')</option>';
    Object.keys(NAME).forEach(function (k) { o += '<option value="' + k + '">' + NAME[k] + '</option>'; });
    return o;
  }
  function place() {
    var ov = $("callOverlay"), f = $("trFlowCall");
    if (!ov || !f) return;
    var cp = $("callChatPanel");
    try { ov.classList.toggle("tr-chat-open", !!(cp && !cp.classList.contains("hidden"))); } catch (e) {}
    var bar = ov.querySelector(".call-bar");
    var bottom = 96;
    if (bar) {
      var vr = ov.getBoundingClientRect(), br = bar.getBoundingClientRect();
      bottom = Math.round(vr.bottom - br.top + 6);
      if (!(bottom > 0)) bottom = 96;
    }
    f.style.bottom = bottom + "px";
  }

  function render() {
    var list = $("trFlowList"); if (!list) return;
    if (!ST.on) { if (ST.sig !== "off") { ST.sig = "off"; list.innerHTML = ""; } return; }
    var my = myLang();
    var lastSrc = "";
    for (var i = ST.lines.length - 1; i >= 0; i--) {
      if (ST.lines[i].srcLang && ST.lines[i].srcLang !== my) { lastSrc = ST.lines[i].srcLang; break; }
    }
    var lblTxt = "Canlı çeviri · " + (lastSrc ? (NAME[lastSrc] || lastSrc) + " → " : "") + (NAME[my] || my);
    var sig = my + "|" + lblTxt + "|" + ST.note + "|" + ST.tmp + "|" + ST.lines.map(function (l) { return (l.ts || 0) + ":" + (l.dstText || ""); }).join(",");
    if (sig === ST.sig) return;
    ST.sig = sig;
    var lbl = $("trFlowLbl");
    if (lbl) lbl.textContent = lblTxt;
    list.innerHTML = "";
    if (ST.note) {
      var nd = document.createElement("div"); nd.className = "tr-fl-src"; nd.textContent = ST.note;
      list.appendChild(nd);
    }
    ST.lines.slice(-6).forEach(function (ln) {
      var d = document.createElement("div"); d.className = "tr-fl-line";
      var w = document.createElement("div"); w.className = "tr-fl-who"; w.textContent = ln.who || "";
      var s = document.createElement("div"); s.className = "tr-fl-src"; s.textContent = ln.srcText || "";
      d.appendChild(w); d.appendChild(s);
      if (ln.dstText) { var t = document.createElement("div"); t.className = "tr-fl-dst"; t.textContent = ln.dstText; d.appendChild(t); }
      list.appendChild(d);
    });
    if (false && ST.tmp) {
      var td = document.createElement("div"); td.className = "tr-fl-line";
      var tw = document.createElement("div"); tw.className = "tr-fl-who"; tw.textContent = "Sen · dinleniyor…";
      var ts = document.createElement("div"); ts.className = "tr-fl-src"; ts.textContent = ST.tmp;
      td.appendChild(tw); td.appendChild(ts);
      list.appendChild(td);
    }
  }

  function paint() {
    var b = $("trToggle");
    if (b) { b.classList.toggle("tr-on", !!ST.on); b.title = ST.on ? "Canlı çeviri açık" : "Canlı çeviri kapalı"; }
    var sp = $("trSpeak"); if (sp) sp.style.opacity = ST.speak ? "1" : ".55";
    var ov = $("callOverlay"); if (ov) ov.classList.toggle("tr-on", !!ST.on);
    var f = $("trFlowCall"); if (!f) return;
    f.classList.toggle("on", !!ST.on);
    render();
    if (ST.on) place();
  }

  function addLine(who, srcText, dstText, srcLang, kind) {
    if (!srcText || !ST.on) return;
    ST.lines.push({ who: who, srcText: srcText, dstText: dstText || "", srcLang: srcLang || guessLang(srcText), kind: kind || "voice", ts: Date.now() });
    if (ST.lines.length > 12) ST.lines = ST.lines.slice(-12);
    ST.tmp = ""; ST.note = "";
    paint();
    place();
  }
  function showNote(msg) { ST.note = msg; paint(); place(); }
  function callVisible() { var ov = $("callOverlay"); return !!(ov && !ov.classList.contains("hidden")); }

  function toggle() {
    ST.on = !ST.on;
    if (!ST.on) { try { stopListening(); } catch (e) {} }
    try { localStorage.setItem("p2p_call_tr_on", ST.on ? "1" : "0"); } catch (e) {}
    css(); inject();
    if (ST.on) { ST.sig = ""; ST.lastTry = 0; startListening(); }
    else { stopListening(); ST.lines = []; ST.note = ""; ST.tmp = ""; ST.buf = ""; ST.sig = ""; try { clearTimeout(ST.flushTm); } catch (e) {} }
    paint(); place();
  }

  /* Konuşma tanıma: kullanıcının kendi dilinde, kesintisiz; dil döndürme yok */
  var TR_SILENCE = 1100, TR_PUNCT = 220, TR_MAX = 180, TR_MIN_PUNCT = 12;
  var TR_END = /[.!?…。！？؟۔।。！？]+["'”’)\]]*\s*$/;
  function trClean(t) {
    t = String(t || "").replace(/\s+/g, " ").trim();
    // ardisik ayni kelime tekrari (tum bosluklu diller): "bakıyoruz bakıyoruz" -> "bakıyoruz"
    t = t.replace(/\b([\p{L}\p{N}'’-]{2,})(?:\s+\1\b)+/giu, "$1");
    // ardisik ayni ikili kelime grubu
    t = t.replace(/\b((?:[\p{L}\p{N}'’-]{2,})\s+(?:[\p{L}\p{N}'’-]{2,}))(?:\s+\1\b)+/giu, "$1");
    // bosluksuz yazilarda (zh/ja/th) ayni karakter tekrari 4+ -> 1
    t = t.replace(/([\u4e00-\u9fff\u3040-\u30ff\u0e00-\u0e7f])\1{3,}/g, "$1");
    return t.trim();
  }
  function trOverlap(a, b) {
    // b'nin basi a'nin sonuyla ortusuyorsa tekrar eden parcayi b'den at
    var A = String(a || "").trim(), B = String(b || "").trim();
    if (!A || !B) return B;
    var al = A.toLowerCase().split(/\s+/), bl = B.toLowerCase().split(/\s+/);
    var max = Math.min(al.length, bl.length, 8);
    for (var n = max; n >= 1; n--) {
      var la = al.slice(al.length - n).join(" "), lb = bl.slice(0, n).join(" ");
      if (la === lb) { return B.split(/\s+/).slice(n).join(" ").trim(); }
    }
    // bosluksuz diller: son 4-12 karakter ortusmesi
    if (bl.length === 1 && bl[0].length > 8) {
      var bb = bl[0];
      for (var k = Math.min(12, A.length, bb.length); k >= 4; k--) {
        if (A.toLowerCase().endsWith(bb.slice(0, k))) return bb.slice(k);
      }
    }
    return B;
  }
  function trJoin(tail, head) {
    var h = trOverlap(tail, head);
    if (!h) return String(tail || "");
    if (!tail) return h;
    var cjk = /[\u4e00-\u9fff\u3040-\u30ff\u0e00-\u0e7f]$/.test(tail) && /^[\u4e00-\u9fff\u3040-\u30ff\u0e00-\u0e7f]/.test(h);
    return tail + (cjk ? "" : " ") + h;
  }
  function trCutBoundary(t) {
    // kelime sinirindan keser; bosluksuz dillerde karakter sinirindan
    if (t.length <= TR_MAX) return [t, ""];
    var head = t.slice(0, TR_MAX), tail = t.slice(TR_MAX);
    var sp = head.lastIndexOf(" ");
    if (sp > TR_MAX * 0.5) { tail = head.slice(sp) + tail; head = head.slice(0, sp); }
    return [head.trim(), tail.trim()];
  }
  function pushFinal(txt, conf) {
    txt = trClean(txt); if (!txt) return;
    // ayni finalin yeniden gelmesini engelle (tanima yeniden baslarken sik olur)
    var now = Date.now();
    if (ST.lastFin && txt.toLowerCase() === ST.lastFin.toLowerCase() && (now - ST.lastFinTs) < 12000) return;
    ST.lastFin = txt; ST.lastFinTs = now;
    ST.buf = trJoin(ST.buf, txt);
    if (ST.buf.length >= TR_MAX) { flushFinal(true); return; }
    try { clearTimeout(ST.flushTm); } catch (e) {}
    // Dusuk guvenli kisa parca: hemen kapatma, devami gelirse birlestir (tum diller).
    var low = (typeof conf === "number" && conf > 0 && conf < 0.30 && txt.length < 26 && ST.buf.length < 60);
    var punct = TR_END.test(ST.buf) && ST.buf.length >= TR_MIN_PUNCT;
    ST.flushTm = setTimeout(function () { flushFinal(false); }, (punct && !low) ? TR_PUNCT : TR_SILENCE);
  }
  function flushFinal(force) {
    try { clearTimeout(ST.flushTm); } catch (e) {}
    ST.flushTm = null;
    var txt = trClean(ST.buf); ST.buf = "";
    if (!txt || !ST.on) return;
    if (txt.length > TR_MAX) {
      var parts = trCutBoundary(txt);
      txt = parts[0]; ST.buf = parts[1] || "";
      if (ST.buf) { try { clearTimeout(ST.flushTm); } catch (e) {} ST.flushTm = setTimeout(function () { flushFinal(false); }, TR_SILENCE); }
    }
    if (!txt) return;
    if (txt.split(/\s+/).length === 1 && txt.length < 2) return; // tek harfli gurultu
    var sl = scriptLang(txt) || guessLang(txt);
    addLine("Sen", txt, "", sl, "voice");
    sendCaption(txt);
  }
  var modernCallCaptions = !!(document.currentScript && document.currentScript.hasAttribute("data-call-captions"));
  var NAT = { active: false, bound: false };
  function bindNativeCaptions() {
    if (NAT.bound) return; NAT.bound = true;
    var N = window.P2PSpeechCaptions; if (!N || !N.on) return;
    N.on("onPartial", function (d) {
      if (!ST.on || !NAT.active) return;
      var x = String((d && d.text) || "").trim(); if (!x) return;
      ST.tmp = (ST.buf ? ST.buf + " " : "") + x; paint();
    });
    N.on("onFinal", function (d) {
      if (!ST.on || !NAT.active) return;
      var x = String((d && d.text) || "").trim(); if (!x) return;
      ST.tmp = ""; pushFinal(x, (typeof d.confidence === "number" ? d.confidence : 0)); paint();
    });
    N.on("onError", function (d) {
      if (!ST.on || !NAT.active) return;
      var code = String((d && d.code) || "");
      if (code === "permission_denied") { NAT.active = false; ST.want = false; showNote("Mikrofon izni verilmedi."); return; }
      if (code === "start_failed" || code === "recognizer_unavailable") {
        NAT.active = false;
        try { if (window.P2PSpeechCaptions) window.P2PSpeechCaptions.stop(); } catch (e) {}
        startWebListening();
      }
    });
  }
  function startListening() {
    if (modernCallCaptions || window.P2PCaptions || !callVisible() || !ST.on) return;
    if (NAT.active) return;
    var N = window.P2PSpeechCaptions;
    if (N && N.hasNative && N.hasNative()) {
      try {
        bindNativeCaptions();
        NAT.active = true;
        Promise.resolve(N.isAvailable()).then(function (ok) {
          if (!ST.on) { NAT.active = false; return; }
          if (!ok) { NAT.active = false; startWebListening(); return; }
          ST.want = true; ST.lastTry = Date.now(); ST.backoff = 0;
          Promise.resolve(N.start({ lang: locOf(recLang()) })).then(function () {}, function () { NAT.active = false; startWebListening(); });
        }, function () { NAT.active = false; startWebListening(); });
        return;
      } catch (e) { NAT.active = false; }
    }
    startWebListening();
  }
  function startWebListening() {
    if (modernCallCaptions || window.P2PCaptions || !callVisible() || !ST.on) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      ST.want = false;
      showNote("Bu cihazda konuşma tanıma yok. Karşı tarafın konuşması yine de alt yazı olarak çevrilir.");
      return;
    }
    ST.want = true; ST.lastTry = Date.now();
    var myTok = (ST.tok = (ST.tok || 0) + 1);
    try { if (ST.rec) { ST.rec.onend = null; ST.rec.onerror = null; ST.rec.onresult = null; ST.rec.stop(); } } catch (e) {}
    var r = new SR();
    r.lang = locOf(recLang());
    r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = function (ev) {
      if (myTok !== ST.tok) return;
      var interim = "", fin = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) fin += res[0].transcript; else interim += res[0].transcript;
      }
      ST.backoff = 0; ST.errN = 0; ST.lastOk = Date.now();
      if (interim.trim()) { ST.tmp = (ST.buf ? ST.buf + " " : "") + interim.trim(); paint(); }
      if (fin.trim()) {
        var c0 = 1; try { for (var q = ev.resultIndex; q < ev.results.length; q++) { var rr = ev.results[q]; if (rr.isFinal && rr[0] && typeof rr[0].confidence === "number" && rr[0].confidence > 0) c0 = Math.min(c0, rr[0].confidence); } } catch (e) {}
        if (c0 < 0.30 && fin.trim().length < 26 && (ST.buf || "").length < 60) { ST.tmp = trJoin(ST.buf, fin.trim()); pushFinal(fin.trim(), c0); }
        else { ST.tmp = ""; pushFinal(fin.trim(), c0); }
        paint();
      }
    };
    r.onerror = function (e) {
      if (myTok !== ST.tok || !ST.want) return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { ST.want = false; showNote("Mikrofon izni verilmedi."); return; }
      ST.errN = (ST.errN || 0) + 1;
      if (e.error === "network" || e.error === "audio-capture") ST.backoff = Math.min(4000, (ST.backoff || 400) * 2);
      if (ST.errN >= 3) { ST.want = false; showNote("Konuşma tanıma bu cihazda başlatılamadı (" + e.error + "). Karşı tarafın konuşması yine de çevrilir."); return; }
    };
    r.onend = function () {
      if (myTok !== ST.tok) return;
      ST.listening = false; ST.rec = null;
      if (!ST.want || !ST.on) return;
      if (!callVisible()) { ST.want = false; return; }
      var wait = ST.backoff || 300;
      ST.backoff = ST.backoff ? Math.min(4000, ST.backoff + 200) : 0;
      setTimeout(function () {
        if (myTok !== ST.tok || !ST.want || !ST.on || !callVisible()) return;
        try { startListening(); } catch (e) {}
      }, wait);
    };
    try { r.start(); ST.rec = r; ST.listening = true; }
    catch (e) { ST.listening = false; ST.rec = null; }
  }

  function stopListening() {
    ST.tok = (ST.tok || 0) + 1;
    ST.want = false; ST.listening = false; ST.tmp = "";
    try { if (NAT.active && window.P2PSpeechCaptions) window.P2PSpeechCaptions.stop(); } catch (e) {}
    NAT.active = false;
    try { if (ST.rec) { ST.rec.onend = null; ST.rec.onerror = null; ST.rec.onresult = null; ST.rec.stop(); } } catch (e) {}
    ST.rec = null;
  }

  function sendCaption(text) {
    text = String(text || "").trim(); if (!text) return;
    var pkt = { t: "live-cap", from: profile().id || "", name: myName(), text: text,
      src: scriptLang(text) || "", ts: Date.now() };
    try { if (window.__p2pBroadcast) window.__p2pBroadcast(pkt); } catch (e) {}
    try { RT.publish(pkt); } catch (e) {}
  }

  function manualSend() {
    var inp = $("trManual"); if (!inp) return;
    var raw = (inp.value || "").trim(); if (!raw) return;
    inp.value = "";
    addLine("Sen", raw, "", scriptLang(raw) || guessLang(raw), "text");
    sendCaption(raw);
  }

  function onCaption(rid, d) {
    if (!d || !d.text) return;
    if (!callVisible() || !ST.on) return;
    css(); inject();
    var txt = String(d.text || "").trim(); if (!txt) return;
    var myId = ""; try { myId = (profile() || {}).id || ""; } catch (e) {}
    if (myId && rid && rid === myId) return;
    ST.seen = ST.seen || {};
    var sk = String(rid || "") + "|" + txt.toLowerCase();
    var sv = ST.seen[sk];
    if (sv && (Date.now() - sv) < 8000) return;
    ST.seen[sk] = Date.now();
    if (Object.keys(ST.seen).length > 200) ST.seen = {};
    var to = myLang();
    var who = d.name || "Katılımcı";
    var sc = scriptLang(txt);
    if (sc && sc === to) { addLine(who, txt, "", sc, "voice"); return; }
    var handle = function (res) {
      if (!ST.on) return;
      if ((!res || res.failed) && !handle.retried) {
        handle.retried = true;
        setTimeout(function () { trAuto(txt, to).then(handle).catch(function () { handle({ failed: true }); }); }, 600);
        return;
      }
      if (!res || res.failed) { addLine(who, txt, "⚠ çevrilemedi", sc || d.src || guessLang(txt), "voice"); place(); return; }
      if (res.same || (res.src && res.src === to)) { addLine(who, txt, "", res.src || sc || guessLang(txt), "voice"); place(); return; }
      var dst = (res.text && res.text.trim() !== txt) ? res.text : "";
      addLine(who, txt, dst, res.src || sc || guessLang(txt), "voice");
      if (dst && ST.speak) speak(dst, to);
      place();
    };
    trAuto(txt, to).then(handle).catch(function () { handle({ failed: true }); });
  }

  /* Sesli okuma: önce cihaz TTS, yoksa Google Translate TTS */
  function speak(text, lang2) {
    if (!text) return;
    var l = lang2 || myLang();
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      try {
        var u = new SpeechSynthesisUtterance(text);
        u.lang = LOC[l] || "tr-TR"; u.rate = 1; u.pitch = 1;
        window.speechSynthesis.speak(u);
        return;
      } catch (e) {}
    }
    try {
      var url = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" + encodeURIComponent(l) + "&q=" + encodeURIComponent(String(text).slice(0, 190));
      var au = new Audio(url);
      var p = au.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  /* ---- Supabase Realtime yedek kanali: canli altyazi P2P kopunca da gitsin ---- */
  var RT = (function () {
    var ch = null, chs = [], sid = "", tx = {}, seen = {};
    function client() { try { return (window.P2PCloud && window.P2PCloud.client && window.P2PCloud.client()) || null; } catch (e) { return null; } }
    function myId() { try { return (profile() || {}).id || ""; } catch (e) { return ""; } }
    function myIds() {
      var out = [], id = myId(); if (id) out.push(id);
      try { ["__p2pProfileId", "__p2pUid", "__p2pMeId", "__p2pMyPeerId"].forEach(function (k) { var v = window[k]; if (typeof v === "string" && v && out.indexOf(v) < 0) out.push(v); }); } catch (e) {}
      try { var p = profile() || {}; ["uid", "user_id", "userId", "profileId", "peerId"].forEach(function (k) { var v = p[k]; if (v && out.indexOf(String(v)) < 0) out.push(String(v)); }); } catch (e) {}
      return out;
    }
    function key(p) { p = p || {}; return (p.from || "") + "|" + (p.ts || "") + "|" + (p.text || ""); }
    function mark(p) { try { var k = key(p); seen[k] = Date.now(); var ks = Object.keys(seen); if (ks.length > 300) { for (var i = 0; i < ks.length; i++) if (Date.now() - seen[ks[i]] > 120000) delete seen[ks[i]]; } } catch (e) {} }
    function was(p) { var v = seen[key(p)]; return !!(v && (Date.now() - v) < 120000); }
    function peers() {
      var out = [];
      try {
        var v = window.__p2pCallPeers;
        if (typeof v === "function") v = v();
        if (Array.isArray(v)) for (var i = 0; i < v.length; i++) { var x = v[i]; var id = typeof x === "string" ? x : (x && (x.id || x.uid || x.peer || x.peerId)) || ""; if (id) out.push(String(id)); }
        else if (v && typeof v === "object") out = out.concat(Object.keys(v));
      } catch (e) {}
      try { var ac = window.__p2pActiveChat; if (typeof ac === "function") ac = ac(); if (typeof ac === "string" && ac && ac.indexOf("g:") !== 0) out.push(ac); } catch (e) {}
      var u = []; for (var j = 0; j < out.length; j++) if (out[j] && out[j] !== myId() && u.indexOf(out[j]) < 0) u.push(out[j]);
      return u;
    }
    function ensure() {
      var c = client(), ids = myIds(); if (!c || !ids.length) return;
      var sg = ids.join(",");
      if (sid === sg && chs.length) return;
      try { chs.forEach(function (x) { try { c.removeChannel(x); } catch (e) {} }); } catch (e) {}
      try { if (ch) c.removeChannel(ch); } catch (e) {}
      ch = null; chs = []; sid = sg;
      ids.forEach(function (id) {
        try {
          var cc = c.channel("trcap:" + id, { config: { broadcast: { self: false } } });
          cc.on("broadcast", { event: "cap" }, function (msg) {
            var p = (msg && msg.payload) || {}; if (!p.text) return;
            if (p.from && myIds().indexOf(p.from) >= 0) return;
            if (was(p)) return;
            mark(p);
            try { onCaption(p.from || "", p); } catch (e) {}
          });
          cc.subscribe();
          chs.push(cc);
        } catch (e) {}
      });
    }
    function aliases(pid) {
      var out = [pid];
      try {
        var cs = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {};
        var keys = ["profileId", "profile_id", "uid", "peerId"];
        var c0 = cs[pid] || {};
        keys.forEach(function (k) { var v = c0[k]; if (v && out.indexOf(String(v)) < 0) out.push(String(v)); });
        for (var k2 in cs) { var x = cs[k2]; if (!x) continue; if (String(x.peerId || x.id || "") === pid || String(k2) === pid) keys.forEach(function (kk) { if (x[kk] && out.indexOf(String(x[kk])) < 0) out.push(String(x[kk])); }); }
      } catch (e) {}
      return out;
    }
    function sendTo(c, pid, pkt) {
      var e = tx[pid];
      if (!e) { e = tx[pid] = { ch: null, on: false }; }
      if (e.ch && e.on) { try { e.ch.send({ type: "broadcast", event: "cap", payload: pkt }); } catch (err) {} return; }
      if (!e.ch) { try { e.ch = c.channel("trcap:" + pid, { config: { broadcast: { self: false } } }); } catch (err) { return; } }
      if (e.ch) { try { e.ch.subscribe(function (st) { if (st === "SUBSCRIBED") { e.on = true; try { e.ch.send({ type: "broadcast", event: "cap", payload: pkt }); } catch (err) {} } else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") { e.on = false; } }); } catch (err) {} }
    }
    function publish(pkt) {
      if (!pkt || !pkt.text) return;
      ensure();
      var c = client(); if (!c) return;
      var ps = peers(), tgs = [];
      for (var i = 0; i < ps.length; i++) { var al = aliases(ps[i]); for (var j = 0; j < al.length; j++) if (tgs.indexOf(al[j]) < 0) tgs.push(al[j]); }
      var mine = myIds();
      for (var k = 0; k < tgs.length; k++) if (mine.indexOf(tgs[k]) < 0) sendTo(c, tgs[k], pkt);
    }
    try { setInterval(ensure, 4000); } catch (e) {}
    return { ensure: ensure, publish: publish, mark: mark, was: was, peers: peers };
  })();

  var prev = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prev === "function") { try { prev(t, rid, d); } catch (e) {} }
    if (t === "live-cap") { try { RT.mark(d); } catch (e) {} onCaption(rid, d); }
  };

  window.P2PTranslate = {
    inject: inject, onCaption: onCaption, translate: trAuto, speak: speak, LANGS: ROT,
    state: ST, pickLang: function () {}, pickMyLang: function () {}, myLang: myLang,
    startListening: startListening, stopListening: stopListening, toggle: toggle
  };

  var wasVisible = false;
  function watch() {
    try {
      css();
      var ov = $("callOverlay");
      var vis = !!(ov && !ov.classList.contains("hidden"));
      if (vis) {
        if (!$("trToggle")) inject();
        if (!wasVisible) { ST.lines = []; ST.note = ""; ST.tmp = ""; ST.buf = ""; ST.sig = ""; ST.langIdx = Math.max(0, ROT.indexOf(myLang())); ST.lastOk = Date.now(); ST.lastTry = 0; }
        if (ST.on) {
          if (!ST.want || (!NAT.active && !ST.listening && !ST.rec && (Date.now() - (ST.lastTry || 0)) > 3000)) startListening();
        } else if (ST.want) { stopListening(); }
        paint(); place();
      } else if (wasVisible) {
        stopListening(); ST.lines = []; ST.tmp = ""; ST.note = ""; ST.buf = ""; ST.sig = ""; try { clearTimeout(ST.flushTm); } catch (e) {}
      }
      wasVisible = vis;
    } catch (e) {}
  }
  setInterval(watch, 700);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
  else watch();
})();

/* ---- sohbet içi çeviri (ceviri.js ile birleşik) ---- */
/* ==========================================================
   Modül: Sohbet içi otomatik canlı çeviri (birebir + grup)
   - Başlıktaki 🌐 düğmesi: kapalı gri, açık yeşil
   - Şeffaf, akan çeviri alanı (yazma kutusunun üstünde)
   - Metin mesajı, sesli mesaj ve kayıt sırasında canlı çeviri
   - Dil otomatik algılanır; profil diline çevrilir
   - Aynı dil ise çeviri yapılmaz
   ========================================================== */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LANGS = ["tr", "en", "ru", "de", "zh"];
  var NAME = { tr: "Türkçe", en: "English", ru: "Русский", de: "Deutsch", zh: "中文" };
  var LOC = { tr: "tr-TR", en: "en-US", ru: "ru-RU", de: "de-DE", zh: "zh-CN" };
  var cache = {};
  var voiceMap = {};
  var processed = {};
  var lastCid = "";
  var lines = [];
  var on = false;
  try { on = localStorage.getItem("p2p_chat_tr_on") === "1"; } catch (e) {}
  var HIST_KEY = "p2p_chat_tr_hist_v1";
  var DEL_KEY = "p2p_chat_tr_del_v1";
  var deleted = {};
  try { var dj = JSON.parse(localStorage.getItem(DEL_KEY) || "{}"); if (dj && typeof dj === "object") deleted = dj; } catch (e) {}
  function saveDel() { try { var ks = Object.keys(deleted); if (ks.length > 800) { ks.sort(function (a, b) { return deleted[a] - deleted[b]; }); for (var i = 0; i < ks.length - 600; i++) delete deleted[ks[i]]; } localStorage.setItem(DEL_KEY, JSON.stringify(deleted)); } catch (e) {} }
  function h32(s) { var h = 5381; s = String(s || ""); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function lineKey(cid, who, src) { return h32(String(who || "") + "\u0001" + String(src || "")); }
  function lineKeyCid(cid, who, src) { return String(cid || "") + "|" + h32(String(who || "") + "\u0001" + String(src || "")); }
  function isDeleted(cid, who, src) { try { return !!(deleted[lineKey(cid, who, src)] || deleted[lineKeyCid(cid, who, src)]); } catch (e) { return false; } }
  function markDeleted(cid, who, src) { try { var t = Date.now(); deleted[lineKey(cid, who, src)] = t; deleted[lineKeyCid(cid, who, src)] = t; } catch (e) {} }
  function saveHist() { try { localStorage.setItem(HIST_KEY, JSON.stringify(lines.slice(-200))); } catch (e) {} }
  function loadHist() { try { var a = JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); if (Array.isArray(a)) lines = a.filter(function (l) { return l && l.srcText; }).slice(-200); } catch (e) {} }
  function markAllVisible() {
    try {
      var cid = activeCid();
      var rows = document.querySelectorAll("#messages .msg-row");
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var tx = r.querySelector(".txt");
        var txt = tx ? String(tx.innerText || tx.textContent || "").trim() : "";
        if (!txt) continue;
        markDeleted(cid, whoOf(r, r.classList.contains("me")), txt);
      }
    } catch (e) {}
  }
  function clearHist() {
    try {
      var cid = activeCid();
      for (var i = 0; i < lines.length; i++) markDeleted(lines[i].cid || cid, lines[i].who, lines[i].srcText);
      markAllVisible();
      saveDel();
    } catch (e) {}
    lines = []; saveHist(); render(true);
  }
  function deleteLine(idx) {
    var ln = lines[idx]; if (!ln) return;
    markDeleted(ln.cid || activeCid(), ln.who, ln.srcText);
    saveDel();
    lines.splice(idx, 1); saveHist(); render();
  }
  function closeLineMenu() { var m = $("trLineMenu"); if (m) try { m.remove(); } catch (e) {} }
  function openLineMenu(idx, x, y) {
    closeLineMenu();
    var ln = lines[idx]; if (!ln) return;
    var m = document.createElement("div"); m.id = "trLineMenu"; m.className = "tr-line-menu";
    m.innerHTML = '<button type="button" data-tlm="like">' + (ln.liked ? "💔 Beğeniyi kaldır" : "👍 Beğen") + '</button>' +
                  '<button type="button" data-tlm="share">📤 Paylaş</button>' +
                  '<button type="button" data-tlm="del">🗑 Sil</button>';
    m.style.left = Math.max(8, Math.min((window.innerWidth || 360) - 190, x || 12)) + "px";
    m.style.top = Math.max(8, Math.min((window.innerHeight || 640) - 160, y || 80)) + "px";
    document.body.appendChild(m);
    m.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest("button[data-tlm]") : null; if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      var a = b.getAttribute("data-tlm"); closeLineMenu();
      if (a === "like") { ln.liked = !ln.liked; saveHist(); render(); }
      else if (a === "share") {
        var txt = (ln.who ? ln.who + ": " : "") + (ln.srcText || "") + (ln.dstText ? "\n→ " + ln.dstText : "");
        try { if (navigator.share) navigator.share({ text: txt }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) {}
      }
      else if (a === "del") { deleteLine(idx); }
    });
    if (!window.__trLineDocClose) {
      window.__trLineDocClose = true;
      document.addEventListener("pointerdown", function (ev) {
        try { var mm = $("trLineMenu"); if (!mm) return; if (ev.target.closest && ev.target.closest("#trLineMenu")) return; mm.remove(); } catch (e) {}
      }, true);
    }
  }
  function histText() {
    var out = "Metodis Chat \u2014 \u00c7eviri Ge\u00e7mi\u015fi\n" + new Date().toLocaleString() + "\n\n";
    lines.forEach(function (l) {
      var d = new Date(l.ts || Date.now());
      var ts = d.toLocaleDateString() + " " + String(d.toTimeString().slice(0, 5));
      out += "[" + ts + "] " + (l.who || "") + "\n" + (l.srcText || "") + "\n";
      if (l.dstText) out += "\u2192 " + l.dstText + "\n";
      out += "\n";
    });
    return out;
  }
  function saveHistTxt() {
    var txt = histText();
    var name = "ceviri_gecmisi_" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".txt";
    var blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    function done(ok) { try { if (typeof window.toast === "function") window.toast(ok ? "\u00c7eviri ge\u00e7mi\u015fi kaydedildi" : "Kaydedilemedi", ok ? "ok" : "err"); } catch (e) {} }
    function webSave() {
      try {
        var u = URL.createObjectURL(blob);
        var a = document.createElement("a"); a.href = u; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 4000);
        done(true);
      } catch (e) { done(false); }
    }
    try {
      var Cap = window.Capacitor;
      if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) {
        var D = Cap.Plugins && Cap.Plugins.Downloader;
        if (D && typeof D.saveBase64As === "function") {
          var fr0 = new FileReader();
          fr0.onload = function () {
            var b64 = String(fr0.result || "").split(",")[1] || "";
            Promise.resolve(D.saveBase64As({ data: b64, name: name })).then(function (r) { if (r && r.cancelled) return; done(true); }).catch(function () { done(false); });
          };
          fr0.onerror = function () { done(false); };
          fr0.readAsDataURL(blob);
          return;
        }
        if (D && typeof D.saveBase64 === "function") {
          var fr = new FileReader();
          fr.onload = function () {
            var b64 = String(fr.result || "").split(",")[1] || "";
            Promise.resolve(D.saveBase64({ data: b64, name: name })).then(function () { done(true); }).catch(function () { webSave(); });
          };
          fr.onerror = function () { webSave(); };
          fr.readAsDataURL(blob);
          return;
        }
      }
    } catch (e) {}
    webSave();
  }
  loadHist();
  var recTxt = "", recActive = false, rec = null, recWant = false, pendingVoiceTxt = "";

  function myLang() {
    try {
      try {
        var pj = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {};
        var pl = String(pj.lang || pj.profLang || pj.language || pj.dil || "").slice(0, 2).toLowerCase();
        if (pl && LANGS.indexOf(pl) > -1) return pl;
      } catch (e) {}
      var s0 = String(localStorage.getItem("p2p_lang") || "").slice(0, 2).toLowerCase();
      if (LANGS.indexOf(s0) > -1) return s0;
    } catch (e) {}
    try {
      if (window.I18N && typeof I18N.getLang === "function") {
        var l = String(I18N.getLang() || "").slice(0, 2).toLowerCase();
        if (LANGS.indexOf(l) > -1) return l;
      }
    } catch (e) {}
    try {
      var m = localStorage.getItem("p2p_tr_mylang");
      if (m) { m = String(JSON.parse(m)).slice(0, 2).toLowerCase(); if (LANGS.indexOf(m) > -1) return m; }
    } catch (e) {}
    var n = String(navigator.language || "tr").slice(0, 2).toLowerCase();
    return LANGS.indexOf(n) > -1 ? n : "tr";
  }

  function guessLang(t) {
    if (/[\u4e00-\u9fff]/.test(t)) return "zh";
    if (/[\u0400-\u04ff]/.test(t)) return "ru";
    if (/[ğışçöüĞİŞÇÖÜ]/.test(t)) return "tr";
    var s = " " + t.toLowerCase() + " ";
    if (/\b(merhaba|nasıl|neden|bugün|evet|hayır|tamam|için|bir|sen|ben|ne|çok)\b/.test(s)) return "tr";
    if (/\b(der|die|das|und|ich|du|nicht|heute|hallo|danke|ja|nein|ist|mit)\b/.test(s)) return "de";
    if (/\b(the|and|you|are|hello|how|what|today|yes|no|thanks|this|with)\b/.test(s)) return "en";
    return "en";
  }

  function tr(text, to) { return window.__P2PTr.translate(text, to); }
  function guessLang(t) { return window.__P2PTr.guess(t); }

  /* ---------- stil ---------- */
  function css() {
    if ($("ceviriCss")) return;
    var st = document.createElement("style");
    st.id = "ceviriCss";
    st.textContent =
      "#chatView{position:relative}" +
      "#trFlow{position:absolute;left:0;right:0;bottom:64px;z-index:6;padding:10px 12px 12px;display:none;flex-direction:column;gap:6px;justify-content:flex-end;pointer-events:auto;max-height:52%;overflow:hidden;touch-action:pan-y;" +
        "background:rgba(11,18,32,.97);border:1px solid rgba(34,197,94,.32);border-radius:12px;box-shadow:0 8px 26px rgba(0,0,0,.55);text-shadow:none}" +
      "#trFlow.on{display:flex}" +
      ".tr-fl-lbl{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:11px;color:#22c55e;background:rgba(34,197,94,.08);border:1px solid rgba(34,197,94,.28);border-radius:20px;padding:3px 10px;margin-bottom:2px}" +
      ".tr-fl-line{border-left:2px solid #22c55e;padding:2px 0 2px 9px}" +
      ".tr-fl-who{font-size:10.5px;color:#22c55e;margin-bottom:1px}" +
      ".tr-fl-src{font-size:12px;color:#93a7c4;line-height:1.35}" +
      ".tr-fl-dst{font-size:14px;color:#f4f7fc;line-height:1.38;font-weight:500}" +
      "@keyframes trIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
      ".tr-gbtn{color:#7f93b0}" +
      ".tr-gbtn.on{color:#22c55e;background:rgba(34,197,94,.15);border-color:rgba(34,197,94,.55);box-shadow:0 0 0 3px rgba(34,197,94,.12)}" +
      ".tr-fl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}" +
      ".tr-fl-menu-btn{background:transparent;border:0;color:#9fb0c8;font-size:20px;line-height:1;padding:2px 8px;border-radius:8px;cursor:pointer;pointer-events:auto}" +
      ".tr-fl-menu-btn:hover{background:rgba(255,255,255,.08);color:#e6edf7}" +
      ".tr-fl-menu{position:absolute;top:8px;right:8px;z-index:9;background:#101a2a;border:1px solid #2b3b57;border-radius:10px;padding:4px;display:none;flex-direction:column;min-width:190px;box-shadow:0 8px 24px rgba(0,0,0,.55)}" +
      ".tr-fl-menu.on{display:flex}" +
      ".tr-fl-menu button{background:transparent;border:0;color:#e6edf7;text-align:left;padding:9px 12px;font-size:13px;border-radius:8px;cursor:pointer;white-space:nowrap}" +
      ".tr-fl-menu button:hover{background:rgba(255,255,255,.08)}" +
      ".tr-fl-list{display:flex;flex-direction:column;gap:6px;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;min-height:0;flex:1 1 auto;padding-right:4px;scrollbar-width:thin;scrollbar-color:#2f8f5b rgba(255,255,255,.06)}" +
      ".tr-fl-list::-webkit-scrollbar{width:7px}" +
      ".tr-fl-list::-webkit-scrollbar-thumb{background:#2f8f5b;border-radius:6px}" +
      ".tr-fl-list::-webkit-scrollbar-track{background:rgba(255,255,255,.06)}" +
      ".tr-fl-liked{border-left-color:#fbbf24}" +
      ".tr-fl-liked .tr-fl-dst{color:#fde68a}" +
      ".tr-line-menu{position:fixed;z-index:99999;display:flex;flex-direction:column;min-width:170px;background:#101a2a;border:1px solid #2b3b57;border-radius:10px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,.55)}" +
      ".tr-line-menu button{background:transparent;border:0;color:#e6edf7;text-align:left;padding:9px 12px;font-size:13px;border-radius:8px;cursor:pointer;white-space:nowrap}" +
      ".tr-line-menu button:hover{background:rgba(255,255,255,.08)}";
    document.head.appendChild(st);
  }

  /* ---------- başlık düğmesi + alan ---------- */
  function ensureBtn() {
    var tools = document.querySelector(".chat-tools");
    if (!tools) return;
    var b = $("chatTrBtn");
    if (!b) {
      b = document.createElement("button");
      b.id = "chatTrBtn"; b.className = "icon-btn tr-gbtn"; b.type = "button";
      b.title = "Canlı çeviri"; b.setAttribute("aria-label", "Canlı çeviri");
      b.textContent = "🌐";
      var menu = tools.querySelector("#chatMenuBtn");
      tools.insertBefore(b, menu || null);
      b.onclick = function () { toggle(); };
    }
    b.classList.toggle("on", !!on);
    b.title = on ? "Canlı çeviri açık" : "Canlı çeviri kapalı";
  }

  function ensureFlow() {
    var view = $("chatView"); if (!view) return null;
    var f = $("trFlow");
    if (!f) {
      f = document.createElement("div");
      f.id = "trFlow";
      view.appendChild(f);
    }
    if (!f.querySelector("#trFlowList")) {
      f.innerHTML =
        '<div class="tr-fl-head"><div class="tr-fl-lbl" id="trFlowLbl">Canlı çeviri</div>' +
        '<button type="button" class="tr-fl-menu-btn" id="trFlowMenuBtn" title="Seçenekler" aria-label="Seçenekler">⋮</button></div>' +
        '<div class="tr-fl-menu" id="trFlowMenu">' +
          '<button type="button" data-trm="bottom">⬇ En sona git</button>' +
          '<button type="button" data-trm="save">💾 TXT olarak kaydet</button>' +
          '<button type="button" data-trm="clear">🗑 Geçmişi temizle</button>' +
        '</div>' +
        '<div class="tr-fl-list" id="trFlowList"></div>';
      var mb = f.querySelector("#trFlowMenuBtn");
      var mn = f.querySelector("#trFlowMenu");
      if (mb && mn) mb.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); mn.classList.toggle("on"); });
      if (mn) mn.addEventListener("click", function (ev) {
        var bt = ev.target.closest ? ev.target.closest("button[data-trm]") : null;
        if (!bt) return;
        ev.preventDefault(); ev.stopPropagation();
        var a = bt.getAttribute("data-trm");
        mn.classList.remove("on");
        if (a === "bottom") { var ls = $("trFlowList"); if (ls) ls.scrollTop = ls.scrollHeight; }
        else if (a === "save") saveHistTxt();
        else if (a === "clear") clearHist();
      });
      if (!window.__trFlowDocClose) {
        window.__trFlowDocClose = true;
        document.addEventListener("click", function (ev) {
          try {
            var m = $("trFlowMenu");
            if (!m || !m.classList.contains("on")) return;
            if (ev.target.closest && (ev.target.closest("#trFlowMenu") || ev.target.closest("#trFlowMenuBtn"))) return;
            m.classList.remove("on");
          } catch (e) {}
        }, true);
      }
    }
    (function () {
      var listEl = f.querySelector("#trFlowList"); if (!listEl || listEl.__lpBound) return; listEl.__lpBound = true;
      var lp = null, sx = 0, sy = 0;
      listEl.addEventListener("pointerdown", function (ev) {
        var line = ev.target.closest ? ev.target.closest(".tr-fl-line") : null; if (!line) return;
        if (ev.pointerType === "mouse" && ev.button !== 0) return;
        sx = ev.clientX; sy = ev.clientY; var idx = parseInt(line.getAttribute("data-i"), 10);
        if (lp) clearTimeout(lp);
        lp = setTimeout(function () { lp = null; try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {} openLineMenu(idx, sx - 30, sy - 70); }, 520);
      });
      listEl.addEventListener("pointermove", function (ev) { if (lp && (Math.abs(ev.clientX - sx) > 12 || Math.abs(ev.clientY - sy) > 12)) { clearTimeout(lp); lp = null; } });
      listEl.addEventListener("pointerup", function () { if (lp) { clearTimeout(lp); lp = null; } });
      listEl.addEventListener("pointercancel", function () { if (lp) { clearTimeout(lp); lp = null; } });
      listEl.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    })();
    return f;
  }

  function place() {
    var view = $("chatView"), f = $("trFlow");
    if (!view || !f) return;
    var cmp = view.querySelector(".composer");
    if (!cmp) return;
    var vr = view.getBoundingClientRect(), cr = cmp.getBoundingClientRect();
    var bottom = Math.round(vr.bottom - cr.top + 4);
    if (bottom < 0) bottom = 0;
    f.style.bottom = bottom + "px";
  }

  function render(forceBottom) {
    var f = ensureFlow(); if (!f) return;
    if (!on) { f.classList.remove("on"); return; }
    var lbl = $("trFlowLbl"), list = $("trFlowList");
    if (!lbl || !list) return;
    var srcL = lines.length ? lines[lines.length - 1].srcLang : "";
    lbl.textContent = "Canlı çeviri" + (srcL ? " · " + (NAME[srcL] || srcL) + " → " + (NAME[myLang()] || myLang()) : "");
    var prevTop = list.scrollTop;
    var nearBottom = (list.scrollHeight - prevTop - list.clientHeight) < 80;
    list.innerHTML = "";
    lines.forEach(function (ln, idx) {
      var d = document.createElement("div"); d.className = "tr-fl-line" + (ln.liked ? " tr-fl-liked" : ""); d.setAttribute("data-i", String(idx));
      var w = document.createElement("div"); w.className = "tr-fl-who"; w.textContent = ln.who || "";
      var s = document.createElement("div"); s.className = "tr-fl-src"; s.textContent = ln.srcText || "";
      var t = document.createElement("div"); t.className = "tr-fl-dst"; t.textContent = ln.dstText || "";
      d.appendChild(w); d.appendChild(s); d.appendChild(t);
      list.appendChild(d);
    });
    f.classList.add("on");
    place();
    if (forceBottom || nearBottom) list.scrollTop = list.scrollHeight;
  }

  function addLine(who, srcText, dstText, srcLang, kind) {
    if (!srcText) return;
    if (dstText && srcText.trim() === dstText.trim()) return;
    var cid = activeCid();
    if (isDeleted(cid, who, srcText)) return;
    var lastL = lines[lines.length - 1];
    if (lastL && lastL.srcText === srcText && lastL.who === who && (lastL.dstText || "") === (dstText || "")) return;
    lines.push({ who: who, srcText: srcText, dstText: dstText, srcLang: srcLang || guessLang(srcText), kind: kind || "text", ts: Date.now(), cid: cid });
    if (lines.length > 200) lines = lines.slice(-200);
    saveHist();
    render();
  }

  function toggle() {
    on = !on;
    try { localStorage.setItem("p2p_chat_tr_on", on ? "1" : "0"); } catch (e) {}
    ensureBtn();
    if (on) {
      css();
      var f = ensureFlow(); if (f) { f.classList.add("on"); }
      lastCid = ""; processed = {};
      scan();
      render(true);
      place();
    } else {
      var f2 = $("trFlow"); if (f2) f2.classList.remove("on");
      stopRec();
    }
  }

  /* ---------- mesaj çevirisi ---------- */
  function activeCid() {
    try { if (typeof window.__p2pActiveChat === "function") { var c = window.__p2pActiveChat(); if (c) return String(c); } } catch (e) {}
    var n = $("chatName"); return n ? (n.textContent || "") : "";
  }

  function whoOf(row, me) {
    if (me) return "Sen";
    var s = row.querySelector(".sender");
    if (s && s.textContent) return s.textContent.trim();
    return "Karşı taraf";
  }

  function showText(row, mid, txt, me) {
    var to = myLang();
    var who = whoOf(row, me);
    tr(txt, to).then(function (res) {
      if (!res) { addLine(who, txt, "", guessLang(txt), "text"); return; }
      if (res.failed || !res.text) { addLine(who, txt, "", res.src || guessLang(txt), "text"); return; }
      if (res.same || res.src === to) return;        // aynı dil: çeviri yok
      if (res.text.trim() === txt.trim()) return;
      addLine(who, txt, res.text, res.src, "text");
    });
  }

  function showVoice(row, mid, transcript, me) {
    var to = myLang();
    var who = whoOf(row, me);
    tr(transcript, to).then(function (res) {
      if (!res) { addLine(who + " · 🎙 sesli mesaj", transcript, "", guessLang(transcript), "voice"); return; }
      if (res.failed || !res.text) { addLine(who + " · 🎙 sesli mesaj", transcript, "", res.src || guessLang(transcript), "voice"); return; }
      if (res.same || res.src === to) return;
      addLine(who + " · 🎙 sesli mesaj", transcript, res.text, res.src, "voice");
    });
  }

  function handleRow(row) {
    var mid = row.getAttribute("data-mid") || "";
    var txtEl = row.querySelector(".txt");
    var txt = txtEl ? String(txtEl.innerText || txtEl.textContent || "").trim() : "";
    var audioEl = row.querySelector("audio");
    var fname = row.querySelector(".file-name");
    var isVoice = !!audioEl || (!!fname && /^ses-/i.test(String(fname.textContent || "")));
    var me = row.classList.contains("me");
    if (!mid) mid = "row:" + (txt || (fname ? fname.textContent : "")).slice(0, 40);
    var sig = txt ? ("t:" + txt) : (isVoice ? ("v:" + (voiceMap[mid] || "")) : "");
    if (!sig) return;
    if (processed[mid] === sig) return;
    processed[mid] = sig;
    if (txt) { showText(row, mid, txt, me); return; }
    if (isVoice) {
      if (!voiceMap[mid] && me && pendingVoiceTxt) {
        voiceMap[mid] = pendingVoiceTxt;
        sendVtr(mid, pendingVoiceTxt);
        pendingVoiceTxt = "";
      }
      if (voiceMap[mid]) showVoice(row, mid, voiceMap[mid], me);
    }
  }

  function scan() {
    if (!on) return;
    var box = $("messages"); if (!box) return;
    var cid = activeCid();
    if (cid !== lastCid) { lastCid = cid; processed = {}; render(true); }
    var rows = box.querySelectorAll(".msg-row");
    for (var i = 0; i < rows.length; i++) handleRow(rows[i]);
  }

  function sendVtr(mid, text) {
    try {
      var cid = activeCid();
      if (!cid || cid.indexOf("g:") === 0) return;
      if (typeof window.__p2pSendTo === "function") {
        window.__p2pSendTo(cid, { t: "vtr", mid: mid, text: text, src: myLang(), ts: Date.now() });
      }
    } catch (e) {}
  }

  /* ---------- kayıt sırasında canlı yazıya çevirme ---------- */
  function startRec() {
    if (!on || rec) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    recTxt = "";
    recWant = true;
    try {
      var r = new SR();
      r.lang = locOf(recLang()); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
      r.onresult = function (ev) {
        var interim = "", fin = "";
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          if (res.isFinal) fin += res[0].transcript; else interim += res[0].transcript;
        }
        if (fin.trim()) { recTxt = (recTxt + " " + fin.trim()).trim(); }
        var live = recTxt;
        if (live && fin.trim()) {
          var to = myLang();
          tr(live, to).then(function (res) {
            if (res && res.src !== to && res.text && res.text.trim() !== live.trim()) {
              addLine("🎙 Kaydediliyor · canlı", live, res.text, res.src, "live");
            }
          });
        }
      };
      r.onerror = function () {};
      r.onend = function () { if (recWant) { try { r.start(); } catch (e) {} } };
      r.start(); rec = r;
    } catch (e) { rec = null; }
  }
  function stopRec() {
    recWant = false;
    try { if (rec) rec.stop(); } catch (e) {}
    rec = null;
  }

  /* ---------- gelen sesli mesaj yazısı (vtr paketi) ---------- */
  try {
    var prevExt = window.P2PExt;
    window.P2PExt = function (t, rid, d) {
      if (typeof prevExt === "function") { try { prevExt(t, rid, d); } catch (e) {} }
      if (t === "vtr" && d && d.text) {
        var mid = d.mid || ("v:" + (d.ts || Date.now()));
        voiceMap[mid] = d.text;
        if (on) {
          var rows = document.querySelectorAll('#messages .msg-row');
          for (var i = 0; i < rows.length; i++) {
            if (rows[i].getAttribute("data-mid") === mid) { processed[mid] = ""; handleRow(rows[i]); break; }
          }
        }
      }
    };
  } catch (e) {}

  /* ---------- döngü ---------- */
  var recBtnWas = false;
  function tick() {
    css();
    ensureBtn();
    if (on) {
      ensureFlow();
      place();
      var rb = $("recWifiBtn");
      var isRec = !!(rb && rb.classList.contains("rec-on"));
      if (isRec && !recBtnWas) { recActive = true; startRec(); }
      else if (!isRec && recBtnWas) {
        recActive = false; stopRec();
        if (recTxt && recTxt.trim()) pendingVoiceTxt = recTxt.trim();
      }
      recBtnWas = isRec;
      scan();
    }
  }

  function boot() {
    css();
    try {
      var mo = new MutationObserver(function () { if (on) { try { scan(); } catch (e) {} } });
      var box = $("messages"); if (box) mo.observe(box, { childList: true, subtree: true });
      var cv = $("chatView"); if (cv) mo.observe(cv, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
    window.addEventListener("resize", place);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", place);
    var mi = $("msgInput");
    if (mi) { mi.addEventListener("focus", function () { setTimeout(place, 120); }); mi.addEventListener("input", place); }
    setInterval(tick, 300);
    tick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.P2PCeviri = { toggle: toggle, isOn: function () { return on; }, translate: tr, myLang: myLang, addLine: addLine };
})();

/* ===== T5: ceviri ekrani belirgin + arka plan karartma ===== */
(function(){
  var RE=/(^|[^a-z])(tr|trans|translate|translation|lang|ceviri|dil)[A-Za-z0-9_-]*(sheet|panel|modal|drawer|box|screen|wrap|menu|pop|root|layer|overlay)|(sheet|panel|modal|drawer|box|wrap|menu|pop|layer|overlay)[A-Za-z0-9_-]*(tr|trans|translate|lang|ceviri|dil)([^a-z]|$)/i;
  function st(){ if(document.getElementById("t5TrCss")) return; var s=document.createElement("style"); s.id="t5TrCss";
    s.textContent="#p2pTrBack{position:fixed;inset:0;background:rgba(3,6,12,.74);z-index:8000}"+
      ".t5-tr-solid{background:#131c2e!important;opacity:1!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:0 -12px 34px rgba(0,0,0,.6)!important;border-top:1px solid #2b3b57!important}";
    document.head.appendChild(s); }
  function scan(){
    try{
      st();
      var best=null, els=document.querySelectorAll("body *");
      for(var i=0;i<els.length;i++){
        var e=els[i]; if(e.id==="p2pTrBack") continue;
        var tag=(e.id||"")+" "+((typeof e.className==="string")?e.className:"");
        if(!RE.test(tag)) continue;
        var cs=getComputedStyle(e);
        if(cs.position!=="fixed" && cs.position!=="absolute") continue;
        if(cs.display==="none"||cs.visibility==="hidden"||parseFloat(cs.opacity)===0) continue;
        var r=e.getBoundingClientRect();
        if(r.height<110||r.width<window.innerWidth*0.55) continue;
        if(r.top<window.innerHeight*0.3) continue;
        best=e;
      }
      var back=document.getElementById("p2pTrBack");
      if(best){
        best.classList.add("t5-tr-solid");
        var zi=parseInt(getComputedStyle(best).zIndex,10); if(isNaN(zi)) zi=8001;
        if(!back){ back=document.createElement("div"); back.id="p2pTrBack"; back.addEventListener("click",function(ev){ ev.stopPropagation(); }); document.body.appendChild(back); }
        back.style.zIndex=Math.max(1,zi-1); back.style.display="block";
      } else if(back){ back.style.display="none"; }
    }catch(e){}
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", scan); else scan();
  setInterval(scan, 350);
})();

/* ---- t6: ceviri ekrani belirgin, alt sohbet karartilmis ---- */
(function () {
  if (window.__trT6) return; window.__trT6 = true;
  function ensureBd() {
    var b = document.getElementById("__trBd");
    if (!b) { b = document.createElement("div"); b.id = "__trBd"; document.body.appendChild(b); }
    return b;
  }
  function alpha(c) {
    var m = String(c || "").match(/rgba?\(([^)]+)\)/);
    if (!m) return 1;
    var p = m[1].split(",");
    return p.length > 3 ? parseFloat(p[3]) : 1;
  }
  var marked = [];
  function scan() {
    var vh = window.innerHeight || 800, vw = window.innerWidth || 400;
    var all = document.body ? document.body.querySelectorAll("*") : [];
    var keep = null, bestZ = -1;
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.id === "__trBd" || el.id === "qrDesk" || el.id === "qrScanWrap") continue;
      if (el.closest && el.closest("#messages,#chatList,.call-overlay,.toasts,.modal,#qrDesk,#qrScanWrap")) continue;
      var cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      var pos = cs.position;
      if (pos !== "fixed" && pos !== "absolute") continue;
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      var op = parseFloat(cs.opacity); if (!(op > 0)) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 150 || r.height < 70) continue;
      if (r.top < vh * 0.25) continue;
      if (r.height > vh * 0.8) continue;
      var z = parseInt(cs.zIndex, 10) || 0; if (z < 20) continue;
      var transparent = alpha(cs.backgroundColor) < 0.92 || (cs.backdropFilter && cs.backdropFilter !== "none") || op < 1;
      if (!transparent) continue;
      var hint = ((el.className || "") + " " + (el.id || "") + " " + (el.getAttribute("data-i18n") || "")).toLowerCase();
      var txt = (el.textContent || "").slice(0, 160).toLowerCase();
      var isTr = /cevir|çevir|trans|tercume|lang-?sheet|dil-?(sheet|panel|box|menu)|i18n/.test(hint + " " + txt);
      if (!isTr && !el.querySelector("select")) continue;
      try {
        el.style.setProperty("background", "#101a2a", "important");
        el.style.setProperty("background-color", "#101a2a", "important");
        el.style.setProperty("opacity", "1", "important");
        el.style.setProperty("backdrop-filter", "none", "important");
        el.style.setProperty("-webkit-backdrop-filter", "none", "important");
        el.style.setProperty("box-shadow", "0 18px 60px rgba(0,0,0,.75)", "important");
        if (el.classList) el.classList.add("__trSolid");
      } catch (e) {}
      if (z > bestZ) { bestZ = z; keep = el; }
    }
    var b = ensureBd();
    if (keep) {
      b.style.cssText = "position:fixed;inset:0;z-index:" + Math.max(8000, bestZ - 1) + ";background:rgba(2,5,11,.8);display:block;pointer-events:none";
    } else {
      b.style.display = "none";
    }
  }
  var t = null;
  function sched() { if (t) return; t = setTimeout(function () { t = null; try { scan(); } catch (e) {} }, 120); }
  try {
    new MutationObserver(sched).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
  } catch (e) {}
  document.addEventListener("click", sched, true);
  setInterval(function () { try { scan(); } catch (e) {} }, 900);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sched); else sched();
})();
