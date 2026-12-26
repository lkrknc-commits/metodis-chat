/* Admin duyuru/bildirim popup'i (v2) — zengin içerik (resim/video), zamanlama, tekrar, silme */
(function () {
  "use strict";
  var SEEN_KEY = "p2p_duyuru_seen_v1";
  var queue = [], showing = false;

  function seen() { try { var a = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function markSeen(id) {
    try { var a = seen(); if (a.indexOf(id) < 0) { a.push(id); if (a.length > 600) a = a.slice(-600); localStorage.setItem(SEEN_KEY, JSON.stringify(a)); } } catch (e) {}
  }
  function sb() { try { var C = window.P2PCloud; return (C && typeof C.client === "function") ? C.client() : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  /* ---- zamanlama / tekrar hesabı ---- */
  function occurrence(n, now) {
    var cnt = parseInt(n.repeat_count || 1, 10); if (!(cnt > 0)) cnt = 1;
    var iv = parseInt(n.repeat_interval_minutes || 0, 10) || 0;
    var mode = n.repeat_mode || "interval";
    var start = Date.parse(n.scheduled_at || n.created_at || "");
    if (isNaN(start)) start = 0;
    if (!start) return { due: true, occ: 0 };
    if (now < start) return { due: false, occ: -1 };
    if (cnt <= 1 || iv <= 0) return { due: true, occ: 0 };
    var k;
    if (mode === "same_time") k = Math.floor((now - start) / (Math.max(1, Math.round(iv / 1440)) * 86400000));
    else k = Math.floor((now - start) / (iv * 60000));
    if (k < 0) k = 0;
    if (k >= cnt) return { due: false, occ: -1 };
    return { due: true, occ: k };
  }

  /* ---- HTML temizleyici (whitelist) ---- */
  var ALLOWED = { P: 1, DIV: 1, BR: 1, SPAN: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, FONT: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, HR: 1, IMG: 1, VIDEO: 1, SOURCE: 1, A: 1 };
  var KILL = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, FORM: 1, INPUT: 1, BUTTON: 1, LINK: 1, META: 1 };
  var ATTRS = { IMG: ["src", "alt", "class", "width", "height", "title"], VIDEO: ["src", "class", "width", "height", "controls", "muted", "playsinline", "poster", "loop", "autoplay", "preload"], SOURCE: ["src", "type"], A: ["href", "target", "rel"], FONT: ["size", "color", "face"] };
  var STYLE_OK = /^(color|background-color|font-size|font-family|font-weight|font-style|text-decoration|text-decoration-line|text-align|text-indent|float|margin|margin-left|margin-right|margin-top|margin-bottom|width|max-width|min-width|display|line-height|padding|padding-left|padding-right|border|border-radius|vertical-align|white-space|list-style-type)$/;

  function cleanStyle(el) {
    var st = el.getAttribute("style") || "", out = [];
    st.split(";").forEach(function (p) {
      var i = p.indexOf(":"); if (i < 0) return;
      var k = p.slice(0, i).trim().toLowerCase(), v = p.slice(i + 1).trim();
      if (!v || !STYLE_OK.test(k)) return;
      if (/url\s*\(|expression|javascript:|@import|behavior/i.test(v)) return;
      out.push(k + ":" + v);
    });
    if (out.length) el.setAttribute("style", out.join(";"));
    else el.removeAttribute("style");
  }
  function safeUrl(u) { u = String(u || "").trim(); return /^(https?:)?\/\//i.test(u) || /^\//.test(u) || /^mailto:/i.test(u) || /^tel:/i.test(u) ? u : ""; }
  function cleanNode(el) {
    var kids = [].slice.call(el.childNodes);
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) continue;
      if (n.nodeType !== 1) { n.parentNode.removeChild(n); continue; }
      var tag = n.tagName.toUpperCase();
      if (KILL[tag]) { n.parentNode.removeChild(n); continue; }
      if (!ALLOWED[tag]) { cleanNode(n); while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.parentNode.removeChild(n); continue; }
      var allow = (ATTRS[tag] || []).concat(["style", "class"]);
      for (var a = n.attributes.length - 1; a >= 0; a--) {
        var an = n.attributes[a].name.toLowerCase();
        if (allow.indexOf(an) < 0) { n.removeAttribute(n.attributes[a].name); continue; }
        if (an === "href" || an === "src" || an === "poster") {
          if (!safeUrl(n.getAttribute(an))) n.removeAttribute(an);
        }
        if (an === "class") {
          var cl = String(n.getAttribute("class") || "").split(/\s+/).filter(function (c) { return /^(nd-img-(left|right|center|full)|nd-vid)$/.test(c); });
          if (cl.length) n.setAttribute("class", cl.join(" ")); else n.removeAttribute("class");
        }
      }
      if (n.hasAttribute && n.hasAttribute("style")) cleanStyle(n);
      if (tag === "A") { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener noreferrer"); }
      if (tag === "IMG") { if (!n.getAttribute("src")) { n.parentNode.removeChild(n); continue; } }
      cleanNode(n);
    }
  }
  function sanitize(html) {
    try {
      var doc = new DOMParser().parseFromString("<div id='r'>" + html + "</div>", "text/html");
      var root = doc.getElementById("r");
      cleanNode(root);
      return root.innerHTML;
    } catch (e) { return esc(html); }
  }
  function bodyHtml(n) {
    if (n.html && /<[a-z]/i.test(String(n.html))) return sanitize(String(n.html));
    return esc(n.body || "").replace(/\n/g, "<br>");
  }

  function css() {
    if (document.getElementById("duyuruCss")) return;
    var st = document.createElement("style"); st.id = "duyuruCss";
    st.textContent =
      ".duy-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}" +
      ".duy-card{width:100%;max-width:440px;max-height:92vh;overflow:auto;background:#131c2e;border:1px solid #233149;border-radius:18px;padding:22px 20px 18px;box-shadow:0 20px 60px rgba(0,0,0,.55);color:#e6edf7;font-family:inherit;text-align:center}" +
      ".duy-ico{width:56px;height:56px;border-radius:50%;margin:0 auto 12px;background:rgba(59,130,246,.16);border:1px solid rgba(59,130,246,.4);display:flex;align-items:center;justify-content:center;font-size:26px}" +
      ".duy-title{font-size:17px;font-weight:700;margin:0 0 8px;color:#f1f5fb;word-break:break-word}" +
      ".duy-body{font-size:14px;line-height:1.55;color:#c7d3e6;word-break:break-word;max-height:55vh;overflow:auto;margin-bottom:16px;text-align:left}" +
      ".duy-body::after{content:\"\";display:block;clear:both}" +
      ".duy-body img{max-width:100%;height:auto;border-radius:10px}" +
      ".duy-body img.nd-img-left{float:left;max-width:48%;margin:4px 12px 8px 0}" +
      ".duy-body img.nd-img-right{float:right;max-width:48%;margin:4px 0 8px 12px}" +
      ".duy-body img.nd-img-center{display:block;margin:8px auto}" +
      ".duy-body img.nd-img-full{display:block;width:100%;margin:8px 0}" +
      ".duy-body video{max-width:100%;border-radius:10px;display:block;margin:8px auto;background:#000}" +
      ".duy-body hr{border:0;border-top:1px solid #2b3b57;margin:10px 0}" +
      ".duy-body a{color:#7fb2ff;text-decoration:underline}" +
      ".duy-body div{min-height:1em}" +
      ".duy-ok{display:block;width:100%;padding:12px 14px;border:0;border-radius:11px;background:#2563eb;color:#fff;font-size:15px;font-weight:600;cursor:pointer}" +
      ".duy-ok:active{transform:scale(.98)}";
    document.head.appendChild(st);
  }

  function showNext() {
    if (showing || !queue.length) return;
    var n = queue.shift(); showing = true;
    css();
    var ov = document.createElement("div"); ov.className = "duy-overlay"; ov.id = "duyuruOverlay";
    var bh = bodyHtml(n);
    ov.innerHTML = '<div class="duy-card" role="dialog" aria-modal="true">' +
      '<div class="duy-ico">\uD83D\uDD14</div>' +
      '<h3 class="duy-title">' + esc(n.title || "Bildirim") + "</h3>" +
      (bh ? '<div class="duy-body">' + bh + "</div>" : '<div class="duy-body" style="display:none"></div>') +
      '<button class="duy-ok" id="duyuruOk" type="button">Tamam</button></div>';
    document.body.appendChild(ov);
    function close() {
      try { ov.remove(); } catch (e) {}
      try { markSeen(n.__key); } catch (e) {}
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
      var r = await c.from("notifications").select("*").order("created_at", { ascending: false }).limit(30);
      if (r.error || !r.data || !r.data.length) return;
      var sn = seen(), now = Date.now(), fresh = [];
      for (var i = r.data.length - 1; i >= 0; i--) {
        var x = r.data[i]; if (!x || !x.id) continue;
        var info = occurrence(x, now);
        if (!info.due) continue;
        var key = x.id + "#" + info.occ;
        if (sn.indexOf(key) >= 0 || sn.indexOf(x.id) >= 0 && info.occ === 0) continue;
        if (!x.scheduled_at) {
          var t = Date.parse(x.created_at || "");
          if (!isNaN(t) && (now - t) > 14 * 86400000) { markSeen(key); continue; }
        }
        x.__key = key;
        fresh.push(x);
      }
      if (!fresh.length) return;
      for (var j = 0; j < fresh.length; j++) { if (!queue.some(function (q) { return q.__key === fresh[j].__key; })) queue.push(fresh[j]); }
      showNext();
    } catch (e) {}
  }

  try { setInterval(poll, 20000); } catch (e) {}
  try { setTimeout(poll, 3500); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); }); } catch (e) {}
  try { window.addEventListener("online", function () { poll(); }); } catch (e) {}
  try { window.P2PDuyuru = { poll: poll }; } catch (e) {}
})();
