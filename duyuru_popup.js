/* Admin duyuru/bildirim popup'i — uygulama acikken gelen bildirimi gosterir, "Tamam" ile kapatilir */
(function () {
  "use strict";
  var SEEN_KEY = "p2p_duyuru_seen_v1";
  var queue = [], showing = false, lastPoll = 0;

  function seen() { try { var a = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function markSeen(id) {
    try { var a = seen(); if (a.indexOf(id) < 0) { a.push(id); if (a.length > 300) a = a.slice(-300); localStorage.setItem(SEEN_KEY, JSON.stringify(a)); } } catch (e) {}
  }
  function sb() { try { var C = window.P2PCloud; return (C && typeof C.client === "function") ? C.client() : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  function css() {
    if (document.getElementById("duyuruCss")) return;
    var st = document.createElement("style"); st.id = "duyuruCss";
    st.textContent =
      ".duy-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}" +
      ".duy-card{width:100%;max-width:380px;background:#131c2e;border:1px solid #233149;border-radius:18px;padding:22px 20px 18px;box-shadow:0 20px 60px rgba(0,0,0,.55);color:#e6edf7;font-family:inherit;text-align:center}" +
      ".duy-ico{width:56px;height:56px;border-radius:50%;margin:0 auto 12px;background:rgba(59,130,246,.16);border:1px solid rgba(59,130,246,.4);display:flex;align-items:center;justify-content:center;font-size:26px}" +
      ".duy-title{font-size:17px;font-weight:700;margin:0 0 8px;color:#f1f5fb;word-break:break-word}" +
      ".duy-body{font-size:14px;line-height:1.5;color:#b9c6da;white-space:pre-wrap;word-break:break-word;max-height:45vh;overflow:auto;margin-bottom:16px}" +
      ".duy-ok{display:block;width:100%;padding:12px 14px;border:0;border-radius:11px;background:#2563eb;color:#fff;font-size:15px;font-weight:600;cursor:pointer}" +
      ".duy-ok:active{transform:scale(.98)}";
    document.head.appendChild(st);
  }

  function showNext() {
    if (showing || !queue.length) return;
    var n = queue.shift(); showing = true;
    css();
    var ov = document.createElement("div"); ov.className = "duy-overlay"; ov.id = "duyuruOverlay";
    ov.innerHTML = '<div class="duy-card" role="dialog" aria-modal="true">' +
      '<div class="duy-ico">\uD83D\uDD14</div>' +
      '<h3 class="duy-title">' + esc(n.title || "Bildirim") + "</h3>" +
      (n.body ? '<div class="duy-body">' + esc(n.body) + "</div>" : '<div class="duy-body" style="display:none"></div>') +
      '<button class="duy-ok" id="duyuruOk" type="button">Tamam</button></div>';
    document.body.appendChild(ov);
    function close() {
      try { ov.remove(); } catch (e) {}
      try { markSeen(n.id); } catch (e) {}
      showing = false;
      setTimeout(showNext, 150);
    }
    var btn = ov.querySelector("#duyuruOk");
    if (btn) btn.onclick = close;
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
  }

  async function poll() {
    try {
      if (document.hidden) return;
      var c = sb(); if (!c) return;
      var ss = await c.auth.getSession();
      if (!ss || !ss.data || !ss.data.session) return;
      var r = await c.from("notifications").select("id,title,body,kind,created_at").order("created_at", { ascending: false }).limit(10);
      if (r.error || !r.data || !r.data.length) return;
      var sn = seen(), now = Date.now();
      var fresh = [];
      for (var i = r.data.length - 1; i >= 0; i--) {
        var x = r.data[i]; if (!x || !x.id) continue;
        if (sn.indexOf(x.id) >= 0) continue;
        var t = Date.parse(x.created_at || ""); if (!isNaN(t) && (now - t) > 14 * 86400000) { markSeen(x.id); continue; }
        fresh.push(x);
      }
      if (!fresh.length) return;
      for (var j = 0; j < fresh.length; j++) { if (!queue.some(function (q) { return q.id === fresh[j].id; })) queue.push(fresh[j]); }
      showNext();
    } catch (e) {}
  }

  try { setInterval(poll, 20000); } catch (e) {}
  try { setTimeout(poll, 3500); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); }); } catch (e) {}
  try { window.addEventListener("online", function () { poll(); }); } catch (e) {}
  try { window.P2PDuyuru = { poll: poll }; } catch (e) {}
})();
