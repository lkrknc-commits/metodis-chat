/* ==========================================================
   Modül: Görüşme içi canlı çeviri (birebir + grup)
   - 🌐 düğmesi: kapalı gri, açık yeşil (dil menüsü yok)
   - Şeffaf, akan çeviri alanı (dokunmayı engellemez)
   - Dil otomatik algılanır; herkes kendi profil dilinde okur
   - Aynı dil ise çeviri yapılmaz
   ========================================================== */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var NAME = { tr: "Türkçe", en: "English", ru: "Русский", de: "Deutsch", zh: "中文" };
  var LOC = { tr: "tr-TR", en: "en-US", ru: "ru-RU", de: "de-DE", zh: "zh-CN" };
  var LANGS = [
    { code: "tr-TR", label: "Türkçe", flag: "🇹🇷" },
    { code: "en-US", label: "English", flag: "🇬🇧" },
    { code: "ru-RU", label: "Русский", flag: "🇷🇺" },
    { code: "de-DE", label: "Deutsch", flag: "🇩🇪" },
    { code: "zh-CN", label: "中文", flag: "🇨🇳" }
  ];
  var ST = { on: false, want: false, rec: null, listening: false, cache: {}, lines: [], speak: false, tmp: "", note: "" };
  try { ST.on = localStorage.getItem("p2p_call_tr_on") === "1"; } catch (e) {}
  try { ST.speak = localStorage.getItem("p2p_tr_speak") === "1"; } catch (e) {}

  function profile() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }
  function myName() { var p = profile(); return p.nick || p.fullName || p.full_name || "Katılımcı"; }
  function myLang() {
    try { if (window.I18N && typeof window.I18N.getLang === "function") { var l = String(window.I18N.getLang() || "").slice(0, 2).toLowerCase(); if (NAME[l]) return l; } } catch (e) {}
    try { var p = profile(); var pl = String(p.lang || p.profLang || "").slice(0, 2).toLowerCase(); if (NAME[pl]) return pl; } catch (e) {}
    var n = String(navigator.language || "tr").slice(0, 2).toLowerCase();
    return NAME[n] ? n : "tr";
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

  function trAuto(text, to) {
    return new Promise(function (resolve) {
      if (!text) { resolve(null); return; }
      var key = to + "|" + text;
      if (ST.cache[key]) { resolve(ST.cache[key]); return; }
      fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + to + "&dt=t&q=" + encodeURIComponent(text), { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var out = (Array.isArray(j) && Array.isArray(j[0])) ? j[0].map(function (x) { return x[0]; }).join("") : "";
          var src = (j && j[2]) ? String(j[2]).slice(0, 2).toLowerCase() : guessLang(text);
          if (out) { var r1 = { text: out, src: src }; ST.cache[key] = r1; resolve(r1); return true; }
          return false;
        }).catch(function () { return false; }).then(function (ok) {
          if (ok) return;
          var g = guessLang(text);
          if (g === to) { var same = { text: text, src: g }; ST.cache[key] = same; resolve(same); return; }
          fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text) + "&langpair=" + g + "|" + to, { cache: "no-store" })
            .then(function (r2) { return r2.json(); })
            .then(function (j2) {
              var o2 = (j2 && j2.responseData && j2.responseData.translatedText) || "";
              if (o2 && !/MYMEMORY WARNING/i.test(o2)) { var r2r = { text: o2, src: g }; ST.cache[key] = r2r; resolve(r2r); return; }
              resolve(null);
            }).catch(function () { resolve(null); });
        });
    });
  }

  function css() {
    if ($("trCallCss")) return;
    var st = document.createElement("style");
    st.id = "trCallCss";
    st.textContent =
      "#trFlowCall{position:absolute;left:8px;right:8px;bottom:96px;z-index:6;display:none;flex-direction:column;gap:5px;justify-content:flex-end;pointer-events:none;max-height:46%;overflow:hidden;padding:10px 10px 12px;border-radius:12px;" +
        "background:linear-gradient(to top,rgba(5,8,15,.88) 0%,rgba(5,8,15,.6) 55%,rgba(5,8,15,0) 100%)}" +
      "#trFlowCall.on{display:flex}" +
      ".call-overlay.grp-on #trFlowCall{right:76px;bottom:12px;max-height:48%}" +
      "#trFlowList{display:flex;flex-direction:column;gap:5px;justify-content:flex-end;min-height:0;overflow:hidden}" +
      ".tr-fl-lbl{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:11px;color:#22c55e;background:rgba(34,197,94,.08);border:1px solid rgba(34,197,94,.28);border-radius:20px;padding:3px 10px;margin-bottom:2px}" +
      ".tr-fl-line{border-left:2px solid #22c55e;padding:2px 0 2px 9px;animation:trInCall .35s ease-out}" +
      ".tr-fl-who{font-size:10.5px;color:#22c55e;margin-bottom:1px}" +
      ".tr-fl-src{font-size:12px;color:#93a7c4;line-height:1.35}" +
      ".tr-fl-dst{font-size:14px;color:#f4f7fc;line-height:1.38;font-weight:500}" +
      "@keyframes trInCall{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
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
        '<div id="trFlowList"></div>' +
        '<div class="tr-fl-mrow">' +
          '<input id="trManual" maxlength="240" placeholder="⌨️ Yazarak çevir ve gönder…" autocomplete="off" enterkeyhint="send">' +
          '<button id="trManualSend" type="button" title="Gönder">➤</button>' +
          '<button id="trSpeak" type="button" title="Sesli oku">🔊</button>' +
        '</div>';
      ov.appendChild(f);
      $("trManualSend").onclick = manualSend;
      $("trManual").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); manualSend(); } });
      $("trSpeak").onclick = function () { ST.speak = !ST.speak; try { localStorage.setItem("p2p_tr_speak", ST.speak ? "1" : "0"); } catch (e) {} paint(); };
    }
    paint();
  }

  function place() {
    var ov = $("callOverlay"), f = $("trFlowCall");
    if (!ov || !f) return;
    if (ov.classList.contains("grp-on")) { f.style.bottom = ""; return; }
    var bar = ov.querySelector(".call-bar");
    if (!bar) { f.style.bottom = "96px"; return; }
    var vr = ov.getBoundingClientRect(), br = bar.getBoundingClientRect();
    var bottom = Math.round(vr.bottom - br.top + 6);
    if (!(bottom > 0)) bottom = 96;
    f.style.bottom = bottom + "px";
  }

  function render() {
    var list = $("trFlowList"); if (!list) return;
    var my = myLang();
    var lastSrc = "";
    for (var i = ST.lines.length - 1; i >= 0; i--) {
      if (ST.lines[i].srcLang && ST.lines[i].srcLang !== my) { lastSrc = ST.lines[i].srcLang; break; }
    }
    var lbl = $("trFlowLbl");
    if (lbl) lbl.textContent = "Canlı çeviri · " + (lastSrc ? (NAME[lastSrc] || lastSrc) + " → " : "") + (NAME[my] || my);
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
    if (ST.tmp) {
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
    var f = $("trFlowCall"); if (!f) return;
    f.classList.toggle("on", !!(ST.on || ST.lines.length || ST.note || ST.tmp));
    render();
  }

  function addLine(who, srcText, dstText, srcLang, kind) {
    if (!srcText) return;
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
    try { localStorage.setItem("p2p_call_tr_on", ST.on ? "1" : "0"); } catch (e) {}
    css(); inject();
    if (ST.on) { startListening(); }
    else { stopListening(); ST.lines = []; ST.note = ""; ST.tmp = ""; }
    paint(); place();
  }

  function startListening() {
    if (!callVisible()) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      ST.want = false;
      showNote("Bu cihazda konuşma tanıma yok. Karşı tarafın konuşması yine de alt yazı olarak çevrilir.");
      return;
    }
    ST.want = true;
    if (ST.rec) { try { ST.rec.stop(); } catch (e) {} }
    var r = new SR();
    r.lang = LOC[myLang()] || "tr-TR";
    r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = function (ev) {
      var interim = "", fin = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) fin += res[0].transcript; else interim += res[0].transcript;
      }
      if (interim.trim()) { ST.tmp = interim.trim(); paint(); }
      if (fin.trim()) {
        var txt = fin.trim();
        ST.tmp = "";
        addLine("Sen", txt, "", myLang(), "voice");
        sendCaption(txt, myLang());
      }
    };
    r.onerror = function (e) {
      if (!ST.want) return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { ST.want = false; showNote("Mikrofon izni verilmedi."); }
    };
    r.onend = function () {
      ST.listening = false;
      if (!ST.want) return;
      if (!callVisible()) { ST.want = false; return; }
      setTimeout(function () {
        if (!ST.want || !callVisible()) return;
        try { r.start(); ST.listening = true; } catch (e) { try { startListening(); } catch (e2) {} }
      }, 250);
    };
    try { r.start(); ST.rec = r; ST.listening = true; }
    catch (e) { ST.listening = false; }
  }

  function stopListening() {
    ST.want = false; ST.listening = false; ST.tmp = "";
    try { if (ST.rec) ST.rec.stop(); } catch (e) {}
    ST.rec = null;
  }

  function sendCaption(text, src) {
    var pkt = { t: "live-cap", from: profile().id || "", name: myName(), text: text, src: src || myLang(), ts: Date.now() };
    try { if (window.__p2pBroadcast) window.__p2pBroadcast(pkt); } catch (e) {}
  }

  function manualSend() {
    var inp = $("trManual"); if (!inp) return;
    var raw = (inp.value || "").trim(); if (!raw) return;
    inp.value = "";
    addLine("Sen", raw, "", myLang(), "text");
    sendCaption(raw, myLang());
  }

  function onCaption(rid, d) {
    if (!d || !d.text) return;
    if (!callVisible()) return;
    css(); inject();
    var txt = String(d.text || "").trim(); if (!txt) return;
    var to = myLang();
    trAuto(txt, to).then(function (res) {
      if (!res || !res.text) return;
      var sr = res.src || guessLang(txt);
      if (sr === to) return;                     // aynı dil: çeviri yok
      if (String(res.text).trim() === txt) return;
      addLine(d.name || "Katılımcı", txt, res.text, sr, "voice");
      if (ST.speak) speak(res.text, to);
      place();
    });
  }

  function speak(text, lang2) {
    if (!text || !window.speechSynthesis) return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = LOC[lang2 || myLang()] || "tr-TR"; u.rate = 1; u.pitch = 1;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  var prev = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prev === "function") { try { prev(t, rid, d); } catch (e) {} }
    if (t === "live-cap") onCaption(rid, d);
  };

  window.P2PTranslate = {
    inject: inject, onCaption: onCaption, translate: trAuto, speak: speak, LANGS: LANGS, state: ST,
    pickLang: function () {}, pickMyLang: function () {}, myLang: myLang,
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
        if (!wasVisible) { ST.lines = []; ST.note = ""; ST.tmp = ""; }
        if (ST.on && !ST.want) startListening();
        if (!ST.on && ST.want) stopListening();
        paint(); place();
      } else if (wasVisible) {
        stopListening(); ST.lines = []; ST.tmp = ""; ST.note = "";
      }
      wasVisible = vis;
    } catch (e) {}
  }
  setInterval(watch, 700);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
  else watch();
})();
