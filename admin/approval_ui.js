/* ==========================================================
   approval_ui.js — Admin paneli: "Yeni kayitlar icin admin onayi"
   onay kutusu + Kullanicilar sekmesinde kirmizi bekleyen sayaci
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pApprovalUi) return; window.__p2pApprovalUi = 1;

  var CFG = window.P2P_CONFIG || {};
  if (!CFG.url || !window.supabase) return;
  var sb = null;
  try { sb = window.supabase.createClient(CFG.url, CFG.anonKey); } catch (e) { return; }
  window.__apSb = sb;

  function $(id) { return document.getElementById(id); }

  function css() {
    if ($("apCss")) return;
    var st = document.createElement("style"); st.id = "apCss";
    st.textContent =
      "#apRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:12px 14px;margin:0 0 12px}" +
      "#apRow label{display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer;flex:1;min-width:220px}" +
      "#apRow input[type=checkbox]{width:20px;height:20px;accent-color:#25d366;cursor:pointer}" +
      "#apMsg{font-size:12px;opacity:.8}" +
      "#apBadge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;margin-left:7px;border-radius:999px;background:#e11d48;color:#fff;font-size:11px;font-weight:700;line-height:1;vertical-align:middle;box-shadow:0 0 0 2px rgba(225,29,72,.35)}" +
      "#apBadge.hidden{display:none!important}";
    document.head.appendChild(st);
  }

  function injectRow() {
    css();
    if ($("apRow")) return;
    var pane = $("pane-users"); if (!pane) return;
    var row = document.createElement("div"); row.id = "apRow";
    row.innerHTML = '<label><input type="checkbox" id="apChk"><span>Yeni kayitlar icin admin onayi gerekli</span></label><span id="apMsg"></span>';
    var stats = $("stats");
    if (stats && stats.parentNode) stats.parentNode.insertBefore(row, stats);
    else pane.insertBefore(row, pane.firstChild);
    $("apChk").addEventListener("change", save);
  }

  async function loadSetting() {
    var chk = $("apChk"); if (!chk) return;
    try {
      var r = await sb.rpc("p2p_require_approval");
      if (!r.error && typeof r.data === "boolean") chk.checked = r.data;
    } catch (e) {}
  }

  async function save() {
    var chk = $("apChk"), msg = $("apMsg");
    if (!chk) return;
    var want = !!chk.checked;
    chk.disabled = true; if (msg) msg.textContent = "Kaydediliyor...";
    try {
      var r = await sb.rpc("admin_set_require_approval", { p_on: want });
      if (r.error) throw r.error;
      if (msg) msg.textContent = want ? "Acik: yeni kayitlar admin onayi bekler." : "Kapali: yeni kayitlar otomatik onaylanir.";
      setTimeout(function () { if (msg) msg.textContent = ""; }, 4000);
    } catch (e) {
      chk.checked = !want;
      if (msg) msg.textContent = "Hata: " + (e.message || e);
    }
    chk.disabled = false;
  }

  function tabBtn() {
    return document.querySelector('.tabs .tab[data-tab="users"]') || document.querySelector('.tab[data-tab="users"]');
  }
  function injectBadge() {
    var b = tabBtn(); if (!b) return null;
    var el = $("apBadge");
    if (!el) {
      el = document.createElement("span"); el.id = "apBadge"; el.className = "hidden"; el.title = "Onay bekleyen kullanici";
      b.appendChild(el);
    }
    return el;
  }

  async function refreshBadge() {
    var el = injectBadge(); if (!el) return;
    try {
      var r = await sb.rpc("admin_stats");
      if (r.error) return;
      var d = r.data;
      if (Array.isArray(d)) d = d[0] || {};
      if (d && typeof d === "string") { try { d = JSON.parse(d); } catch (e) {} }
      var n = 0;
      if (d && d.pending != null) n = parseInt(d.pending, 10) || 0;
      if (n > 0) { el.textContent = n > 99 ? "99+" : String(n); el.classList.remove("hidden"); }
      else { el.textContent = ""; el.classList.add("hidden"); }
    } catch (e) {}
  }

  function boot() {
    injectRow(); injectBadge();
    loadSetting(); refreshBadge();
    setInterval(function () { injectRow(); refreshBadge(); }, 4000);
    // Kullanici listesi her yenilendiginde sayaci tazele
    var tb = document.querySelector("#uTable tbody");
    if (tb && window.MutationObserver) { try { new MutationObserver(refreshBadge).observe(tb, { childList: true, subtree: true }); } catch (e) {} }
    var rel = $("uReload"); if (rel) rel.addEventListener("click", function () { setTimeout(refreshBadge, 600); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
