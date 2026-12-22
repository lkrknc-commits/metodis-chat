/* ==========================================================
   medya_onizleme_fix.js (v2)
   1) ONIZLEME: dosya secilince/suruklenince/yapistirilinca GONDERILMEZ.
      Yazi alaninin sag ustunde 62x62 kare onizleme cikar:
      foto -> gercek kucuk goruntu, video -> kare icinde kamera,
      diger -> kare icinde dosya turu yazisi (PDF, DOC...). X kaldirir;
      Enter veya Gonder'e basinca dosya yollanir.
   2) MEDYA: chatMediaUrl R2'yi oncelikli cozer ("r2:" oneki olmasa da);
      R2'de yoksa Supabase imzali adresine duser.
   3) CEKME: gelen/giden medya cihaza (IndexedDB) otomatik iner, kalir;
      ekran yerel blob'dan beslenir. R2'deki kopya erken SILINMEZ.
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pMedyaOnizlemeV2) return;
  window.__p2pMedyaOnizlemeV2 = 1;

  var DB_NAME = "p2p_files_v1", DB_VER = 1, STORE = "files";

  function toast(m, k) { try { if (typeof window.toast === "function") window.toast(m, k || "ok"); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function cfg() { return window.P2P_CONFIG || {}; }
  function r2Base() { var w = String(cfg().backupWorker || "").replace(/\/+$/, ""); return w ? w + "/media/" : ""; }
  function r2Enc(k) { return String(k).split("/").map(encodeURIComponent).join("/"); }
  function r2Url(path) {
    var b = r2Base(); if (!b) return "";
    var raw = String(path || "").replace(/^r2:/, "");
    return raw ? b + r2Enc(raw) : "";
  }

  /* ---- 0) chatMediaUrl: R2 oncelikli cozum + erken silmeyi durdur ---- */
  (function () {
    var tries = 0;
    function wrapUrl() {
      var C = window.P2PCloud;
      if (!C || typeof C.chatMediaUrl !== "function") return false;
      if (C.__p2pUrlV2) return true;
      var orig = C.chatMediaUrl.bind(C);
      var cache = {};
      C.chatMediaUrl = async function (path) {
        var p = String(path || "");
        if (!p) return "";
        var hit = cache[p];
        if (hit && Date.now() - hit.t < 300000) return hit.u;
        if (p.indexOf("r2:") === 0) {
          var u0 = r2Url(p);
          if (u0) { cache[p] = { u: u0, t: Date.now() }; return u0; }
        } else {
          var u = r2Url(p);
          if (u) {
            try {
              var r = await fetch(u);
              if (r && r.ok) {
                var b = await r.blob();
                if (b && b.size) { var bu = URL.createObjectURL(b); cache[p] = { u: bu, t: Date.now() }; return bu; }
              }
            } catch (e) {}
          }
        }
        try { var o = await orig(p); if (o) { cache[p] = { u: o, t: Date.now() }; return o; } } catch (e) {}
        return "";
      };
      C.__p2pUrlV2 = 1;
      return true;
    }
    function wrapDel() {
      var C = window.P2PCloud;
      if (!C || typeof C.deleteChatMedia !== "function") return false;
      if (C.__p2pDelV2) return true;
      var orig = C.deleteChatMedia;
      C.deleteChatMedia = function (path) {
        if (window.__p2pAllowDelete === true && typeof orig === "function") return orig.call(C, path);
        return Promise.resolve(false);
      };
      C.__p2pDelV2 = 1;
      return true;
    }
    if (!(wrapUrl() && wrapDel())) {
      var iv = setInterval(function () { tries++; if ((wrapUrl() && wrapDel()) || tries > 400) clearInterval(iv); }, 100);
    }
  })();

  /* ---- 1) ONIZLEME ---- */
  var CAM_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="#60a5fa" d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/></svg>';
  var X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="#fff" stroke-width="3.6" stroke-linecap="round" fill="none"/></svg>';
  var pending = [];

  function chatOpen() { var cv = $("chatView"); return !!(cv && !cv.classList.contains("hidden")); }

  function ensureCss() {
    if ($("p2pPrevCss")) return;
    var st = document.createElement("style"); st.id = "p2pPrevCss";
    st.textContent = [
      ".composer{position:relative}",
      "#p2pFilePreview{position:absolute;right:14px;bottom:calc(100% + 8px);display:flex;flex-direction:row-reverse;gap:8px;z-index:40;max-width:76%;overflow-x:auto;overflow-y:visible;padding:8px 2px 2px 2px}",
      ".p2p-pv{position:relative;flex:0 0 auto;width:62px;height:62px;border-radius:14px;background:#0f1b2d;border:1px solid rgba(120,160,220,.45);box-shadow:0 4px 14px rgba(0,0,0,.45)}",
      ".p2p-pv-in{width:100%;height:100%;border-radius:13px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#0f1b2d}",
      ".p2p-pv-in img{width:100%;height:100%;object-fit:cover;display:block}",
      ".p2p-pv-ext{font-weight:800;font-size:15px;letter-spacing:.4px;color:#ef4444;line-height:1}",
      ".p2p-pv-extwrap{display:flex;flex-direction:column;align-items:center;gap:5px}",
      ".p2p-pv-docico{width:16px;height:19px;border-radius:3px;border:1.6px solid #e5e7eb;position:relative}",
      ".p2p-pv-docico:after{content:'';position:absolute;left:2px;right:2px;top:5px;height:1.5px;background:#e5e7eb;box-shadow:0 4px 0 #e5e7eb}",
      ".p2p-pv-x{position:absolute;top:-7px;right:-7px;width:21px;height:21px;border-radius:50%;background:#ef4444;border:2px solid #0b1220;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;z-index:2}",
      ".p2p-pv-x svg{width:10px;height:10px;display:block}"
    ].join("\n");
    (document.head || document.documentElement).appendChild(st);
  }

  function extOf(name, mime) {
    var m = String(mime || ""), n = String(name || "");
    var i = n.lastIndexOf(".");
    if (i > -1 && n.length - i <= 6) return n.slice(i + 1).toUpperCase().slice(0, 4);
    if (m.indexOf("pdf") > -1) return "PDF";
    if (m.indexOf("word") > -1) return "DOC";
    if (m.indexOf("excel") > -1 || m.indexOf("sheet") > -1) return "XLS";
    if (m.indexOf("presentation") > -1 || m.indexOf("powerpoint") > -1) return "PPT";
    if (m.indexOf("zip") > -1 || m.indexOf("rar") > -1) return "ZIP";
    if (m.indexOf("text/") === 0) return "TXT";
    if (m.indexOf("audio/") === 0) return "SES";
    return "DOSYA";
  }

  function renderPreview() {
    var cv = $("chatView"); var comp = cv ? cv.querySelector(".composer") : null;
    if (!cv || !comp) return;
    ensureCss();
    var box = $("p2pFilePreview");
    if (!pending.length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement("div"); box.id = "p2pFilePreview"; comp.appendChild(box); }
    box.innerHTML = "";
    pending.forEach(function (p) {
      var cell = document.createElement("div"); cell.className = "p2p-pv";
      var inn = document.createElement("div"); inn.className = "p2p-pv-in";
      var t = (p.file && p.file.type) || "";
      if (t.indexOf("image/") === 0) {
        var im = document.createElement("img"); im.src = p.url; im.alt = ""; inn.appendChild(im);
      } else if (t.indexOf("video/") === 0) {
        inn.innerHTML = CAM_SVG;
      } else {
        var w = document.createElement("div"); w.className = "p2p-pv-extwrap";
        var ex = document.createElement("div"); ex.className = "p2p-pv-ext"; ex.textContent = extOf(p.file && p.file.name, t);
        var ic = document.createElement("div"); ic.className = "p2p-pv-docico";
        w.appendChild(ex); if (ex.textContent !== "SES") w.appendChild(ic);
        inn.appendChild(w);
      }
      cell.appendChild(inn);
      var x = document.createElement("button"); x.type = "button"; x.className = "p2p-pv-x"; x.title = "Kaldır"; x.setAttribute("aria-label", "Kaldır");
      x.innerHTML = X_SVG;
      x.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); removeAt(p); });
      cell.appendChild(x);
      box.appendChild(cell);
    });
  }
  function removeAt(p) {
    var i = pending.indexOf(p); if (i < 0) return;
    if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} }
    pending.splice(i, 1); renderPreview();
  }
  function clearPending() {
    pending.forEach(function (p) { if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} } });
    pending = [];
    var box = $("p2pFilePreview"); if (box) box.remove();
  }
  function queueFiles(files) {
    if (!chatOpen()) return;
    var arr = [].slice.call(files || []).filter(Boolean);
    if (!arr.length) return;
    arr.forEach(function (f) { var u = ""; try { u = URL.createObjectURL(f); } catch (e) {} pending.push({ file: f, url: u }); });
    renderPreview();
  }
  function sendPending() {
    var fi = $("fileInput");
    if (!fi || !pending.length) return false;
    var orig = fi.__p2pOrigChange;
    if (typeof orig !== "function") { toast("Dosya gönderilemedi (yenile)", "err"); return false; }
    var files = pending.map(function (p) { return p.file; });
    pending.forEach(function (p) { if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} } });
    pending = [];
    var box = $("p2pFilePreview"); if (box) box.remove();
    try {
      var dt = new DataTransfer();
      files.forEach(function (f) { dt.items.add(f); });
      fi.files = dt.files;
      orig.call(fi, { target: fi });
      try { fi.value = ""; } catch (e) {}
      return true;
    } catch (e) { toast("Dosya gönderilemedi", "err"); return false; }
  }

  function installInput() {
    var fi = $("fileInput");
    if (fi && !fi.__p2pPrevHooked && typeof fi.onchange === "function") {
      fi.__p2pOrigChange = fi.onchange;
      fi.__p2pPrevHooked = 1;
      fi.onchange = function () { queueFiles(fi.files); try { fi.value = ""; } catch (e) {} };
    }
    var sb = $("sendBtn");
    if (sb && !sb.__p2pSendOrig && typeof sb.onclick === "function") sb.__p2pSendOrig = sb.onclick;
    var mi = $("msgInput");
    if (mi && !mi.__p2pEnterHooked) {
      mi.__p2pEnterHooked = 1;
      mi.addEventListener("keydown", function (ev) {
        if (!pending.length) return;
        if (ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        var hadText = !!(mi.value && mi.value.trim());
        sendPending();
        if (hadText) { var sb2 = $("sendBtn"); var o = sb2 && sb2.__p2pSendOrig; if (typeof o === "function") { try { o.call(sb2, ev); } catch (e) {} } }
      }, true);
    }
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var sb = t.closest("#sendBtn");
    if (!sb || !pending.length) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    var mi = $("msgInput"); var had = !!(mi && mi.value && mi.value.trim());
    sendPending();
    if (had) { var o = sb.__p2pSendOrig; if (typeof o === "function") { try { o.call(sb, ev); } catch (e) {} } }
  }, true);
  document.addEventListener("drop", function (e) {
    var dt = e.dataTransfer;
    if (!dt || !dt.files || !dt.files.length || !chatOpen()) return;
    e.preventDefault(); e.stopPropagation();
    queueFiles(dt.files);
  }, true);
  document.addEventListener("paste", function (e) {
    if (!chatOpen() || !e.clipboardData) return;
    var items = [].slice.call(e.clipboardData.items || []).filter(function (i) { return i.kind === "file"; });
    if (!items.length) return;
    var files = items.map(function (i) {
      var f = i.getAsFile(); if (!f) return null;
      var ext = ((f.type || "").split("/")[1] || "png").replace("jpeg", "jpg");
      return new File([f], "ekran-" + Date.now() + "." + ext, { type: f.type });
    }).filter(Boolean);
    if (files.length) { e.preventDefault(); e.stopPropagation(); queueFiles(files); }
  }, true);

  var lastHead = "";
  setInterval(function () {
    installInput();
    if (!chatOpen() && pending.length) { clearPending(); return; }
    var nm = $("chatName"); var h = nm ? nm.textContent : "";
    if (h && lastHead && h !== lastHead && pending.length) clearPending();
    lastHead = h;
  }, 350);

  /* ---- 2) medyayi cihaza indir, IndexedDB'de tut, ekrana bagla ---- */
  var URLMAP = {}, BUSY = {}, LASTTRY = {};

  /* ---- eksik (404) medyayi hatirla: ayni anahtar 24 saat tekrar istenmez ---- */
  var MISS_KEY = "p2p_media_miss_v1", MISS_TTL = 24 * 60 * 60 * 1000, MISS = null;
  function missLoad() {
    if (MISS) return MISS;
    try { MISS = JSON.parse(localStorage.getItem(MISS_KEY) || "{}") || {}; } catch (e) { MISS = {}; }
    return MISS;
  }
  function missSave() {
    try {
      var m = missLoad(), ks = Object.keys(m);
      if (ks.length > 1500) { ks.sort(function (a, b) { return m[a] - m[b]; }); for (var i = 0; i < ks.length - 1200; i++) delete m[ks[i]]; }
      localStorage.setItem(MISS_KEY, JSON.stringify(m));
    } catch (e) {}
  }
  function missIs(mp) { var m = missLoad(), t = m[String(mp)]; return !!(t && Date.now() - t < MISS_TTL); }
  function missAdd(mp) { var m = missLoad(); m[String(mp)] = Date.now(); missSave(); }
  function idbOpen() {
    return new Promise(function (res) {
      try {
        var r = indexedDB.open(DB_NAME, DB_VER);
        r.onupgradeneeded = function () {
          try { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "id" }); } catch (e) {}
        };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function idbGetRec(fid) {
    return new Promise(function (res) {
      idbOpen().then(function (db) {
        if (!db) return res(null);
        try { var q = db.transaction(STORE, "readonly").objectStore(STORE).get(fid); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }
        catch (e) { res(null); }
      });
    });
  }
  function idbPutRec(rec) {
    return new Promise(function (res) {
      idbOpen().then(function (db) {
        if (!db) return res(false);
        try { var tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(rec); tx.oncomplete = function () { res(true); }; tx.onerror = function () { res(false); }; }
        catch (e) { res(false); }
      });
    });
  }
  function getTok() {
    try {
      if (window.P2PCloud && typeof P2PCloud.client === "function") {
        var c = P2PCloud.client(); if (!c) return Promise.resolve("");
        return c.auth.getSession().then(function (r) { return (r && r.data && r.data.session && r.data.session.access_token) || ""; }).catch(function () { return ""; });
      }
    } catch (e) {}
    return Promise.resolve("");
  }
  async function fetchMediaBlob(path) {
    if (!(window.P2PCloud && typeof P2PCloud.chatMediaUrl === "function")) return null;
    if (missIs(path)) return null;
    var hard = false;
    try {
      var url = await P2PCloud.chatMediaUrl(path);
      if (url) {
        var resp = await fetch(url);
        if (!resp.ok) { if (resp.status === 404 || resp.status === 400 || resp.status === 403) hard = true; var tok = await getTok(); if (tok) resp = await fetch(url, { headers: { Authorization: "Bearer " + tok } }); }
        if (resp.ok) { var b = await resp.blob(); if (b && b.size) return b; }
        else if (resp.status === 404 || resp.status === 400 || resp.status === 403) hard = true;
      }
    } catch (e) {}
    try {
      var u2 = r2Url(path);
      if (u2) { var r2 = await fetch(u2); if (r2.ok) { var b2 = await r2.blob(); if (b2 && b2.size) return b2; } else if (r2.status === 404 || r2.status === 400 || r2.status === 403) hard = true; }
    } catch (e) {}
    if (hard) missAdd(path);
    return null;
  }
  function urlFor(fid, blob) {
    if (URLMAP[fid]) return URLMAP[fid];
    var u = ""; try { u = URL.createObjectURL(blob); } catch (e) {}
    if (u) URLMAP[fid] = u;
    return u;
  }
  function attachDom(fid, blob, name) {
    var u = urlFor(fid, blob); if (!u) return;
    var nodes = document.querySelectorAll('[data-fid="' + String(fid).replace(/"/g, "") + '"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], tag = el.tagName;
      if (tag === "A") { if (name) el.setAttribute("download", name); if (el.getAttribute("href") !== u) el.href = u; }
      else if (tag === "IMG" || tag === "VIDEO" || tag === "AUDIO") { if (el.src !== u) el.src = u; }
    }
  }
  function scanMedia() {
    if (document.hidden) return;
    var M = window.__p2pMsgs; if (!M) return;
    Object.keys(M).forEach(function (cid) {
      (M[cid] || []).forEach(function (x) {
        if (!x || x.type !== "file" || !x.mediaPath || !x.fileId) return;
        var fid = String(x.fileId);
        if (BUSY[fid]) return;
        if (missIs(x.mediaPath)) return;
        if (LASTTRY[fid] && Date.now() - LASTTRY[fid] < 5000) return;
        BUSY[fid] = 1; LASTTRY[fid] = Date.now();
        (async function () {
          try {
            var rec = await idbGetRec(fid);
            var blob = rec && rec.blob;
            if (!blob) {
              blob = await fetchMediaBlob(x.mediaPath);
              if (blob) await idbPutRec({ id: fid, chatId: cid, name: x.name || "dosya", size: x.size || blob.size, mime: x.mime || blob.type || "application/octet-stream", blob: blob, ts: Date.now() });
            }
            if (blob) attachDom(fid, blob, x.name);
          } catch (e) {}
          finally { delete BUSY[fid]; }
        })();
      });
    });
  }
  setInterval(scanMedia, 15000);
  window.__p2pMedyaTara = scanMedia;
})();
