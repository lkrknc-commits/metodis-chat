/* ==========================================================
   medya_onizleme_fix.js
   1) Dosya secilince HEMEN GONDERILMEZ: besteci ustunde kucuk
      onizleme cikar; yalniz Gonder'e basinca yollanir.
   2) Gelen/giden medya cihaza (IndexedDB) otomatik indirilir ve
      orada kalir; ekranda yerel blob'dan gosterilir.
   3) R2'deki kopya, alici cihaza inmeden SILINMEZ (erken silme
      kapatildi) - "dosya bulunamadi" hatasinin sebebi buydu.
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pMedyaOnizleme) return;
  window.__p2pMedyaOnizleme = 1;

  function toast(m, k) { try { if (typeof window.toast === "function") window.toast(m, k || "ok"); } catch (e) {} }
  function $(id) { return document.getElementById(id); }

  /* ---- 0) R2 erken silmeyi durdur ---- */
  (function () {
    var tries = 0;
    function wrap() {
      var C = window.P2PCloud;
      if (!C || C.__p2pNoEarlyDel) return !!C;
      if (typeof C.deleteChatMedia !== "function") return false;
      var orig = C.deleteChatMedia;
      C.deleteChatMedia = function (path) {
        if (window.__p2pAllowDelete === true && typeof orig === "function") return orig.call(C, path);
        return Promise.resolve(false);
      };
      C.__p2pNoEarlyDel = 1;
      return true;
    }
    if (!wrap()) {
      var iv = setInterval(function () { tries++; if (wrap() || tries > 200) clearInterval(iv); }, 100);
    }
  })();

  /* ---- 1) onizleme + Gonder'e basinca yolla ---- */
  var pending = [];

  function chatOpen() {
    var cv = $("chatView");
    return !!(cv && !cv.classList.contains("hidden"));
  }
  function clearPending() {
    pending.forEach(function (p) { if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} } });
    pending = [];
    var box = $("p2pFilePreview"); if (box) box.remove();
  }
  function renderPreview() {
    var cv = $("chatView");
    var comp = cv ? cv.querySelector(".composer") : null;
    if (!cv || !comp) return;
    var box = $("p2pFilePreview");
    if (!pending.length) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement("div");
      box.id = "p2pFilePreview";
      box.style.cssText = "display:flex;gap:8px;align-items:center;padding:8px 12px;overflow-x:auto;border-top:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03)";
      cv.insertBefore(box, comp);
    }
    box.innerHTML = "";
    var info = document.createElement("div");
    info.style.cssText = "font-size:11px;color:#9aa7b8;white-space:nowrap";
    info.textContent = "Önizleme · Gönder'e basınca yollanır";
    box.appendChild(info);
    pending.forEach(function (p, i) {
      var item = document.createElement("div");
      item.style.cssText = "position:relative;display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:8px;background:rgba(255,255,255,.06);flex:0 0 auto";
      var t = (p.file && p.file.type) || "";
      if (t.indexOf("image/") === 0) {
        var im = document.createElement("img"); im.src = p.url;
        im.style.cssText = "width:42px;height:42px;object-fit:cover;border-radius:6px"; item.appendChild(im);
      } else if (t.indexOf("video/") === 0) {
        var vd = document.createElement("video"); vd.src = p.url; vd.muted = true; vd.playsInline = true;
        vd.style.cssText = "width:42px;height:42px;object-fit:cover;border-radius:6px"; item.appendChild(vd);
      } else {
        var ic = document.createElement("div"); ic.textContent = "📄";
        ic.style.cssText = "font-size:22px;width:42px;text-align:center"; item.appendChild(ic);
      }
      var nm = document.createElement("div");
      nm.textContent = String((p.file && p.file.name) || "dosya").slice(0, 22);
      nm.style.cssText = "font-size:12px;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
      item.appendChild(nm);
      var x = document.createElement("button");
      x.type = "button"; x.textContent = "✕"; x.title = "Kaldır";
      x.style.cssText = "background:transparent;border:0;color:#f87171;font-size:14px;cursor:pointer;padding:0 2px";
      x.onclick = function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} }
        pending.splice(i, 1); renderPreview();
      };
      item.appendChild(x);
      box.appendChild(item);
    });
    box.scrollLeft = box.scrollWidth;
  }
  function queueFiles(files) {
    if (!chatOpen()) return;
    var arr = [].slice.call(files || []).filter(Boolean);
    if (!arr.length) return;
    arr.forEach(function (f) {
      var u = ""; try { u = URL.createObjectURL(f); } catch (e) {}
      pending.push({ file: f, url: u });
    });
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
      return true;
    } catch (e) {
      console.warn("sendPending", e); toast("Dosya gönderilemedi", "err"); return false;
    }
  }
  function installInput() {
    var fi = $("fileInput");
    if (!fi || fi.__p2pPrevHooked) return;
    var orig = fi.onchange;
    if (typeof orig !== "function") return; /* app.js hazir degil; sonra tekrar dene */
    fi.__p2pOrigChange = orig;
    fi.__p2pPrevHooked = 1;
    fi.onchange = function () { queueFiles(fi.files); try { fi.value = ""; } catch (e) {} };
    var sb = $("sendBtn");
    if (sb && !sb.__p2pPrevHooked) {
      var os = sb.onclick;
      sb.__p2pPrevHooked = 1;
      sb.onclick = function (ev) {
        if (pending.length && sendPending()) return;
        if (typeof os === "function") return os.call(this, ev);
      };
    }
  }
  /* surukle-birak ve yapistirma: dogrudan gondermesin, onizlemeye girsin */
  document.addEventListener("drop", function (e) {
    var dt = e.dataTransfer;
    if (!dt || !dt.files || !dt.files.length) return;
    if (!chatOpen()) return;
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

  /* sohbet degisince veya sohbet kapaninca onizlemeyi temizle */
  var lastHead = "";
  setInterval(function () {
    installInput();
    if (!chatOpen() && pending.length) { clearPending(); return; }
    var nm = $("chatName");
    var h = nm ? nm.textContent : "";
    if (h && lastHead && h !== lastHead && pending.length) clearPending();
    lastHead = h;
  }, 350);

  /* ---- 2) gelen/giden medyayi cihaza indir, yerelde sakla ---- */
  var URLMAP = {}, BUSY = {};
  function idbOpen() {
    return new Promise(function (res) {
      try {
        var r = indexedDB.open("p2p_files_v1", 1);
        r.onupgradeneeded = function () {
          try { if (!r.result.objectStoreNames.contains("files")) r.result.createObjectStore("files", { keyPath: "id" }); } catch (e) {}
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
        try {
          var q = db.transaction("files", "readonly").objectStore("files").get(fid);
          q.onsuccess = function () { res(q.result || null); };
          q.onerror = function () { res(null); };
        } catch (e) { res(null); }
      });
    });
  }
  function idbPutRec(rec) {
    return new Promise(function (res) {
      idbOpen().then(function (db) {
        if (!db) return res(false);
        try {
          var tx = db.transaction("files", "readwrite");
          tx.objectStore("files").put(rec);
          tx.oncomplete = function () { res(true); };
          tx.onerror = function () { res(false); };
        } catch (e) { res(false); }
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
    var url = await P2PCloud.chatMediaUrl(path);
    if (!url) return null;
    var resp = await fetch(url);
    if (!resp.ok) {
      var tok = await getTok();
      if (tok) resp = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
    }
    if (!resp.ok) return null;
    var b = await resp.blob();
    return (b && b.size) ? b : null;
  }
  function urlFor(fid, blob) {
    if (URLMAP[fid]) return URLMAP[fid];
    var u = ""; try { u = URL.createObjectURL(blob); } catch (e) {}
    if (u) URLMAP[fid] = u;
    return u;
  }
  function attachDom(x, blob) {
    var u = urlFor(x.fileId, blob); if (!u) return;
    var nodes = document.querySelectorAll('[data-fid="' + String(x.fileId).replace(/"/g, '') + '"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], tag = el.tagName;
      if (tag === "A") { if (x.name) el.setAttribute("download", x.name); if (el.getAttribute("href") !== u) el.href = u; }
      else if (tag === "IMG" || tag === "VIDEO" || tag === "AUDIO") { if (el.src !== u) el.src = u; }
    }
  }
  function scanMedia() {
    if (document.hidden) return;
    var M = window.__p2pMsgs; if (!M) return;
    var list = [];
    Object.keys(M).forEach(function (cid) {
      (M[cid] || []).forEach(function (x) {
        if (x && x.type === "file" && x.mediaPath && x.fileId) list.push({ x: x, cid: cid });
      });
    });
    list.forEach(function (it) {
      var x = it.x, fid = x.fileId;
      if (BUSY[fid]) return;
      BUSY[fid] = 1;
      (async function () {
        try {
          var rec = await idbGetRec(fid);
          var blob = rec && rec.blob;
          if (!blob) {
            blob = await fetchMediaBlob(x.mediaPath);
            if (blob) {
              await idbPutRec({ id: fid, chatId: it.cid, name: x.name || "dosya", size: x.size || blob.size, mime: x.mime || blob.type || "application/octet-stream", blob: blob, ts: Date.now() });
            }
          }
          if (blob) attachDom(x, blob);
        } catch (e) {}
        finally { delete BUSY[fid]; }
      })();
    });
  }
  setInterval(scanMedia, 2500);
  window.__p2pMedyaTara = scanMedia;
})();
