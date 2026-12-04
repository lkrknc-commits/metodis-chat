/* ==========================================================
   Modül: Toplantı içi canlı çeviri (5 dil)
   - sürekli dinleme (auto-restart)
   - ara sonuçlar canlı akar
   - çift yedekli çeviri
   - TTS kuyruğu + yankı koruması
   - dil seçimi bilgi kutusu
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const LANGS = [
    { code: "tr-TR", label: "Türkçe", flag: "🇹🇷" },
    { code: "en-US", label: "English", flag: "🇬🇧" },
    { code: "ru-RU", label: "Русский", flag: "🇷🇺" },
    { code: "de-DE", label: "Deutsch", flag: "🇩🇪" },
    { code: "zh-CN", label: "中文", flag: "🇨🇳" }
  ];
  const ST = {
    lang: LS.get("p2p_tr_lang", ""), speak: LS.get("p2p_tr_speak", false),
    myLang: LS.get("p2p_tr_mylang", (navigator.language || "tr-TR")),
    listening: false, rec: null, cache: {}, speaking: false, wantListen: false, injecting: false
  };

  function profile() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); } catch (e) { return {}; } }
  function myName() { return profile().nick || "Katılımcı"; }

  /* ---------- arayüz ---------- */
  function inject() {
    const ov = $("callOverlay");
    if (!ov || $("trBar")) return;
    const top = ov.querySelector(".call-top-right");
    if (top) {
      const box = document.createElement("div");
      box.className = "tr-ctl";
      box.innerHTML = '<button class="cbtn sm" id="trToggle" title="🌐 Canlı Çeviri">🌐</button>';
      top.appendChild(box);
    }
    const band = document.createElement("div");
    band.id = "trBar"; band.className = "tr-bar hidden";
    band.innerHTML =
      '<div class="tr-line" id="trLine"></div>' +
      '<div class="tr-opts">' +
        '<button class="tr-badge" id="trMyBtn" title="Benim konuştuğum dil">🗣 <span id="trMyLabel">…</span></button>' +
        '<button class="tr-badge" id="trLangBtn">🌐 <span id="trLangLabel">Dil seçin</span></button>' +
        '<button class="cbtn sm" id="trMic" title="Dinlemeyi başlat/durdur">🎙️</button>' +
        '<button class="cbtn sm" id="trSpeak" title="Sesli Çeviri">🔊</button>' +
        '<button class="icon-btn sm" id="trClose">✕</button>' +
      '</div>' +
      '<div class="tr-manual" style="display:flex;gap:6px;padding:6px 8px 8px">' +
        '<input id="trManual" maxlength="240" placeholder="⌨️ Yazarak çevir ve gönder…" ' +
          'style="flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);' +
          'color:#eaf2fb;border-radius:10px;padding:9px 11px;font-size:13px" ' +
          'autocomplete="off" enterkeyhint="send">' +
        '<button class="cbtn sm" id="trManualSend" title="Çevir ve karşı tarafa gönder">➤</button>' +
      '</div>' +
      '<div class="tr-help hidden" id="trHelp">' +
        '<b>🌐 Karşı tarafın konuşmaları hangi dile çevrilsin?</b>' +
        '<div class="muted">Lütfen dinlemek istediğiniz hedef dili seçin.</div>' +
        '<div class="tr-langs" id="trLangs"></div>' +
        '<div class="muted" style="margin-top:10px">🗣 Benim konuştuğum dil (mikrofon bu dilde dinler)</div>' +
        '<div id="trMyLangs"></div>' +
      '</div>';
    ov.appendChild(band);

    $("trLangs").innerHTML = LANGS.map(l =>
      '<button class="tr-lang" data-lang="' + l.code + '">' + l.flag + " " + l.label + "</button>").join("");
    $("trLangs").querySelectorAll("[data-lang]").forEach(b => b.onclick = () => pickLang(b.dataset.lang));
    $("trMyLangs").innerHTML = LANGS.map(l =>
      '<button class="tr-lang" data-mylang="' + l.code + '">' + l.flag + " " + l.label + "</button>").join("");
    $("trMyLangs").querySelectorAll("[data-mylang]").forEach(b => b.onclick = () => pickMyLang(b.dataset.mylang));

    $("trToggle").onclick = toggleBar;
    $("trClose").onclick = () => { stopListening(); band.classList.add("hidden"); };
    $("trMic").onclick = () => { ST.wantListen ? stopListening() : startListening(); };
    $("trSpeak").onclick = () => {
      ST.speak = !ST.speak; LS.set("p2p_tr_speak", ST.speak);
      $("trSpeak").classList.toggle("on", ST.speak);
    };
    $("trSpeak").classList.toggle("on", ST.speak);
    /* ---- yazarak çevir (SpeechRecognition desteklenmese de çalışır) ---- */
    const manualSend = async () => {
      const inp = $("trManual"); if (!inp) return;
      const raw = (inp.value || "").trim(); if (!raw) return;
      if (!ST.lang) { const h = $("trHelp"); if (h) h.classList.remove("hidden"); return note("Önce hedef dil seçin."); }
      inp.value = "";
      showLine(myName() + ": " + raw, true);
      let out = raw;
      try { out = await translate(raw, ST.myLang || ST.srcLang || (navigator.language || 'tr-TR'), ST.lang); } catch (e) { note("Çeviri yapılamadı, metin olduğu gibi gönderildi."); }
      sendCaption(out || raw, ST.lang);
      if (ST.speak && out) speak(out);
    };
    if ($("trManualSend")) $("trManualSend").onclick = manualSend;
    if ($("trManual")) $("trManual").addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); manualSend(); }
    });
    if ($("trMyBtn")) $("trMyBtn").onclick = () => {
      const h = $("trHelp"); if (h) h.classList.toggle("hidden");
    };
    $("trLangBtn").onclick = () => {
      const help = $("trHelp");
      help.classList.toggle("hidden");       // rozete basınca bilgi kutusu yeniden açılır
    };
    paintLang();
  }
  function paintLang() {
    const l = LANGS.find(x => x.code === ST.lang);
    const lab = $("trLangLabel"); if (lab) lab.textContent = l ? l.flag + " " + l.label : "Dil seçin";
    paintMy();
  }
  function paintMy() {
    const code = ST.myLang || (navigator.language || "tr-TR");
    const m = LANGS.find(x => x.code === code) ||
              LANGS.find(x => code.slice(0, 2).toLowerCase() === x.code.slice(0, 2).toLowerCase());
    const el = $("trMyLabel"); if (el) el.textContent = m ? m.flag + " " + m.label : code;
  }
  function pickMyLang(code) {
    ST.myLang = code; LS.set("p2p_tr_mylang", code);
    paintMy();
    if (ST.listening) { stopListening(); setTimeout(startListening, 150); }
    note("Benim dilim: " + (LANGS.find(x => x.code === code) || {}).label + " — mikrofon bu dilde dinler.");
  }
  function pickLang(code) {
    ST.lang = code; LS.set("p2p_tr_lang", code);
    paintLang();
    const help = $("trHelp"); if (help) help.classList.add("hidden");   // seçim sonrası kaybolur
    if (ST.listening) { stopListening(); startListening(); }            // yeni dilde dinlemeye devam
    note("Hedef dil: " + (LANGS.find(x => x.code === code) || {}).label);
  }
  function toggleBar() {
    const b = $("trBar"); if (!b) return;
    const show = b.classList.contains("hidden");
    b.classList.toggle("hidden", !show);
    if (show) {
      if (!ST.lang) { const h = $("trHelp"); if (h) h.classList.remove("hidden"); }  // ilk açılışta bilgi kutusu
    } else stopListening();
  }

  /* ---------- konuşma tanıma: sürekli ---------- */
  function trActive() {
    const ov = $("callOverlay"), bar = $("trBar");
    return !!(ov && !ov.classList.contains("hidden") && bar && !bar.classList.contains("hidden"));
  }
  function startListening() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { note("Bu cihazda konuşma tanıma yok. Aşağıdaki kutuya yazarak çevirip gönderebilirsiniz."); const im = $("trManual"); if (im) im.focus(); return; }
    if (!trActive()) return note("Canlı çeviri yalnızca görüşme sırasında çalışır.");
    if (!ST.lang) { const h = $("trHelp"); if (h) h.classList.remove("hidden"); return note("Önce hedef dil seçin."); }
    ST.wantListen = true;
    if (ST.rec) { try { ST.rec.stop(); } catch (e) {} }
    const r = new SR();
    r.lang = ST.myLang || ST.lang || (navigator.language || 'tr-TR'); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = ev => {
      let interim = "", finalTxt = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) finalTxt += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim) note(myName() + ": " + interim.trim(), true);          // anlık akış
      if (finalTxt.trim()) {
        const txt = finalTxt.trim();
        showLine(myName() + ": " + txt, true);
        sendCaption(txt, ST.myLang || ST.lang);
      }
    };
    r.onerror = e => {
      if (!ST.wantListen) return;
      if (e.error === "no-speech" || e.error === "aborted" || e.error === "network") return;  // onend yeniden başlatır
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { ST.wantListen = false; note("Mikrofon izni verilmedi."); return; }
    };
    r.onend = () => {
      if (!ST.wantListen) return;
      if (!trActive()) { ST.wantListen = false; ST.listening = false; return; }
      setTimeout(() => {
        if (!ST.wantListen || !trActive()) return;
        try { r.start(); } catch (e) { try { startListening(); } catch (e2) {} }
      }, 200);   // kesintisiz: 200 ms içinde yeniden başlat
    };
    try { r.start(); ST.rec = r; ST.listening = true; $("trMic") && $("trMic").classList.add("on"); note("Dinleniyor… konuşun."); }
    catch (e) { ST.listening = false; note("Konuşma tanıma başlatılamadı."); }
  }
  function stopListening() {
    ST.wantListen = false; ST.listening = false;
    const m = $("trMic"); if (m) m.classList.remove("on");
    try { if (ST.rec) ST.rec.stop(); } catch (e) {}
  }

  /* ---------- P2P ---------- */
  function sendCaption(text, src) {
    const pkt = { t: "live-cap", from: profile().id || "", name: myName(), text: text, src: src, ts: Date.now() };
    if (window.__p2pBroadcast) window.__p2pBroadcast(pkt);
  }

  /* ---------- çeviri: çift yedekli ---------- */
  async function translate(text, from, to) {
    if (!text) return null;
    if ((from || "").slice(0, 2) === (to || "").slice(0, 2)) return text;
    const key = from + ">" + to + "|" + text;
    if (ST.cache[key]) return ST.cache[key];
    const f = (from || "tr").slice(0, 2), t = (to || "tr").slice(0, 2);
    // 1) Google gtx
    try {
      const u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + f + "&tl=" + t + "&dt=t&q=" + encodeURIComponent(text);
      const r = await fetch(u, { cache: "no-store" });
      const j = await r.json();
      const out = Array.isArray(j) && Array.isArray(j[0]) ? j[0].map(x => x[0]).join("") : "";
      if (out) { ST.cache[key] = out; return out; }
    } catch (e) {}
    // 2) MyMemory
    try {
      const u2 = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text) + "&langpair=" + f + "|" + t;
      const r2 = await fetch(u2, { cache: "no-store" });
      const j2 = await r2.json();
      const out2 = (j2 && j2.responseData && j2.responseData.translatedText) || "";
      if (out2 && !/MYMEMORY WARNING/i.test(out2)) { ST.cache[key] = out2; return out2; }
    } catch (e) {}
    return null;
  }

  function showLine(text, local) {
    const line = $("trLine"); if (!line) return;
    line.textContent = text;
    line.classList.toggle("mine", !!local);
  }
  function note(msg, local) { showLine(msg, !!local); }

  /* ---------- TTS kuyruğu + yankı koruması ---------- */
  const TTS = { queue: [], busy: false };
  function speak(text) {
    if (!text || !window.speechSynthesis) return;
    TTS.queue.push(text);
    if (!TTS.busy) drainTTS();
  }
  function drainTTS() {
    if (!TTS.queue.length) { TTS.busy = false; if (ST.wantListen) startListening(); return; }
    TTS.busy = true;
    if (ST.wantListen) stopListening();          // yankı önleme: okurken dinlemeyi duraklat
    const txt = TTS.queue.shift();
    try {
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = ST.lang || "tr-TR"; u.rate = 1; u.pitch = 1;
      u.onend = () => drainTTS();
      u.onerror = () => drainTTS();
      window.speechSynthesis.speak(u);
    } catch (e) { drainTTS(); }
  }

  /* ---------- gelen altyazı ---------- */
  async function onCaption(rid, d) {
    if (!d || !d.text) return;
    inject();
    const band = $("trBar");
    if (band && band.classList.contains("hidden")) band.classList.remove("hidden");
    const target = ST.lang || "tr-TR";
    const tr = await translate(d.text, d.src || "tr-TR", target);
    const who = d.name || "Katılımcı";
    showLine(who + ": " + (tr || d.text) + (tr ? "" : "  ·  (çeviri yok)"), false);
    if (ST.speak) speak(tr || d.text);
  }

  /* ---------- kanca ---------- */
  const prev = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prev === "function") { try { prev(t, rid, d); } catch (e) {} }
    if (t === "live-cap") onCaption(rid, d);
  };
  window.P2PTranslate = { inject, onCaption, translate, speak, LANGS, state: ST, pickLang, pickMyLang,
    myLang: () => ST.myLang, startListening, stopListening };

  function watch() {
    setInterval(() => {
      const ov = $("callOverlay");
      if (ov && !ov.classList.contains("hidden")) { if (!$("trBar")) inject(); }
      else if (ST.listening || ST.wantListen) stopListening();
    }, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
  else watch();
})();
