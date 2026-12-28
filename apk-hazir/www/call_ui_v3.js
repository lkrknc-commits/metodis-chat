/* call_ui_v3.js — arama ekrani v3: gorsel, mikrofon/hoparlor, CC (canli ceviri), + Kisi Ekle */
(function () {
  "use strict";
  if (window.__p2pCallUI3) return;
  window.__p2pCallUI3 = true;

  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (m) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]; }); }

  /* 0) yerel akis (mikrofon ac/kapa icin) */
  try {
    var md = navigator.mediaDevices;
    if (md && md.getUserMedia && !md.__v3w) {
      var _gum = md.getUserMedia.bind(md);
      md.getUserMedia = function (c) {
        return _gum(c).then(function (s) { try { window.__p2pLocalStream = s; } catch (e) {} return s; });
      };
      md.__v3w = 1;
    }
  } catch (e) {}

  /* 1) CSS */
  function css() {
    if ($("cv3Css")) return;
    var st = document.createElement("style"); st.id = "cv3Css";
    st.textContent =
      "#cv2Wrap.cv3{justify-content:flex-start !important;padding:0 !important;background:linear-gradient(180deg,#0a1526 0%,#050b16 100%) !important;overflow:hidden}" +
      ".cv3-top{width:100%;display:flex;align-items:center;gap:10px;padding:14px 16px 6px;box-sizing:border-box}" +
      ".cv3-back{width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#dbe7fb;font-size:20px;line-height:1;cursor:pointer}" +
      ".cv3-htxt{display:flex;flex-direction:column;line-height:1.2}" +
      ".cv3-htxt b{font-size:15px;color:#eaf2ff}" +
      ".cv3-htxt span{font-size:11.5px;color:#8fa6c8}" +
      ".cv3-strip{display:flex;gap:14px;padding:8px 16px 2px;overflow-x:auto;width:100%;box-sizing:border-box}" +
      ".cv3-strip::-webkit-scrollbar{display:none}" +
      ".cv3-p{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:56px}" +
      ".cv3-p i{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-style:normal;font-weight:700;font-size:15px;color:#04220f;background:#22c55e}" +
      ".cv3-p b{font-size:10.5px;font-weight:600;color:#c9d8ee;max-width:62px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".cv3-center{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:0}" +
      ".cv3-av{width:148px;height:148px;border-radius:50%;background:#1e2c44;border:2px solid rgba(34,197,94,.35);display:flex;align-items:center;justify-content:center;font-size:54px;font-weight:700;color:#eaf2ff;margin-bottom:10px}" +
      "#cv2Wrap.cv3 #cv2Title{font-size:22px !important;font-weight:700 !important;margin:0 !important}" +
      "#cv2Wrap.cv3 #cv2Status{font-size:13px !important;color:#8fa6c8 !important;min-height:16px !important}" +
      "#cv2Wrap.cv3 #cv2Timer{font-size:15px !important;color:#22c55e !important;margin:2px 0 0 !important}" +
      "#cv2Wrap.cv3 #cv2Remote{width:100% !important;max-width:none !important;flex:1;min-height:0;border-radius:0 !important;object-fit:cover;background:#000}" +
      ".cv3-act{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:10px 12px calc(14px + env(safe-area-inset-bottom,0px));box-sizing:border-box;flex-wrap:wrap}" +
      ".cv3-b{width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#eaf2ff;font-size:19px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer}" +
      ".cv3-b.off{opacity:.42;filter:grayscale(.6)}" +
      ".cv3-b.on{background:rgba(34,197,94,.22);border-color:rgba(34,197,94,.55);color:#4ade80}" +
      ".cv3-b.cv3-cc{font-size:13px;font-weight:800;letter-spacing:.5px}" +
      ".cv3-b.cv3-cc.on{background:rgba(34,197,94,.22);border-color:rgba(34,197,94,.55);color:#4ade80}" +
      ".cv3-add{height:46px;padding:0 16px;border-radius:23px;border:1px solid rgba(34,197,94,.45);background:rgba(34,197,94,.14);color:#4ade80;font-size:13.5px;font-weight:700;cursor:pointer}" +
      "#cv2Wrap.cv3 #cv2End{width:52px !important;height:52px !important;min-width:52px !important;flex:0 0 52px !important;max-width:52px !important;align-self:center !important;border-radius:50% !important;padding:0 !important;font-size:0 !important;background:#ef4444 !important;color:#fff !important;position:relative}" +
      "#cv2Wrap.cv3{width:100vw !important;max-width:100vw !important;box-sizing:border-box !important}" +
      "#cv2Wrap.cv3 .cv3-act{overflow:hidden;max-width:100vw}" +
      "#cv2Wrap.cv3 #cv2Accept,#cv2Wrap.cv3 #cv2Decline{flex:0 0 56px !important}" +
      "body.cv3-call #capToggle{display:none !important}" +
      "#callOverlay.grp-on .call-bar{flex-wrap:wrap;overflow:hidden}" +
      "#callOverlay.grp-on .call-bar .cbtn{flex:0 0 auto !important;min-width:0}" +
      "#callOverlay.grp-on .call-bar #cv3GrpAdd{flex:0 0 auto !important;width:auto !important;min-width:0 !important;padding:0 12px;font-size:12.5px;font-weight:700;white-space:nowrap}" +
      "#cv2Wrap.cv3 #cv2End:after{content:'\\1F4DE';font-size:20px;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(135deg)}" +
      "#cv2Wrap.cv3 #cv2Accept,#cv2Wrap.cv3 #cv2Decline{width:56px !important;height:56px !important;min-width:56px;flex:0 0 56px !important;border-radius:50% !important;padding:0 !important;font-size:0 !important;position:relative}" +
      "#cv2Wrap.cv3 #cv2Accept{background:#22c55e !important}" +
      "#cv2Wrap.cv3 #cv2Decline{background:#ef4444 !important}" +
      "#cv2Wrap.cv3 #cv2Accept:after{content:'\\1F4DE';font-size:20px;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}" +
      "#cv2Wrap.cv3 #cv2Decline:after{content:'\\2715';font-size:20px;color:#fff;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}" +
      "#cv2Wrap.cv3 #cv2Local{position:fixed;right:12px;top:12px;width:92px;height:120px;object-fit:cover;border-radius:12px;border:1px solid rgba(255,255,255,.18)}" +
      "#callOverlay .cv3-grp-cc.on{background:rgba(34,197,94,.25) !important;color:#4ade80 !important}" +
      "#cv3GrpStrip{position:absolute;left:0;right:0;top:46px;z-index:55;padding:4px 12px}" +
      "#cv3Picker{position:fixed;inset:0;z-index:100050;background:rgba(4,10,20,.72);display:flex;align-items:center;justify-content:center;padding:18px}" +
      "#cv3Picker .cv3-pk{width:100%;max-width:380px;max-height:78vh;overflow:auto;background:#0f1b2f;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px;color:#eaf2ff}" +
      "#cv3Picker h3{margin:0 0 10px;font-size:16px}" +
      "#cv3Picker .cv3-prow{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.07);font-size:14px}" +
      "#cv3Picker .cv3-prow input{width:20px;height:20px;accent-color:#22c55e}" +
      "#cv3Picker .cv3-pkb{display:flex;gap:8px;margin-top:12px}" +
      "#cv3Picker .cv3-pkb button{flex:1;padding:12px;border-radius:12px;border:0;font-weight:700;font-size:14px}" +
      "#cv3Picker .cv3-pk-cancel{background:rgba(255,255,255,.08);color:#cbd5e1}" +
      "#cv3Picker .cv3-pk-ok{background:#22c55e;color:#04220f}" +
      ".call-row-v3{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.06)}" +
      ".call-row-v3 .call-ico-wrap{width:40px;height:40px;min-width:40px;border-radius:50%;display:flex;align-items:center;justify-content:center}" +
      ".call-row-v3 .call-info{flex:1;min-width:0}" +
      ".call-row-v3 .call-name{font-weight:700;font-size:14px;color:#eaf2ff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".call-row-v3 .call-meta-v3{font-size:11.5px;color:#8fa6c8}" +
      ".call-row-v3 .call-back{width:34px;height:34px;min-width:34px;border-radius:50%;border:0;background:transparent;font-size:19px;line-height:1;cursor:pointer}" +
      ".call-row-v3 .call-del{background:transparent;border:0;color:#64748b;font-size:15px;cursor:pointer}" +
      ".cv3-p.cv3-pend i{background:#334155 !important;color:#cbd5e1 !important;border:1px dashed rgba(148,163,184,.55)}" +
      ".cv3-pend .cv3-prow2{display:flex;align-items:center;gap:4px;max-width:124px}" +
      ".cv3-pend .cv3-prow2 b{max-width:62px}" +
      ".cv3-pend .cv3-ring{display:inline-flex;align-items:center;gap:2px;font-size:9px;color:#fbbf24;white-space:nowrap;line-height:1}" +
      ".cv3-ring-ico{display:inline-block;font-size:10px;animation:cv3blink 1.15s ease-in-out infinite}" +
      "@keyframes cv3blink{0%,100%{opacity:1}50%{opacity:.15}}";
    document.head.appendChild(st);
  }

  function toast3(t) { try { if (typeof window.toast === "function") window.toast(t); else if (window.P2PToast) window.P2PToast(t); } catch (e) {} }

  /* 2) CC */
  function ccOn() { try { return !!(window.P2PCaptions && window.P2PCaptions.state && window.P2PCaptions.state.on); } catch (e) { return false; } }
  function markCC() {
    var a = $("cv3CC"); if (a) a.classList.toggle("on", ccOn());
    var g = $("cv3GrpCC"); if (g) g.classList.toggle("on", ccOn());
  }
  function toggleCC() {
    try { if (!window.P2PCaptions || !window.P2PCaptions.toggle) { toast3("Çeviri hazır değil"); return; } window.P2PCaptions.toggle(!ccOn()); } catch (e) {}
    setTimeout(markCC, 150);
  }

  /* 3) mikrofon / hoparlor */
  function toggleMic(btn) {
    var s = window.__p2pLocalStream;
    if (!s || !s.getAudioTracks) return;
    var tr = s.getAudioTracks(); if (!tr.length) return;
    var on = !tr[0].enabled;
    tr.forEach(function (t) { t.enabled = on; });
    if (btn) btn.classList.toggle("off", !on);
    var gm = $("micBtn"); if (gm) gm.classList.toggle("off", !on);
  }
  var SPK = true;
  function setSpeaker(on) {
    SPK = !!on;
    var els = [];
    var a = $("cv2Audio"); if (a) els.push(a);
    try { document.querySelectorAll("body > audio").forEach(function (e) { els.push(e); }); } catch (e) {}
    els.forEach(function (e) { try { e.muted = !SPK; if (SPK) e.volume = 1; } catch (x) {} });
    var b = $("cv3Spk"); if (b) b.classList.toggle("off", !SPK);
    var g = $("speakerBtn"); if (g) g.classList.toggle("off", !SPK);
  }

  /* 4) kisi ekle */
  function uidOf(peer) {
    try {
      var c = (JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {})[peer] || {};
      var u = c.profileId || c.profile_id || c.uid || c.user_id || "";
      if (u) return String(u);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(peer || ""))) return String(peer);
    } catch (e) {}
    return "";
  }
  function closePicker() { var p = $("cv3Picker"); if (p && p.remove) p.remove(); }
  function openPicker() {
    closePicker();
    var cs = {}; try { cs = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {}; } catch (e) {}
    var cur = String(window.__p2pCapPeerId || "");
    var rows = "";
    Object.keys(cs).forEach(function (k) {
      var c = cs[k] || {}; if (!c) return;
      if (String(k) === cur) return;
      var uid = uidOf(k); if (!uid) return;
      rows += '<label class="cv3-prow"><input type="checkbox" value="' + esc(uid) + '"><span>' + esc(c.nick || k) + "</span></label>";
    });
    if (!rows) rows = '<div style="opacity:.7;font-size:13px;padding:10px 4px">Kişi bulunamadı</div>';
    var d = document.createElement("div"); d.id = "cv3Picker";
    d.innerHTML = '<div class="cv3-pk"><h3>＋ Kişi Ekle</h3>' + rows +
      '<div class="cv3-pkb"><button type="button" class="cv3-pk-cancel">Vazgeç</button><button type="button" class="cv3-pk-ok">Aramaya Ekle</button></div></div>';
    document.body.appendChild(d);
    d.querySelector(".cv3-pk-cancel").onclick = closePicker;
    d.onclick = function (e) { if (e.target === d) closePicker(); };
    d.querySelector(".cv3-pk-ok").onclick = function () {
      var uids = [];
      d.querySelectorAll("input[type=checkbox]:checked").forEach(function (c) { if (c.value) uids.push(c.value); });
      closePicker();
      if (!uids.length) return;
      addPeople(uids);
    };
  }
  function addPeople(uids) {
    var g = null; try { g = (window.P2PCallGrp && P2PCallGrp.durum) ? P2PCallGrp.durum() : null; } catch (e) {}
    if (g && g.state && g.state !== "idle") {
      try { if (P2PCallGrp.davetEkle) { P2PCallGrp.davetEkle(uids); toast3("Davet gönderildi"); } } catch (e) {}
      return;
    }
    var cur = String(window.__p2pCapPeerId || "");
    var list = []; var sessiz = [];
    if (cur) { var u = uidOf(cur); if (u) { list.push(u); sessiz.push(u); } }
    uids.forEach(function (x) { if (list.indexOf(x) < 0) list.push(x); });
    var kind = "audio";
    try { kind = (P2PCallV2 && P2PCallV2.durum && P2PCallV2.durum().kind) || "audio"; } catch (e) {}
    try { if (window.P2PCallV2 && P2PCallV2.bitir) P2PCallV2.bitir("Grup aramasına geçiliyor"); } catch (e) {}
    setTimeout(function () {
      try { if (window.P2PCallGrp && P2PCallGrp.araList) P2PCallGrp.araList(list, kind, "Grup Araması", sessiz); } catch (e) {}
    }, 800);
  }

  /* 5) 1:1 arama ekrani (call_v2 #cv2Wrap) */
  function stripHTML(names) {
    return names.map(function (n, i) {
      var t = String(n || "?").trim() || "?";
      return '<div class="cv3-p"><i style="background:' + (i === 0 ? "#22c55e" : "#3b82f6") + ';color:' + (i === 0 ? "#04220f" : "#fff") + '">' + esc(t.slice(0, 1).toUpperCase()) + "</i><b>" + esc(t) + "</b></div>";
    }).join("");
  }
  function uidNameMap() {
    var m = {}; try {
      var cs = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {};
      Object.keys(cs).forEach(function (k) { var u = uidOf(k); if (u) m[u] = (cs[k] && cs[k].nick) || k; });
    } catch (e) {}
    return m;
  }
  function pendingHTML() {
    var d = null; try { d = (window.P2PCallGrp && P2PCallGrp.durum) ? P2PCallGrp.durum() : null; } catch (e) {}
    if (!d || !d.uids || !d.uids.length) return "";
    var me = String(d.me || ""); var peers = {}; (d.peers || []).forEach(function (p) { peers[String(p)] = 1; });
    var nm = uidNameMap(); var out = "";
    d.uids.forEach(function (u) {
      u = String(u); if (!u || u === me || peers[u]) return;
      var n = nm[u] || "Kişi";
      out += '<div class="cv3-p cv3-pend" data-uid="' + esc(u) + '"><i>' + esc(n.slice(0, 1).toUpperCase()) + '</i><div class="cv3-prow2"><b>' + esc(n) + '</b><span class="cv3-ring"><span class="cv3-ring-ico">' + (d.kind === "video" ? "🎥" : "📞") + '</span>aranıyor…</span></div></div>';
    });
    return out;
  }
  function decorate1(w) {
    if (w.__v3) return; w.__v3 = 1;
    css();
    var vid = !!w.querySelector("#cv2Remote");
    w.classList.add("cv3", vid ? "cv3-vid" : "cv3-aud");
    try { var fc = w.firstElementChild; if (fc && fc.id !== "cv2Title" && fc.id !== "cv3Top" && !fc.className) fc.style.display = "none"; } catch (e) {}

    var head = document.createElement("div"); head.className = "cv3-top";
    head.innerHTML = '<button class="cv3-back" type="button" title="Geri">‹</button><div class="cv3-htxt"><b>Görüşme</b><span id="cv3Sub">' + (vid ? "Video Görüşmesi" : "Sesli Arama") + "</span></div>";
    w.insertBefore(head, w.firstChild);
    head.querySelector(".cv3-back").onclick = function () { toast3("Görüşme devam ediyor"); };

    var nm = ""; try { nm = ($("cv2Title") || {}).textContent || ""; } catch (e) {}
    var strip = document.createElement("div"); strip.className = "cv3-strip"; strip.id = "cv3Strip";
    strip.innerHTML = stripHTML([nm, "Siz"]);
    w.insertBefore(strip, head.nextSibling);

    if (!vid) {
      var center = document.createElement("div"); center.className = "cv3-center";
      var av = document.createElement("div"); av.className = "cv3-av"; av.id = "cv3Av";
      av.textContent = (nm || "?").trim().slice(0, 1).toUpperCase();
      center.appendChild(av);
      ["cv2Title", "cv2Status", "cv2Timer"].forEach(function (id) { var e = $(id); if (e) center.appendChild(e); });
      w.appendChild(center);
    }

    var act = document.createElement("div"); act.className = "cv3-act";
    act.innerHTML =
      '<button class="cv3-b" id="cv3Mic" type="button" title="Mikrofon">🎙️</button>' +
      '<button class="cv3-b" id="cv3Spk" type="button" title="Hoparlör">🔊</button>' +
      (vid ? "" : '<button class="cv3-b" id="cv3Cam" type="button" title="Kamerayı Aç">📷</button>') +
      '<button class="cv3-b cv3-cc" id="cv3CC" type="button" title="Canlı çeviri">CC</button>' +
      '<button class="cv3-add" id="cv3Add" type="button">＋ Kişi Ekle</button>';
    ["cv2Accept", "cv2Decline", "cv2End"].forEach(function (id) { var e = $(id); if (e) act.appendChild(e); });
    w.appendChild(act);

    $("cv3Mic").onclick = function () { toggleMic($("cv3Mic")); };
    $("cv3Spk").onclick = function () { setSpeaker(!SPK); };
    $("cv3CC").onclick = toggleCC;
    $("cv3Add").onclick = openPicker;
    var cb = $("cv3Cam");
    if (cb) cb.onclick = function () {
      if (cb.__busy) return; cb.__busy = 1;
      try {
        if (!window.P2PCallV2 || !P2PCallV2.kameraAc) { toast3("Kamera açılamadı"); cb.__busy = 0; return; }
        Promise.resolve(P2PCallV2.kameraAc()).then(function (r) {
          cb.__busy = 0;
          if (r && r.ok) { cb.classList.add("on"); cb.title = "Kamera açık"; try { cb.textContent = "📹"; } catch (e) {} }
          else toast3((r && r.error) || "Kamera açılamadı");
        }).catch(function () { cb.__busy = 0; toast3("Kamera açılamadı"); });
      } catch (e) { cb.__busy = 0; toast3("Kamera açılamadı"); }
    };
    setSpeaker(true);
  }

  /* 6) grup arama ekrani (#callOverlay.grp-on) */
  function decorateGroup() {
    var ov = $("callOverlay"); if (!ov || ov.classList.contains("hidden") || !ov.classList.contains("grp-on")) return;
    css();
    var bar = ov.querySelector(".call-bar");
    if (bar && !$("cv3GrpCC")) {
      var cc = document.createElement("button"); cc.className = "cbtn cv3-grp-cc"; cc.id = "cv3GrpCC"; cc.type = "button"; cc.title = "Canlı çeviri"; cc.textContent = "CC";
      cc.onclick = function (e) { e.preventDefault(); e.stopPropagation(); toggleCC(); };
      bar.insertBefore(cc, bar.firstChild);
    }
    if (bar && !$("cv3GrpAdd")) {
      var ad = document.createElement("button"); ad.className = "cbtn"; ad.id = "cv3GrpAdd"; ad.type = "button"; ad.title = "Kişi Ekle"; ad.textContent = "＋ Kişi Ekle";
      ad.onclick = function (e) { e.preventDefault(); e.stopPropagation(); openPicker(); };
      bar.insertBefore(ad, $("cv3GrpCC") ? $("cv3GrpCC").nextSibling : bar.firstChild);
    }
    if (!$("cv3GrpStrip")) {
      var s = document.createElement("div"); s.id = "cv3GrpStrip"; s.className = "cv3-strip"; ov.appendChild(s);
    }
    var names = [];
    ov.querySelectorAll(".tile-name").forEach(function (n) { var t = (n.textContent || "").trim(); if (t && names.indexOf(t) < 0) names.push(t); });
    var s2 = $("cv3GrpStrip");
    if (s2) { var html = stripHTML(names) + pendingHTML(); if (s2.innerHTML !== html) s2.innerHTML = html; }
    markCC();
  }

  /* 7) izleyici */
  function scan() {
    var w = $("cv2Wrap"); if (w) decorate1(w);
    decorateGroup();
    try {
      var ovg = $("callOverlay");
      var grpOn = !!(ovg && !ovg.classList.contains("hidden") && ovg.classList.contains("grp-on"));
      document.body.classList.toggle("cv3-call", !!(w || grpOn));
      var ct = $("capToggle");
      if ((w || grpOn) && ct) ct.style.setProperty("display", "none", "important");
    } catch (e) {}
    if (!w) { var oa = document.getElementById("cv2Audio"); if (oa) { try { oa.style.setProperty("max-width","100vw"); } catch(e){} } }
    var sub = $("cv3Sub"), tm = $("cv2Timer"), tt = $("cv2Title");
    if (sub) {
      var k = (($("cv2Remote") || window.__p2pCallKind === "video") ? "Video Görüşmesi" : "Sesli Arama");
      var s = k + (tm ? " · " + (tm.textContent || "00:00") : "");
      if (sub.textContent !== s) sub.textContent = s;
    }
    if (tt) { var st = $("cv3Strip"); if (st && !st.__n) { var t2 = (tt.textContent || "").trim(); if (t2) { st.innerHTML = stripHTML([t2, "Siz"]); st.__n = 1; } } }
    markCC();
  }
  try { css(); } catch (e) {}
  setInterval(scan, 700);
  try { new MutationObserver(function () { setTimeout(scan, 60); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); } catch (e) {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
