/* ==========================================================
   Modül: Oturum çıkışı, bildirimler, ikon rozeti, sessiz mod
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const PROF = "p2p_profile_v2";
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : null);
  const prof = () => LS.get(PROF, {}) || {};
  const setProf = p => LS.set(PROF, p);

  function notifyOn() { const p = prof(); return !p.silent && p.notify !== false; }
  function silentOn() { return !!prof().silent; }

  /* ---------- ikon rozeti ---------- */
  async function refreshBadge() {
    try {
      const unread = LS.get("p2p_unread", {}) || {};
      const msg = Object.values(unread).reduce((a, b) => a + (+b || 0), 0);
      const missed = LS.get("p2p_missed_unread", 0) || 0;
      const total = msg + missed;
      window.__p2pBadgeTotal = total;
      if ("setAppBadge" in navigator) { total ? await navigator.setAppBadge(total) : await navigator.clearAppBadge(); }
      if (window.NativeBridge && window.NativeBridge.setBadge) { try { window.NativeBridge.setBadge(total); } catch (e) {} }
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Badge) {
        try { total ? await window.Capacitor.Plugins.Badge.set({ count: total }) : await window.Capacitor.Plugins.Badge.clear(); } catch (e) {}
      }
    } catch (e) {}
  }
  window.P2PRefreshBadge = refreshBadge;


  /* ---------- merkezi bildirim kapisi: arama her zaman; mesaj/medya/reaksiyon sadece sohbet ekrani kapaliyken ---------- */
  function p2pTrPanelOpen() {
    try {
      var tf = document.getElementById("trFlow");
      if (tf && tf.classList.contains("on")) return true;
      var tfc = document.getElementById("trFlowCall");
      if (tfc && !tfc.classList.contains("hidden") && (tfc.offsetWidth || tfc.offsetHeight || (tfc.getClientRects && tfc.getClientRects().length))) return true;
    } catch (e) {}
    return false;
  }
  window.__p2pNotifGate = function (kind, data) {
    try {
      var d = data || {};
      var kd = String(d.kind || d.type || d.group_kind || "");
      var isCall = String(kind || "").toLowerCase() === "call" || kd === "call" || /(^|[_:|])call($|[_:|])/i.test(kd) || !!d.call_room;
      if (isCall) return true;
      if (document.hidden) return true;
      if (p2pTrPanelOpen()) return false;
      if (window.__p2pChatScreenOpen && window.__p2pChatScreenOpen()) return false;
      if (data && window.__p2pChatOpenFor && window.__p2pChatOpenFor(d)) return false;
      return true;
    } catch (e) { return true; }
  };

  /* ---------- bildirim ---------- */
  async function notify(title, body, tag) {
    if (!notifyOn()) return false;
    try { if (tag !== "call" && window.__p2pNotifGate && !window.__p2pNotifGate("msg", {})) return false; } catch (e) {}
    try {
      if (window.NativeBridge && window.NativeBridge.notify) { window.NativeBridge.notify(title, body); return true; }
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) {
        await window.Capacitor.Plugins.LocalNotifications.schedule({ notifications: [{ title, body, id: Date.now() % 100000 }] });
        return true;
      }
      if ("Notification" in window) {
        if (Notification.permission === "default") await Notification.requestPermission();
        if (Notification.permission === "granted") {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.showNotification) reg.showNotification(title, { body, tag: tag || "p2p", badge: "icons/icon-192.png", icon: "icons/icon-192.png" });
          else new Notification(title, { body, tag });
          return true;
        }
      }
    } catch (e) {}
    return false;
  }
  window.P2PNotify = function (title, body, tag) {
    try { if (String(tag || "") !== "call" && window.__p2pNotifGate && !window.__p2pNotifGate("msg", {})) return Promise.resolve(false); } catch (e) {}
    return notify(title, body, tag);
  };

  /* ---------- sessiz mod ---------- */
  function applySilent() {
    const s = silentOn();
    try { if (window.SND && s) { /* zil çalmasın */ } } catch (e) {}
    document.documentElement.classList.toggle("silent-mode", s);
  }
  window.addEventListener("p2p-message", e => {
    const d = e.detail || {};
    if ((window.__p2pChatMutedPush && window.__p2pChatMutedPush(d)) || (window.__p2pChatOpenFor && window.__p2pChatOpenFor(d)) || (window.__p2pChatScreenOpen && window.__p2pChatScreenOpen()) || (window.__p2pNotifGate && !window.__p2pNotifGate("msg", d))) { refreshBadge(); return; }
    const _t = d.title || "Yeni mesaj", _b = d.body || "";
    if (window.P2PPushCevir) window.P2PPushCevir(_t, _b, function (tt, bb) { notify(tt || _t, bb || _b, d.tag); refreshBadge(); });
    else { notify(_t, _b, d.tag); refreshBadge(); }
  });
  window.addEventListener("p2p-call", e => {
    const d = e.detail || {};
    notify(d.title || "Gelen arama", d.body || "", "call");
  });

  /* ---------- profil anahtarları ---------- */
  function installSwitches() {
    const tab = $("tabSound") || $("tabSec") || $("tabProfile");
    if (!tab || $("notifySwitchRow")) return;
    const row = document.createElement("div");
    row.id = "notifySwitchRow";
    row.className = "notify-block";
    const p = prof();
    row.innerHTML =
      '<div class="row-between"><span class="label-mini">🔔 Bildirim ve Zil Sesleri</span>' +
        '<label class="switch"><input type="checkbox" id="swNotify" ' + (p.notify !== false ? "checked" : "") + '><span></span></label></div>' +
      '<div class="row-between"><span class="label-mini">🔕 Tamamen Sessiz Mod</span>' +
        '<label class="switch"><input type="checkbox" id="swSilent" ' + (p.silent ? "checked" : "") + '><span></span></label></div>';
    tab.appendChild(row);
    $("swNotify").onchange = e => { const q = prof(); q.notify = e.target.checked; setProf(q); toastMsg(e.target.checked ? "Bildirimler açık" : "Bildirimler kapalı", "ok"); };
    $("swSilent").onchange = e => {
      const q = prof(); q.silent = e.target.checked;
      if (e.target.checked) q.notify = false;
      setProf(q); applySilent();
      if ($("swNotify")) { $("swNotify").checked = q.notify !== false; }
      toastMsg(e.target.checked ? "Sessiz mod açık" : "Sessiz mod kapalı", "ok");
    };
  }

  /* ---------- çıkış ---------- */
  function logout() {
    let m = $("logoutModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "logoutModal"; m.className = "modal";
      m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Çıkış Yap</h2>' +
        '<button class="icon-btn" id="loCancel2">✕</button></header><div class="sheet-body">' +
        '<p class="confirm-txt">Oturumu kapatmak istediğinize emin misiniz?</p>' +
        '<div class="confirm-row"><button class="btn ghost" id="loCancel">Vazgeç</button>' +
        '<button class="btn danger" id="loOk">🚪 Çıkış Yap</button></div></div></div>';
      document.body.appendChild(m);
      const close = () => m.classList.add("hidden");
      $("loCancel").onclick = close; $("loCancel2").onclick = close;
      $("loOk").onclick = () => { close(); doLogout(); };
    }
    m.classList.remove("hidden");
  }
  async function doLogout() {
    try { sessionStorage.setItem("p2p_logged_out", "1"); } catch (e) {}
    try { if (window.P2PCloud && window.P2PCloud.leavePresence) await window.P2PCloud.leavePresence(); } catch (e) {}
    try { if (window.__p2pPeer && window.__p2pPeer.destroy) window.__p2pPeer.destroy(); } catch (e) {}
    try { if (window.P2PCloud && window.P2PCloud.signOut) await window.P2PCloud.signOut(); } catch (e) {}
    try {
      Object.keys(localStorage).forEach(k => {
        if (/^sb-/.test(k) || /auth-token/.test(k) || /supabase\.auth/.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    try { if (window.P2PAuth && window.P2PAuth.currentAccount) { /* noop */ } } catch (e) {}
    try { localStorage.removeItem("p2p_account"); } catch (e) {}
    try { localStorage.removeItem(PROF); } catch (e) {}
    try { localStorage.removeItem("p2p_session"); } catch (e) {}
    try { if ("clearAppBadge" in navigator) navigator.clearAppBadge(); } catch (e) {}
    try { location.replace(location.origin + location.pathname); } catch (e) { location.reload(); }
  }
  window.P2PLogout = logout;
  document.addEventListener("pointerdown", function (e) {
    var t = e.target;
    if (!t || !t.classList) return;
    if (t.id === "callOverlay") return;
    if (t.classList.contains("modal") || t.classList.contains("ovl") || t.id === "authOverlay") t.classList.add("hidden");
  }, true);

  function installLogoutBtn() {
    const modal = $("profileModal"); if (!modal) return;
    const sheet = modal.querySelector(".sheet"); if (!sheet) return;
    if ($("logoutBtn")) return;                     // zaten kurulu
    const p = prof();
    const row = document.createElement("div");
    row.id = "profTopBar"; row.className = "prof-topbar";
    row.innerHTML =
      '<div class="prof-topbar-me">' +
        '<div class="prof-topbar-name">' + escHtml(p.nick || "Kullanıcı") + '</div>' +
        '<div class="prof-topbar-sub">' + escHtml(p.username ? "@" + p.username : (p.email || "")) + '</div>' +
      '</div>' +
      '<button id="logoutBtn" class="btn danger xs" title="Oturumu kapat">🚪 Çıkış Yap</button>';
    // başlığın hemen altına, sekmelerin ÜSTÜNE yerleştir
    const head = sheet.querySelector(".sheet-head");
    if (head && head.nextSibling) sheet.insertBefore(row, head.nextSibling);
    else sheet.insertBefore(row, sheet.firstChild);
    $("logoutBtn").onclick = logout;
  }
  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function boot() {
    installSwitches(); installLogoutBtn(); refreshBadge(); applySilent();
    setInterval(refreshBadge, 8000);
    setInterval(() => { installSwitches(); installLogoutBtn(); }, 2500);
    try {
      if ("Notification" in window && Notification.permission === "default") {
        setTimeout(() => { try { Notification.requestPermission(); } catch (e) {} }, 4000);
      }
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
