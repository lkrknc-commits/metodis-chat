/* ==========================================================
   Modül: Görüşme kaydı (sesli uyarı + karşı taraf onayı),
          gizlilik izinleri ve grup katılım bildirimi
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const PROF = "p2p_profile_v2";
  const prof = () => LS.get(PROF, {}) || {};
  const setProf = p => LS.set(PROF, p);
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : null);

  const PERMS = {
    allowVideo: true,     // karşı taraf video kaydetsin
    allowScreenshot: true,
    allowAudio: true
  };
  function perms() { const p = prof(); return Object.assign({}, PERMS, p.recPerms || {}); }

  /* ---------- sesli uyarı ---------- */
  function announce(text) {
    try {
      if (!window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "tr-TR"; u.rate = 1; u.volume = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
    try { if (window.SND && window.SND.tone) { window.SND.tone(880, 0, .18, "square", .25); window.SND.tone(660, .22, .22, "square", .25); } } catch (e) {}
  }

  /* ---------- kayıt ---------- */
  const REC = { mr: null, chunks: [], on: false, pendingId: null };
  function callOn() { const ov = $("callOverlay"); return !!(ov && !ov.classList.contains("hidden")); }
  function isGroupCall() {
    try { const cid = (window.__p2pCallChatId && window.__p2pCallChatId()) || ""; return cid.indexOf("g:") === 0; }
    catch (e) { return false; }
  }
  function amGroupAdmin() {
    try { return !!(window.__p2pIsGroupCreator && window.__p2pIsGroupCreator()); } catch (e) { return false; }
  }

  function startRecordingLocal() {
    try {
      const stream = (window.__p2pCallStream && window.__p2pCallStream()) || null;
      const parts = [];
      if (stream && window.MediaRecorder) {
        const mr = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ? "video/webm;codecs=vp9,opus" : "video/webm" });
        mr.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
        mr.onstop = () => {
          const blob = new Blob(parts, { type: "video/webm" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = "p2p-kayit-" + Date.now() + ".webm";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          toastMsg("Kayıt tamamlandı, dosya indirildi", "ok");
        };
        mr.start(1000);
        REC.mr = mr; REC.on = true; REC.chunks = parts;
        setRecBtn(true);
        toastMsg("🔴 Kayıt başladı", "ok");
        return true;
      }
    } catch (e) {}
    toastMsg("Bu cihazda kayıt desteklenmiyor", "err");
    return false;
  }
  function stopRecordingLocal() {
    try { if (REC.mr && REC.mr.state !== "inactive") REC.mr.stop(); } catch (e) {}
    REC.mr = null; REC.on = false; setRecBtn(false);
  }
  function setRecBtn(on) {
    const b = $("recBtn"); if (!b) return;
    b.classList.toggle("rec-on", !!on);
    b.textContent = on ? "⏹️" : "⏺️";
  }

  /* ---------- kayıt isteği akışı ---------- */
  function requestRecord() {
    if (!callOn()) return toastMsg("Kayıt yalnızca görüşme sırasında başlatılabilir", "err");
    if (REC.on) { stopRecordingLocal(); return; }
    const group = isGroupCall(), admin = amGroupAdmin();
    if (group && admin) {                 // grup admini istisnası: onay gerekmez
      announce("Dikkat! Görüntü kaydı başlatılacaktır.");
      setTimeout(() => startRecordingLocal(), 1200);
      return;
    }
    const pr = perms();
    if (!pr.allowVideo) return toastMsg("Kullanıcı video kaydına izin vermiyor", "err");
    // karşı taraf onayı iste
    REC.pendingId = "rec-" + Date.now();
    if (window.__p2pBroadcast) window.__p2pBroadcast({ t: "rec-ask", pid: REC.pendingId, from: (prof().id || ""), name: prof().nick || "Kişi" });
    announce("Dikkat! Görüntü kaydı başlatılacaktır.");
    showOwnWaiting();
  }
  function showOwnWaiting() {
    let m = $("recWaitModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "recWaitModal"; m.className = "modal";
      m.innerHTML = '<div class="sheet glass narrow center"><div class="sheet-body">' +
        '<div class="rec-pulse">⏺️</div><h3>Karşı tarafın onayı bekleniyor…</h3>' +
        '<p class="muted">Onay verilmeden kayıt başlamaz.</p>' +
        '<button class="btn ghost block" id="recWaitCancel">Vazgeç</button></div></div>';
      document.body.appendChild(m);
      $("recWaitCancel").onclick = () => { m.classList.add("hidden"); REC.pendingId = null; };
    }
    m.classList.remove("hidden");
  }
  function onRecAsk(rid, d) {
    if (REC.on) return;
    let m = $("recAskModal");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "recAskModal"; m.className = "modal";
    m.innerHTML = '<div class="sheet glass narrow center"><div class="sheet-body">' +
      '<div class="rec-pulse">⏺️</div>' +
      '<h3>' + esc(d.name || "Karşı taraf") + ' bu görüntülü görüşmeyi kaydetmek istiyor.</h3>' +
      '<p class="muted">Onaylıyor musunuz?</p>' +
      '<div class="confirm-row"><button class="btn danger" id="recNo">❌ Reddet</button>' +
      '<button class="btn primary" id="recYes">✅ Onayla</button></div></div></div>';
    document.body.appendChild(m);
    $("recNo").onclick = () => { m.remove(); if (window.__p2pSendTo) window.__p2pSendTo(rid, { t: "rec-answer", pid: d.pid, ok: false }); };
    $("recYes").onclick = () => { m.remove(); if (window.__p2pSendTo) window.__p2pSendTo(rid, { t: "rec-answer", pid: d.pid, ok: true }); };
  }
  function onRecAnswer(rid, d) {
    const w = $("recWaitModal"); if (w) w.classList.add("hidden");
    if (!d.ok) { REC.pendingId = null; return toastMsg("Karşı taraf kaydı reddetti", "err"); }
    toastMsg("Kayıt onaylandı, başlıyor", "ok");
    setTimeout(() => startRecordingLocal(), 600);
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------- gizlilik izinleri ---------- */
  function installPerms() {
    const tab = $("tabSec"); if (!tab || $("recPermsBlock")) return;
    const p = perms();
    const blk = document.createElement("div");
    blk.id = "recPermsBlock"; blk.className = "notify-block";
    blk.innerHTML =
      '<div class="label-mini" style="margin-bottom:6px">Kayıt ve gizlilik izinleri</div>' +
      row("permVideo", "Karşı taraf video kaydetsin", p.allowVideo) +
      row("permShot", "Karşı taraf ekran görüntüsü alsın", p.allowScreenshot) +
      row("permAudio", "Karşı taraf ses kaydı alsın", p.allowAudio);
    tab.appendChild(blk);
    function row(id, label, val) {
      return '<div class="row-between"><span class="label-mini">' + label + '</span>' +
        '<label class="switch"><input type="checkbox" id="' + id + '"' + (val ? " checked" : "") + '><span></span></label></div>';
    }
    const save = () => {
      const q = prof();
      q.recPerms = { allowVideo: $("permVideo").checked, allowScreenshot: $("permShot").checked, allowAudio: $("permAudio").checked };
      setProf(q); toastMsg("Gizlilik izinleri güncellendi", "ok");
    };
    ["permVideo", "permShot", "permAudio"].forEach(id => { $(id).onchange = save; });
  }

  /* ---------- gruba katılım bildirimi ---------- */
  function groupConsent(name, onOk) {
    let m = $("grpConsentModal");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "grpConsentModal"; m.className = "modal";
    m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Grup Gizlilik Bildirimi</h2></header>' +
      '<div class="sheet-body"><p class="confirm-txt">⚠️ Bu gruba katıldığınızda <b>Grup Admini</b> tarafından video kaydı, ses kaydı ve ekran görüntüsü alınmasına izin vermiş olursunuz. Devam etmek istiyor musunuz?</p>' +
      '<p class="hint">Grup: ' + esc(name || "") + '</p>' +
      '<div class="confirm-row"><button class="btn ghost" id="gcNo">❌ Vazgeç</button>' +
      '<button class="btn primary" id="gcYes">✅ Devam Et ve Katıl</button></div></div></div>';
    document.body.appendChild(m);
    $("gcNo").onclick = () => m.remove();
    $("gcYes").onclick = () => { m.remove(); if (typeof onOk === "function") onOk(); };
  }
  window.P2PGroupConsent = groupConsent;

  // P2P paketleri
  const prev = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prev === "function") { try { prev(t, rid, d); } catch (e) {} }
    if (t === "rec-ask") onRecAsk(rid, d);
    else if (t === "rec-answer") onRecAnswer(rid, d);
  };

  /* ---------- düğme ---------- */
  function injectBtn() {
    const bar = document.querySelector(".call-bar");
    if (!bar || $("recBtn")) return;
    const b = document.createElement("button");
    b.className = "cbtn"; b.id = "recBtn"; b.title = "Kaydet";
    b.textContent = "⏺️";
    b.onclick = requestRecord;
    const hang = $("hangupBtn");
    if (hang) bar.insertBefore(b, hang); else bar.appendChild(b);
  }
  function boot() { injectBtn(); installPerms(); setInterval(() => { injectBtn(); installPerms(); }, 2000); }
  window.P2PRecorder = { requestRecord, stopRecordingLocal, groupConsent, perms };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
