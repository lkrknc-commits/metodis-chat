/* Metodis P2P - MODUL 2: UcTan Uca sifreli GitHub yedekleme (Cloudflare Worker koprusu)
   Sifre asla sunucuya gitmez; cihazda saklanmaz. Turetilmis CryptoKey (disa aktarilamaz) IndexedDB'de tutulur. */
(function () {
  "use strict";
  if (window.P2PCloudBackup) return;
  var CFG = window.P2P_CONFIG || {};
  var SB = (CFG.url || "https://uvzopmkttkcrtdlrkhmw.supabase.co").replace(/\/$/, "");
  var ANON = CFG.anonKey || "";
  var DB = "p2p_backup_db", ST = "kv", PART = 15 * 1024 * 1024;
  var SKIP = { p2p_tr_cache_v1: 1, p2p_tr_cache_v2: 1, p2p_ui_live_v1: 1, p2p_backup_try: 1, p2p_device_key: 1, p2p_upd_seen: 1, p2p_call_tr_on: 1 };

  function odb() { return new Promise(function (res) { try { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function (e) { var d = e.target.result; if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); } }); }
  async function kvGet(k) { var d = await odb(); if (!d) return null; return new Promise(function (r) { try { var q = d.transaction(ST, "readonly").objectStore(ST).get(k); q.onsuccess = function () { r(q.result === undefined ? null : q.result); }; q.onerror = function () { r(null); }; } catch (e) { r(null); } }); }
  async function kvSet(k, v) { var d = await odb(); if (!d) return false; return new Promise(function (r) { try { var t = d.transaction(ST, "readwrite"); t.objectStore(ST).put(v, k); t.oncomplete = function () { r(true); }; t.onerror = function () { r(false); }; } catch (e) { r(false); } }); }

  function b64(buf) { var u = new Uint8Array(buf), s = "", CH = 0x8000; for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(s); }
  function ub64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  async function sha256hex(u) { var d = await crypto.subtle.digest("SHA-256", u); return Array.from(new Uint8Array(d)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }

  async function deriveKey(pw, salt, iters) {
    var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iters || 600000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function deflate(u) { if (!("CompressionStream" in window)) return { f: 0, d: u }; try { var cs = new CompressionStream("deflate-raw"); var w = cs.writable.getWriter(); w.write(u); w.close(); var ab = await new Response(cs.readable).arrayBuffer(); return { f: 1, d: new Uint8Array(ab) }; } catch (e) { return { f: 0, d: u }; } }
  async function inflate(u, f) { if (!f) return u; try { var ds = new DecompressionStream("deflate-raw"); var w = ds.writable.getWriter(); w.write(u); w.close(); var ab = await new Response(ds.readable).arrayBuffer(); return new Uint8Array(ab); } catch (e) { throw new Error("DEFLATE"); } }

  /* Zarf: "P2PB1" | ver(1) | flags(1) | iters(4 BE) | salt(16) | iv(12) | sifreli veri */
  async function encryptBytes(pw, plain, key, saltIn, itersIn) {
    var salt = saltIn || crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var iters = itersIn || 600000;
    var k = key || await deriveKey(pw, salt, iters);
    var comp = await deflate(plain);
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, comp.d));
    var out = new Uint8Array(5 + 1 + 1 + 4 + 16 + 12 + ct.length);
    var o = 0; out.set(new TextEncoder().encode("P2PB1"), 0); o = 5;
    out[o++] = 1; out[o++] = comp.f;
    new DataView(out.buffer).setUint32(o, iters, false); o += 4;
    out.set(salt, o); o += 16; out.set(iv, o); o += 12; out.set(ct, o);
    return out;
  }
  function envHeader(buf) {
    var u = new Uint8Array(buf);
    if (u.length < 40 || new TextDecoder().decode(u.subarray(0, 5)) !== "P2PB1") throw new Error("FORMAT");
    var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    return { flags: u[6], iters: dv.getUint32(7, false), salt: u.subarray(11, 27), iv: u.subarray(27, 39), ct: u.subarray(39) };
  }
  async function decWithKey(k, h) {
    var pt; try { pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: h.iv }, k, h.ct)); } catch (e) { throw new Error("BAD_PASSWORD"); }
    pt = await inflate(pt, h.flags & 1);
    return new TextDecoder().decode(pt);
  }
  async function decryptBytes(pw, buf) {
    var h = envHeader(buf);
    var k = await deriveKey(pw, h.salt, h.iters);
    return decWithKey(k, h);
  }
  async function decryptBytesKey(key, buf) {
    var h = envHeader(buf);
    return decWithKey(key, h);
  }

  /* ---------- Toplama ---------- */
  async function ser(v) {
    if (v === null || v === undefined) return v;
    if (typeof v !== "object") return v;
    if (v instanceof Blob) { var ab = await v.arrayBuffer(); return { __blob: 1, type: v.type || "", data: b64(ab) }; }
    if (v instanceof ArrayBuffer) return { __ab: 1, data: b64(v) };
    if (ArrayBuffer.isView(v)) return { __ab: 1, data: b64(v.buffer) };
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length; i++) a.push(await ser(v[i])); return a; }
    var o = {}; for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) { try { o[k] = await ser(v[k]); } catch (e) {} } } return o;
  }
  function deser(v) {
    if (v === null || v === undefined) return v;
    if (typeof v !== "object") return v;
    if (v.__blob) return new Blob([ub64(v.data)], { type: v.type || "" });
    if (v.__ab) return ub64(v.data).buffer;
    if (Array.isArray(v)) return v.map(deser);
    var o = {}; for (var k in v) o[k] = deser(v[k]); return o;
  }
  async function dumpDb(name) {
    return new Promise(function (res) {
      var r; try { r = indexedDB.open(name); } catch (e) { return res(null); }
      r.onsuccess = async function () {
        var d = r.result, out = {};
        try {
          for (var i = 0; i < d.objectStoreNames.length; i++) {
            var sn = d.objectStoreNames[i];
            var rows = await new Promise(function (rr) { try { var q = d.transaction(sn, "readonly").objectStore(sn).getAll(); q.onsuccess = function () { rr(q.result || []); }; q.onerror = function () { rr([]); }; } catch (e) { rr([]); } });
            out[sn] = [];
            for (var j = 0; j < rows.length; j++) out[sn].push(await ser(rows[j]));
          }
        } catch (e) {}
        try { d.close(); } catch (e) {}
        res(out);
      };
      r.onerror = function () { res(null); };
    });
  }
  async function collectAll() {
    var out = { v: 1, at: Date.now(), ls: {}, idb: {} };
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (!k || k.indexOf("p2p_") !== 0 || SKIP[k]) continue; out.ls[k] = localStorage.getItem(k); } } catch (e) {}
    var names = [];
    try { if (indexedDB.databases) { var ds = await indexedDB.databases(); names = ds.map(function (d) { return d.name; }).filter(Boolean); } } catch (e) {}
    if (!names.length) names = ["p2p_files_v1", "p2p_status_db"];
    for (var n = 0; n < names.length; n++) { var nm = names[n]; if (nm.indexOf("p2p_") !== 0 || nm === DB || nm === "p2p_phone_db" || nm === "p2p_auth_db") continue; var dp = await dumpDb(nm); if (dp) out.idb[nm] = dp; }
    var dev = await kvGetNinja();
    if (dev) out.device = dev;
    return out;
  }
  async function kvGetNinja() { try { var d = await new Promise(function (res) { var r = indexedDB.open("p2p_phone_db", 1); r.onupgradeneeded = function (e) { var x = e.target.result; if (!x.objectStoreNames.contains("kv")) x.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; }); if (!d) return null; return await new Promise(function (r) { var q = d.transaction("kv", "readonly").objectStore("kv").get("device_key"); q.onsuccess = function () { r(q.result || null); }; q.onerror = function () { r(null); }; }); } catch (e) { return null; } }

  async function restoreAll(snap, mode) {
    if (!snap || typeof snap !== "object") throw new Error("EMPTY");
    var lsKeys = Object.keys(snap.ls || {});
    lsKeys.forEach(function (k) { try { localStorage.setItem(k, snap.ls[k]); } catch (e) {} });
    var dbs = Object.keys(snap.idb || {});
    for (var i = 0; i < dbs.length; i++) {
      var name = dbs[i], stores = snap.idb[name];
      await new Promise(function (res) {
        var r; try { r = indexedDB.open(name); } catch (e) { return res(); }
        r.onupgradeneeded = function (e) { var d = e.target.result; Object.keys(stores).forEach(function (sn) { if (!d.objectStoreNames.contains(sn)) d.createObjectStore(sn, { keyPath: "id" }); }); };
        r.onsuccess = async function () {
          var d = r.result;
          Object.keys(stores).forEach(function (sn) { if (!d.objectStoreNames.contains(sn)) { try { d.close(); var r2 = indexedDB.open(name, d.version + 1); r2.onupgradeneeded = function (e) { e.target.result.createObjectStore(sn, { keyPath: "id" }); }; r2.onsuccess = function () { d = r2.result; }; } catch (e) {} } });
          var t = d.transaction(Object.keys(stores), "readwrite");
          Object.keys(stores).forEach(function (sn) {
            var st = t.objectStore(sn);
            if (mode !== "merge") { try { st.clear(); } catch (e) {} }
            (stores[sn] || []).forEach(function (row) { try { st.put(deser(row)); } catch (e) {} });
          });
          t.oncomplete = function () { res(); }; t.onerror = function () { res(); };
        };
        r.onerror = function () { res(); };
      });
    }
    if (snap.device) { try { await new Promise(function (res) { var r = indexedDB.open("p2p_phone_db", 1); r.onupgradeneeded = function (e) { var x = e.target.result; if (!x.objectStoreNames.contains("kv")) x.createObjectStore("kv"); }; r.onsuccess = function () { var t = r.result.transaction("kv", "readwrite"); t.objectStore("kv").put(snap.device, "device_key"); t.oncomplete = function () { res(); }; t.onerror = function () { res(); }; }; r.onerror = function () { res(); }; }); } catch (e) {} }
  }

  /* ---------- Worker ---------- */
  function worker() { var w = CFG.backupWorker || localStorage.getItem("p2p_backup_worker") || ""; return String(w).replace(/\/$/, ""); }
  async function jwt() { try { var c = window.P2PCloud.client(); var r = await c.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ""; } catch (e) { return ""; } }
  function normPh(x) { var s = String(x || "").replace(/[\s\-().]/g, ""); if (!s) return ""; if (s.charAt(0) === "+") return "+" + s.slice(1).replace(/\D/g, ""); s = s.replace(/\D/g, ""); if (s.indexOf("00") === 0) return "+" + s.slice(2); if (s.charAt(0) === "0") return "+90" + s.slice(1); if (s.length === 10 && s.charAt(0) === "5") return "+90" + s; if (s.indexOf("90") === 0 && s.length === 12) return "+" + s; return "+" + s; }
  function kvGetP(k) { return new Promise(function (r) { try { var q = indexedDB.open("p2p_phone_db", 1); q.onupgradeneeded = function (e) { var x = e.target.result; if (!x.objectStoreNames.contains("kv")) x.createObjectStore("kv"); }; q.onsuccess = function () { try { var g = q.result.transaction("kv", "readonly").objectStore("kv").get(k); g.onsuccess = function () { r(g.result || null); }; g.onerror = function () { r(null); }; } catch (e) { r(null); } }; q.onerror = function () { r(null); }; } catch (e) { r(null); } }); }
  async function phone() { try { var v = await kvGetP("verified"); if (v && v.phone) return normPh(v.phone); } catch (e) {} try { var b = await kvGet("backup_phone"); if (b) return normPh(b); } catch (e) {} try { var b2 = await kvGetP("backup_phone"); if (b2) return normPh(b2); } catch (e) {} try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); return normPh(p.phone || ""); } catch (e) { return ""; } }
  async function wreq(method, path, body, ctype) {
    var tk = await jwt(), ph = await phone();
    if (!worker()) throw new Error("WORKER_URL");
    if (!tk) throw new Error("NO_SESSION");
    var r = await fetch(worker() + path, { method: method, headers: { "Authorization": "Bearer " + tk, "apikey": ANON, "x-p2p-phone": ph, "Content-Type": ctype || "application/octet-stream" }, body: body });
    if (r.status === 401) throw new Error("UNAUTHORIZED");
    if (r.status === 413) throw new Error("TOO_LARGE");
    if (r.status === 404) return null;
    if (!r.ok) { var em = ""; try { var jt = await r.text(); var jj = null; try { jj = JSON.parse(jt); } catch (e0) {} em = (jj && (jj.error || jj.message)) || String(jt || "").slice(0, 200); } catch (e0) {} throw new Error("HTTP_" + r.status + (em ? ": " + em : "")); }
    return r;
  }

  async function doBackup(pw, key, onProg) {
    var p = onProg || function () {};
    var snap = await collectAll();
    p(10, "Veriler toplandi");
    var js = JSON.stringify(snap);
    var ks0 = null; try { ks0 = await kvGet("keySalt"); } catch (e) {}
    var enc = await encryptBytes(pw || "", new TextEncoder().encode(js), key || null, ks0 && ks0.salt ? ub64(ks0.salt) : null, ks0 && ks0.iters ? ks0.iters : 600000);
    p(30, "Sifrelendi (" + Math.round(enc.length / 1024) + " KB)");
    var hash = await sha256hex(enc);
    var cfg = (await kvGet("cfg")) || {};
    if (cfg.lastHash === hash && cfg.lastAt) { p(100, "Degisiklik yok"); return { unchanged: true, hash: hash }; }
    var parts = [];
    for (var o = 0, i = 0; o < enc.length; o += PART, i++) { var ch = enc.subarray(o, Math.min(o + PART, enc.length)); parts.push({ n: String(i).padStart(3, "0"), hash: await sha256hex(ch), data: ch }); }
    var old = cfg.parts || {};
    for (var j = 0; j < parts.length; j++) { if (old[parts[j].n] === parts[j].hash) continue; var r = await wreq("PUT", "/backup/part?name=" + parts[j].n, parts[j].data); if (!r) throw new Error("PUT_FAIL"); p(30 + Math.round(50 * (j + 1) / parts.length), "Parca " + (j + 1) + "/" + parts.length); }
    var man = { v: 1, parts: parts.map(function (x) { return { name: x.n, size: x.data.length, sha256: x.hash }; }), totalSize: enc.length, sha256: hash, createdAt: new Date().toISOString(), partCount: parts.length };
    await wreq("PUT", "/backup/manifest", new TextEncoder().encode(JSON.stringify(man)), "application/json");
    var pm = {}; parts.forEach(function (x) { pm[x.n] = x.hash; });
    cfg.parts = pm; cfg.lastHash = hash; cfg.lastAt = Date.now(); await kvSet("cfg", cfg);
    await kvSet("last", { hash: hash, at: cfg.lastAt });
    for (var n in old) { if (!pm[n]) { try { await wreq("DELETE", "/backup/part?name=" + n); } catch (e) {} } }
    p(100, "Yedeklendi");
    return { ok: true, hash: hash, bytes: enc.length };
  }

  async function fetchBackupBytes() {
    var mr = await wreq("GET", "/backup/manifest"); if (!mr) throw new Error("NO_BACKUP");
    var man = await mr.json();
    var bufs = [];
    for (var i = 0; i < man.parts.length; i++) { var pr = await wreq("GET", "/backup/part?name=" + man.parts[i].name); if (!pr) throw new Error("MISSING_PART"); bufs.push(new Uint8Array(await pr.arrayBuffer())); }
    var total = bufs.reduce(function (a, b) { return a + b.length; }, 0), enc = new Uint8Array(total), off = 0;
    bufs.forEach(function (b) { enc.set(b, off); off += b.length; });
    if (await sha256hex(enc) !== man.sha256) throw new Error("CORRUPT");
    return enc;
  }
  async function doRestore(pw, saveKey) {
    var enc = await fetchBackupBytes();
    var h = null, js;
    try { h = envHeader(enc); js = await decryptBytes(pw, enc); } catch (e) { throw new Error(e.message === "BAD_PASSWORD" || e.message === "FORMAT" ? "BAD_PASSWORD" : e.message); }
    if (saveKey && h) { try { var k2 = await deriveKey(pw, h.salt, h.iters); await kvSet("key", k2); await kvSet("keySalt", { salt: b64(h.salt), iters: h.iters }); } catch (e) {} }
    var snap; try { snap = JSON.parse(js); } catch (e) { throw new Error("BAD_DATA"); }
    return snap;
  }
  async function doRestoreKey(key) {
    var enc = await fetchBackupBytes();
    var js; try { js = await decryptBytesKey(key, enc); } catch (e) { throw new Error(e.message === "BAD_PASSWORD" || e.message === "FORMAT" ? "BAD_PASSWORD" : e.message); }
    var snap; try { snap = JSON.parse(js); } catch (e) { throw new Error("BAD_DATA"); }
    return snap;
  }

  var BUSY = false;
  async function runPeriodic(force) {
    if (BUSY) return; var cfg = await kvGet("cfg"); if (!cfg || !cfg.enabled) return;
    var key = await kvGet("key"); if (!key) return;
    var per = { hourly: 3600e3, daily: 86400e3, weekly: 7 * 86400e3, yearly: 365 * 86400e3 }[cfg.period] || 86400e3;
    if (!force && Date.now() - (cfg.lastAt || 0) < per) return;
    if (navigator.onLine === false) return;
    BUSY = true; try { await doBackup("", key); } catch (e) { } finally { BUSY = false; }
  }

  /* ---------- Arayuz ---------- */
  var EYE_ON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/></svg>';
  var modal = null;
  function mk(tag, css, txt) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (txt !== undefined) e.textContent = txt; return e; }
  function openModal() {
    if (modal) { modal.style.display = "flex"; return; }
    modal = mk("div", "position:fixed;inset:0;z-index:99980;background:rgba(3,7,18,.72);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto");
    modal.id = "p2pCloudModal";
    var box = mk("div", "max-width:420px;width:100%;background:#131c2e;border:1px solid #233149;border-radius:14px;padding:18px;color:#e6edf7;font-family:system-ui,sans-serif");
    box.innerHTML = '<style>input[type=password]::-ms-reveal,input[type=password]::-ms-clear{display:none!important}</style>' + '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px"><h2 style="margin:0 0 4px;font-size:18px">Bulut Yedekleme</h2><button type="button" id="cbX" aria-label="Kapat" title="Kapat" style="flex:0 0 auto;width:36px;height:36px;border:1px solid #2b3b57;border-radius:8px;background:#0e1626;color:#e6edf7;font-size:18px;line-height:1;cursor:pointer;padding:0">✕</button></div>' +
      '<p style="margin:0 0 12px;font-size:13px;color:#9aa9c2">Uçtan uca şifreli. Şifre cihazdan çıkmaz.</p>' +
      '<label style="display:block;font-size:13px;margin:8px 0 4px">Bilgilerimi buluta kaydet</label>' +
      '<select id="cbPeriod" style="width:100%;padding:10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff"><option value="hourly">Her saat</option><option value="daily">Her gun</option><option value="weekly">Her hafta</option><option value="yearly">Yilda bir</option></select>' +
      '<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:10px 0"><input type="checkbox" id="cbEnable"> <span>Zaman araligi yedeklemesi acik</span></label>' +
      '<div id="cbPwBox">' +
      '<label style="display:block;font-size:13px;margin:8px 0 4px">Yedek sifresi (bir kez belirlenir)</label>' +
      '<div style="position:relative"><input type="text" id="cbPw1" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="En az 8 karakter" style="width:100%;box-sizing:border-box;padding:10px 48px 10px 10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff;-webkit-text-security:disc;text-security:disc">' +
      '<button type="button" class="cb-eye" data-eye="cbPw1" title="Sifreyi goster" aria-label="Sifreyi goster" aria-pressed="false" style="position:absolute;right:2px;top:50%;transform:translateY(-50%);width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:8px;color:#9aa9c2;cursor:pointer;padding:0">' + EYE_ON + '</button></div>' +
      '<div style="position:relative;margin-top:6px"><input type="text" id="cbPw2" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Sifre tekrar" style="width:100%;box-sizing:border-box;padding:10px 48px 10px 10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff;-webkit-text-security:disc;text-security:disc">' +
      '<button type="button" class="cb-eye" data-eye="cbPw2" title="Sifreyi goster" aria-label="Sifreyi goster" aria-pressed="false" style="position:absolute;right:2px;top:50%;transform:translateY(-50%);width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:8px;color:#9aa9c2;cursor:pointer;padding:0">' + EYE_ON + '</button></div>' +
      '<p style="font-size:12px;color:#9aa9c2;margin:6px 0 0">Bu sifre bu cihazda bir kez girilir; sonraki kayitlarda tekrar sorulmaz. Giris parolanizdan ayridir. Unutulan yedek sifresi geri alinamaz.</p>' +
      '</div>' +
      '<p id="cbPwSet" style="display:none;font-size:12px;color:#4ade80;margin:6px 0 0">Bulut sifresi bu cihazda kayitli. Tekrar sorulmaz.</p>' +
      '<label style="display:block;font-size:13px;margin:10px 0 4px">Telefon numarasi (yedek kimligi icin)</label>' +
      '<input type="tel" id="cbPhone" placeholder="+90 5xx xxx xx xx" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff">' +
      '<button id="cbSave" style="margin-top:12px;width:100%;padding:11px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600">Kaydet</button>' +
      '<button id="cbCancel" style="margin-top:8px;width:100%;padding:11px;border:0;border-radius:10px;background:#334155;color:#fff">Vazgec</button>' +
      '<hr style="border-color:#233149;margin:14px 0">' +
      '<button id="cbRestore" style="width:100%;padding:11px;border:0;border-radius:10px;background:#0f7b4f;color:#fff;font-weight:600">Buluttan bilgilerimi indir</button>' +
      '<p id="cbState" style="font-size:12px;color:#9aa9c2;margin:10px 0 0"></p>';
    try { if (!(window.CSS && CSS.supports && CSS.supports("-webkit-text-security", "disc"))) { box.querySelector("#cbPw1").type = "password"; box.querySelector("#cbPw2").type = "password"; } } catch (e) {}
    modal.appendChild(box);
    try { var _x = box.querySelector("#cbX"); if (_x) _x.onclick = function(){ try { modal.style.display = "none"; } catch(e){} }; } catch (e) {}
    modal.addEventListener("click", function (e) { if (e.target === modal) modal.style.display = "none"; });
    document.body.appendChild(modal);
    box.querySelector("#cbCancel").onclick = function () { modal.style.display = "none"; };
    box.querySelector("#cbSave").onclick = saveSettings;
    box.querySelector("#cbRestore").onclick = restoreUi;
    box.querySelectorAll("button[data-eye]").forEach(function (b) {
      b.onclick = function () {
        var inp = box.querySelector("#" + b.getAttribute("data-eye")); if (!inp) return;
        var show = b.getAttribute("aria-pressed") !== "true";
        if (inp.type === "password") { inp.type = show ? "text" : "password"; } else { inp.style.webkitTextSecurity = show ? "none" : "disc"; inp.style.textSecurity = show ? "none" : "disc"; }
        b.style.color = show ? "#60a5fa" : "#9aa9c2";
        b.title = show ? "Sifreyi gizle" : "Sifreyi goster";
        b.setAttribute("aria-label", b.title);
        b.setAttribute("aria-pressed", show ? "true" : "false");
        b.innerHTML = show ? EYE_OFF : EYE_ON;
      };
    });
    kvGet("cfg").then(function (c) { if (c) { box.querySelector("#cbPeriod").value = c.period || "daily"; box.querySelector("#cbEnable").checked = !!c.enabled; } });
    kvGet("key").then(function (k) { var pb = box.querySelector("#cbPwBox"), ps = box.querySelector("#cbPwSet"); if (k) { if (pb) pb.style.display = "none"; if (ps) ps.style.display = "block"; } });
    paintState();
    phone().then(function (ph) { var e = box.querySelector("#cbPhone"); if (e && ph) e.value = ph; });
  }
  async function paintState() {
    var st = document.getElementById("cbState"); if (!st) return;
    var l = await kvGet("last"); var cfg = await kvGet("cfg");
    if (l && l.at) { var d = Date.now() - l.at; st.textContent = "Son yedek: " + (d < 60000 ? "az once" : d < 3600000 ? Math.round(d / 60000) + " dk once" : Math.round(d / 3600000) + " saat once") + (cfg && cfg.period ? " - " + cfg.period : ""); } else st.textContent = "Henuz yedek yok.";
  }
  async function saveSettings() {
    var box = modal, st = box.querySelector("#cbState");
    var period = box.querySelector("#cbPeriod").value, en = box.querySelector("#cbEnable").checked;
    var phEl = box.querySelector("#cbPhone");
    var ph = normPh((phEl && phEl.value) || "");
    if (!/^\+[1-9]\d{7,14}$/.test(ph)) { st.textContent = "Telefon numarasi gerekli (or. +90 5xx xxx xx xx)."; return; }
    try { await kvSet("backup_phone", ph); } catch (e) {}
    var key = null; try { key = await kvGet("key"); } catch (e) {}
    if (!key) {
      var p1 = box.querySelector("#cbPw1").value, p2 = box.querySelector("#cbPw2").value;
      if (p1.length < 8) { st.textContent = "Sifre en az 8 karakter olmali."; return; }
      if (p1 !== p2) { st.textContent = "Sifreler eslesmiyor."; return; }
      try { var mr = await wreq("GET", "/backup/manifest"); if (mr) { var ok = confirm("Bulutta bu numaraya ait bir yedek var. Bu cihazdaki verilerle uzerine yazilsin mi?\nTamam = uzerine yaz\nIptal = vazgec (once 'Buluttan bilgilerimi indir'e basin)"); if (!ok) { st.textContent = "Iptal edildi. Once 'Buluttan bilgilerimi indir'e basin."; return; } } } catch (e0) {}
      st.textContent = "Anahtar uretiliyor (PBKDF2 600.000)...";
      var salt = crypto.getRandomValues(new Uint8Array(16));
      key = await deriveKey(p1, salt, 600000);
      await kvSet("key", key); await kvSet("keySalt", { salt: b64(salt), iters: 600000 });
    }
    var cfg0 = (await kvGet("cfg")) || {};
    await kvSet("cfg", { enabled: en, period: period, lastAt: cfg0.lastAt || 0, parts: cfg0.parts || {}, lastHash: cfg0.lastHash || "" });
    st.textContent = "Yedek aliniyor...";
    try {
      var r = await doBackup("", key, function (p, t) { st.textContent = t + " (" + p + "%)"; });
      try { box.querySelector("#cbPw1").value = ""; box.querySelector("#cbPw2").value = ""; } catch (e) {}
      st.textContent = r && r.ok ? "Yedek tamamlandi." : r && r.unchanged ? "Degisiklik yok, yedek guncel." : "Yedek durumu: " + JSON.stringify(r);
      var pb = box.querySelector("#cbPwBox"), ps = box.querySelector("#cbPwSet"); if (pb) pb.style.display = "none"; if (ps) ps.style.display = "block";
    } catch (e) { var m0 = String((e && e.message) || e); st.textContent = m0.indexOf("HTTP_400") === 0 ? "Hata: telefon numarasi eksik/gecersiz (400)." : "Hata: " + m0; }
  }
  async function restoreUi() {
    var st = modal.querySelector("#cbState");
    if (!(await phone())) { st.textContent = "Once telefon numarasini girip Kaydet'e basin."; return; }
    var key = null; try { key = await kvGet("key"); } catch (e) {}
    var pw = "";
    if (!key) { pw = prompt("Yedek sifrenizi girin:"); if (!pw) return; }
    var hasData = false; try { hasData = !!(localStorage.getItem("p2p_contacts") || localStorage.getItem("p2p_groups")); } catch (e) {}
    var mode = "overwrite";
    if (hasData) { mode = confirm("Cihazdaki mevcut veri silinsin mi? Tamam = uzerine yaz, Iptal = birlestir.") ? "overwrite" : "merge"; }
    try {
      st.textContent = "Indiriliyor ve cozuluyor...";
      var snap;
      if (key) {
        try { snap = await doRestoreKey(key); }
        catch (e4) { if ((e4 && e4.message) === "BAD_PASSWORD") { pw = prompt("Yedek sifrenizi girin:"); if (!pw) return; snap = await doRestore(pw, true); } else throw e4; }
      } else { snap = await doRestore(pw, true); }
      await restoreAll(snap, mode);
      st.textContent = "Geri yuklendi. Yeniden baslatiliyor...";
      setTimeout(function () { location.reload(); }, 600);
    } catch (e) {
      var m = String((e && e.message) || e);
      st.textContent = m === "BAD_PASSWORD" ? "Sifre hatali veya dosya bozuk." : m === "NO_BACKUP" ? "Bulutta yedek bulunamadi." : "Hata: " + m;
    }
  }

  function addIcon() {
    if (document.getElementById("cloudBackupBtn")) return;
    var host = document.querySelector(".side-head .side-actions") || document.querySelector(".side-head");
    if (!host) return;
    var b = document.createElement("button");
    b.id = "cloudBackupBtn"; b.className = "icon-btn"; b.title = "Bulut Yedek"; b.textContent = "\u2601";
    b.style.cssText = "font-size:17px";
    b.onclick = openModal;
    host.insertBefore(b, host.firstChild);
  }
  try { setInterval(addIcon, 2000); document.addEventListener("DOMContentLoaded", addIcon); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) runPeriodic(false); }); } catch (e) {}
  try { window.addEventListener("online", function () { runPeriodic(false); }); } catch (e) {}
  try { setInterval(function () { runPeriodic(false); }, 60000); } catch (e) {}

  window.P2PCloudBackup = { open: openModal, collectAll: collectAll, restoreAll: restoreAll, encryptBytes: encryptBytes, decryptBytes: decryptBytes, decryptBytesKey: decryptBytesKey, doBackup: doBackup, doRestore: doRestore, doRestoreKey: doRestoreKey, runPeriodic: runPeriodic, _setWorker: function (u) { localStorage.setItem("p2p_backup_worker", u); }, _b64: b64, _ub64: ub64 };
})();
