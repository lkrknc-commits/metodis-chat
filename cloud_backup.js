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

  // === P2PB2: Recovery Key destekli zarf (DEK/KEK) ===
  // Not: P2PB1 geri uyumluluk için korunur.
  async function deriveKeyBytes(pw, salt, iters) {
    var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw||""), "PBKDF2", false, ["deriveBits"]);
    var bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: iters || 600000, hash: "SHA-256" }, base, 256);
    return new Uint8Array(bits);
  }
  async function importAesGcmKey(rawBytes) {
    return crypto.subtle.importKey("raw", rawBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }
  async function aesGcmEncryptRaw(key, plainBytes, aadBytes) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: aadBytes || undefined }, key, plainBytes);
    return { iv: iv, ct: new Uint8Array(ct) };
  }
  async function aesGcmDecryptRaw(key, iv, ctBytes, aadBytes) {
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv, additionalData: aadBytes || undefined }, key, ctBytes);
    return new Uint8Array(pt);
  }
  function u32be(n){ return new Uint8Array([ (n>>>24)&255, (n>>>16)&255, (n>>>8)&255, n&255 ]); }
  function rdU32be(b,o){ return ((b[o]<<24)>>>0) + (b[o+1]<<16) + (b[o+2]<<8) + b[o+3]; }

  // P2PB2 format: 
  // 'P2PB2'(5) | ver(1) | flags(1) | itPw(4) | saltPw(16) | itRk(4) | saltRk(16) |
  // wivPw(12) | wctPw(48) | wivRk(12) | wctRk(48) | dataIv(12) | dataCt(...)
  // DEK is 32 bytes. Wrap ciphertext is always 48 bytes (32 + 16 tag).

  async function encryptBytes2(pw, rk, plainBytes, itPw, itRk) {
    var itersPw = itPw || 600000;
    var itersRk = itRk || 600000;
    var saltPw = crypto.getRandomValues(new Uint8Array(16));
    var saltRk = crypto.getRandomValues(new Uint8Array(16));

    var dek = crypto.getRandomValues(new Uint8Array(32));
    var kekPw = await importAesGcmKey(await deriveKeyBytes(pw||"", saltPw, itersPw));
    var kekRk = await importAesGcmKey(await deriveKeyBytes(rk||"", saltRk, itersRk));

    var aadPw = new TextEncoder().encode('wrap:pw');
    var aadRk = new TextEncoder().encode('wrap:rk');
    var w1 = await aesGcmEncryptRaw(kekPw, dek, aadPw);
    var w2 = await aesGcmEncryptRaw(kekRk, dek, aadRk);

    var dataKey = await importAesGcmKey(dek);
    var comp = await deflate(plainBytes);
    var aadData = new TextEncoder().encode('data');
    var d = await aesGcmEncryptRaw(dataKey, comp.d, aadData);

    var head = [];
    head.push(new TextEncoder().encode('P2PB2'));
    head.push(new Uint8Array([1, comp.f ? 1 : 0]));
    head.push(u32be(itersPw));
    head.push(saltPw);
    head.push(u32be(itersRk));
    head.push(saltRk);
    head.push(w1.iv);
    head.push(w1.ct);
    head.push(w2.iv);
    head.push(w2.ct);
    head.push(d.iv);
    head.push(d.ct);

    var total = head.reduce(function(a,b){return a + b.length;}, 0);
    var out = new Uint8Array(total);
    var off = 0;
    for (var i=0;i<head.length;i++){ out.set(head[i], off); off += head[i].length; }
    return out;
  }

  async function decryptBytes2WithPw(pw, encBytes) {
    return decryptBytes2(pw, null, encBytes);
  }
  async function decryptBytes2WithRk(rk, encBytes) {
    return decryptBytes2(null, rk, encBytes);
  }
  async function decryptBytes2(pw, rk, encBytes) {
    if (!(encBytes && encBytes.length > 5+1+1+4+16+4+16+12+48+12+48+12)) throw new Error('FORMAT');
    var off=0;
    var magic = new TextDecoder().decode(encBytes.slice(0,5));
    if (magic !== 'P2PB2') throw new Error('FORMAT');
    off=5;
    var ver = encBytes[off++];
    var flags = encBytes[off++];
    var f = flags & 1;
    var itPw = rdU32be(encBytes, off); off+=4;
    var saltPw = encBytes.slice(off, off+16); off+=16;
    var itRk = rdU32be(encBytes, off); off+=4;
    var saltRk = encBytes.slice(off, off+16); off+=16;
    var wivPw = encBytes.slice(off, off+12); off+=12;
    var wctPw = encBytes.slice(off, off+48); off+=48;
    var wivRk = encBytes.slice(off, off+12); off+=12;
    var wctRk = encBytes.slice(off, off+48); off+=48;
    var dataIv = encBytes.slice(off, off+12); off+=12;
    var dataCt = encBytes.slice(off);

    var dek=null;
    if (pw != null) {
      var kekPw = await importAesGcmKey(await deriveKeyBytes(pw||"", saltPw, itPw));
      try { dek = await aesGcmDecryptRaw(kekPw, wivPw, wctPw, new TextEncoder().encode('wrap:pw')); } catch(e) { dek=null; }
    }
    if (!dek && rk != null) {
      var kekRk = await importAesGcmKey(await deriveKeyBytes(rk||"", saltRk, itRk));
      dek = await aesGcmDecryptRaw(kekRk, wivRk, wctRk, new TextEncoder().encode('wrap:rk'));
    }
    if (!dek) throw new Error('BAD_PASSWORD');

    var dataKey = await importAesGcmKey(dek);
    var raw = await aesGcmDecryptRaw(dataKey, dataIv, dataCt, new TextEncoder().encode('data'));
    raw = await inflate(raw, f);
    return raw;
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
  async function wreq(method, path, body, ctype, phoneOverride) {
    var tk = await jwt(), ph = phoneOverride ? normPh(phoneOverride) : await phone();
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
    try { await contactsPush(); } catch (e) {}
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
  /* ---------- Rehber (kisiler) bulut senkronu ----------
     Telefon numarasindan turetilen anahtarla (PBKDF2) sifrelenir; P2PB1 zarfi kullanilir.
     Worker'da yedek alani icinde "rehber" parca adiyla durur: /backup/part?name=rehber */
  var REHBER_PART = "rehber";
  function rehberLs() {
    var o = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        if (k === "p2p_contacts" || k === "p2p_yerel_rehber_v1" || k.indexOf("p2p_contact_") === 0) o[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return o;
  }
  async function rehberKey() {
    try { var k = await kvGet("key"); if (k) { var ks = await kvGet("keySalt"); return { key: k, salt: ks && ks.salt ? ub64(ks.salt) : null, iters: (ks && ks.iters) || 600000 }; } } catch (e) {}
    return null;
  }
  async function contactsPush() {
    try {
      var ph = await phone(); if (!ph) return false;
      var ls = rehberLs(); if (!Object.keys(ls).length) return false;
      var payload = JSON.stringify({ v: 1, at: Date.now(), phone: ph, ls: ls });
      var enc = null, rk = await rehberKey();
      if (rk && rk.key) {
        enc = await encryptBytes("", new TextEncoder().encode(payload), rk.key, null, 600000);
      } else {
        var salt = crypto.getRandomValues(new Uint8Array(16));
        var key = await deriveKey(ph, salt, 150000);
        enc = await encryptBytes("", new TextEncoder().encode(payload), key, salt, 150000);
      }
      await wreq("PUT", "/backup/part?name=" + REHBER_PART, enc);
      try { localStorage.setItem("p2p_rehber_cloud_at", String(Date.now())); } catch (e) {}
      return true;
    } catch (e) { try { console.warn("[rehber-cloud]", e && e.message); } catch (e0) {} return false; }
  }
  function rehberBirlestir(ls) {
    var added = 0;
    if (!ls || typeof ls !== "object") return 0;
    try {
      var inC = JSON.parse(ls.p2p_contacts || "{}") || {};
      var curC = {}; try { curC = JSON.parse(localStorage.getItem("p2p_contacts") || "{}") || {}; } catch (e) {}
      var ch = 0;
      for (var id in inC) {
        if (!Object.prototype.hasOwnProperty.call(inC, id)) continue;
        if (!curC[id]) { curC[id] = inC[id]; ch++; }
        else if (inC[id] && inC[id].avatar && !curC[id].avatar) { curC[id].avatar = inC[id].avatar; ch++; }
      }
      if (ch) { localStorage.setItem("p2p_contacts", JSON.stringify(curC)); added += ch; }
    } catch (e) {}
    try {
      var inR = JSON.parse(ls.p2p_yerel_rehber_v1 || "[]") || [];
      var curR = []; try { curR = JSON.parse(localStorage.getItem("p2p_yerel_rehber_v1") || "[]") || []; } catch (e) {}
      var seen = {};
      curR.forEach(function (x) { var d = String((x && x.tel) || "").replace(/\D/g, ""); seen[d.slice(-10)] = 1; });
      var ch2 = 0;
      inR.forEach(function (x) { var d = String((x && x.tel) || "").replace(/\D/g, ""); var kk = d.slice(-10); if (d && !seen[kk]) { curR.push(x); seen[kk] = 1; ch2++; } });
      if (ch2) { localStorage.setItem("p2p_yerel_rehber_v1", JSON.stringify(curR)); added += ch2; }
    } catch (e) {}
    return added;
  }
  async function contactsPull(apply) {
    try {
      var ph = await phone(); if (!ph) return null;
      var r = await wreq("GET", "/backup/part?name=" + REHBER_PART); if (!r) return null;
      var buf = new Uint8Array(await r.arrayBuffer());
      var js = null, rk = await rehberKey();
      if (rk && rk.key) { try { js = await decryptBytesKey(rk.key, buf); } catch (e) { js = null; } }
      if (!js) { try { js = await decryptBytes(ph, buf); } catch (e2) { return null; } }
      var data = JSON.parse(js);
      if (apply && data && data.ls) { data.added = rehberBirlestir(data.ls); }
      return data;
    } catch (e) { return null; }
  }
  var REHBER_SON = 0, REHBER_BUSY = false, REHBER_RELOADED = false;
  async function autoContacts(force) {
    if (REHBER_BUSY) return; if (!force && Date.now() - REHBER_SON < 15000) return;
    REHBER_BUSY = true; REHBER_SON = Date.now();
    try {
      var ph = await phone(); if (!ph) return;
      var tk = await jwt(); if (!tk) return;
      var data = await contactsPull(true);
      if (data && data.added > 0) {
        try { window.dispatchEvent(new CustomEvent("p2p-contacts-updated", { detail: data })); } catch (e) {}
        try { if (window.P2PRehber && typeof window.P2PRehber.otoOku === "function") window.P2PRehber.otoOku(); } catch (e) {}
        var once = false; try { once = sessionStorage.getItem("p2p_rehber_reload") === "1"; } catch (e) {}
        if (!once && !REHBER_RELOADED) {
          REHBER_RELOADED = true;
          try { sessionStorage.setItem("p2p_rehber_reload", "1"); } catch (e) {}
          setTimeout(function () { try { location.reload(); } catch (e) {} }, 400);
        }
      }
    } catch (e) {} finally { REHBER_BUSY = false; }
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

  async function doRestorePw(pw) {
    var enc = await fetchBackupBytes();
    var raw;
    try {
      // P2PB2?
      if (enc && enc.length > 5 && new TextDecoder().decode(enc.slice(0,5)) === 'P2PB2') {
        raw = await decryptBytes2WithPw(pw||' ', enc);
      } else {
        raw = await decryptBytes(pw||'', enc);
      }
    } catch (e) { throw new Error(e.message === 'BAD_PASSWORD' || e.message === 'FORMAT' ? 'BAD_PASSWORD' : e.message); }
    var js = new TextDecoder().decode(raw);
    var snap; try { snap = JSON.parse(js); } catch (e) { throw new Error('BAD_DATA'); }
    return snap;
  }

  async function doRestoreRk(rk) {
    var enc = await fetchBackupBytes();
    var raw;
    try {
      if (enc && enc.length > 5 && new TextDecoder().decode(enc.slice(0,5)) === 'P2PB2') {
        raw = await decryptBytes2WithRk(rk||'', enc);
      } else {
        throw new Error('FORMAT');
      }
    } catch (e) { throw new Error(e.message === 'BAD_PASSWORD' || e.message === 'FORMAT' ? 'BAD_PASSWORD' : e.message); }
    var js = new TextDecoder().decode(raw);
    var snap; try { snap = JSON.parse(js); } catch (e) { throw new Error('BAD_DATA'); }
    return snap;
  }

  var BUSY = false;
  async function runPeriodic(force) {
    if (BUSY) return; var cfg = await kvGet("cfg"); if (!cfg || !cfg.enabled) return;
    var key = await kvGet("key"); if (!key) return;
    var per = { hourly: 3600e3, daily: 86400e3, weekly: 7 * 86400e3, yearly: 365 * 86400e3 }[cfg.period] || 86400e3;
    if (!force && Date.now() - (cfg.lastAt || 0) < per) return;
    if (BUSY || navigator.onLine === false) return;
    BUSY = true; try { await doBackup("", key); } catch (e) { } finally { BUSY = false; }
  }

  /* ---------- Arayuz ---------- */
  var EYE_ON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/></svg>';
  var modal = null, CLOUD_HAS = null;
  function mk(tag, css, txt) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (txt !== undefined) e.textContent = txt; return e; }
  function el(id) { try { return modal ? modal.querySelector("#" + id) : null; } catch (e) { return null; } }
  function showMode(m) {
    var map = { create: "cbCreate", login: "cbLogin", ready: "cbReady", fp: "cbFp" };
    Object.keys(map).forEach(function (k) { var e = el(map[k]); if (e) e.style.display = (k === m) ? "" : "none"; });
  }
  async function appEmail() { try { var c = window.P2PCloud.client(); var r = await c.auth.getUser(); return (r && r.data && r.data.user && r.data.user.email) || ""; } catch (e) { return ""; } }
  function fillIdentity() {
    var pe = el("cbPhone"), me = el("cbMail");
    phone().then(function (ph) { if (pe) pe.value = ph || ""; });
    appEmail().then(function (em) { if (me) me.value = em || ""; });
  }
  function pwErr(t) { var s = el("cbState"); if (s) s.textContent = t || ""; }
  async function checkCloud() {
    CLOUD_HAS = null;
    try { var mr = await wreq("GET", "/backup/manifest"); CLOUD_HAS = !!mr; } catch (e) { throw e; }
    return CLOUD_HAS;
  }
  function buildModal() {
    modal = mk("div", "position:fixed;inset:0;z-index:99980;background:rgba(3,7,18,.72);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto");
    modal.id = "p2pCloudModal";
    var box = mk("div", "max-width:420px;width:100%;background:#131c2e;border:1px solid #233149;border-radius:14px;padding:18px;color:#e6edf7;font-family:system-ui,sans-serif");
    var inp = 'style="width:100%;box-sizing:border-box;padding:10px 48px 10px 10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff;-webkit-text-security:disc;text-security:disc"';
    var lock = 'style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #233149;background:#0b1220;color:#9aa9c2" readonly';
    function eyeBtn(id) { return '<button type="button" class="cb-eye" data-eye="' + id + '" title="Şifreyi göster" aria-label="Şifreyi göster" aria-pressed="false" style="position:absolute;right:2px;top:50%;transform:translateY(-50%);width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:8px;color:#9aa9c2;cursor:pointer;padding:0">' + EYE_ON + '</button>'; }
    function pwField(id, ph) { return '<div style="position:relative;margin-top:6px"><input type="text" id="' + id + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + ph + '" ' + inp + '>' + eyeBtn(id) + '</div>'; }
    var L = function (t) { return '<div style="font-size:11px;color:#8fa3bf;letter-spacing:.06em;margin:10px 0 4px">' + t + '</div>'; };
    var B = function (id, bg, t, mt) { return '<button id="' + id + '" style="margin-top:' + (mt === undefined ? 10 : mt) + 'px;width:100%;padding:11px;border:0;border-radius:10px;background:' + bg + ';color:#fff;font-weight:600">' + t + '</button>'; };
    box.innerHTML = '<style>input[type=password]::-ms-reveal,input[type=password]::-ms-clear{display:none!important}</style>' +
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px"><h2 style="margin:0 0 4px;font-size:18px">Bulut Hesabı</h2><button type="button" id="cbX" aria-label="Kapat" title="Kapat" style="flex:0 0 auto;width:36px;height:36px;border:1px solid #2b3b57;border-radius:8px;background:#0e1626;color:#e6edf7;font-size:18px;line-height:1;cursor:pointer;padding:0">✕</button></div>' +
      '<p style="margin:0 0 10px;font-size:12px;color:#9aa9c2">Uçtan uca şifreli. Telefon ve e-posta uygulamadaki hesabınızdan gelir, değiştirilemez.</p>' +
      L("TELEFON (UYGULAMADAN)") + '<input type="text" id="cbPhone" ' + lock + '>' +
      L("E-POSTA (HESABINIZDAN)") + '<input type="text" id="cbMail" ' + lock + '>' +
      '<div id="cbCreate" style="display:none">' + L("BULUT ŞİFRESİ") + pwField("cbPw1", "En az 8 karakter") + pwField("cbPw2", "Şifre (tekrar)") +
      '<p style="font-size:12px;color:#9aa9c2;margin:6px 0 0">Bu şifre cihazda kayıtlı kalır; uygulamadan çıkış yapsanız da silinmez. Yalnızca uygulamayı kaldırınca veya verileri silince yeniden istenir.</p>' +
      B("cbCreateBtn", "#2563eb", "Bulut Hesabı Oluştur") + '</div>' +
      '<div id="cbLogin" style="display:none">' + L("BULUT ŞİFRESİ") + pwField("cbPw3", "Şifrenizi girin") +
      '<div style="display:flex;gap:8px;margin-top:10px"><button id="cbRestore" style="flex:1;padding:11px;border:0;border-radius:10px;background:#0f7b4f;color:#fff;font-weight:600">⬇ Buluttan İndir</button><button id="cbSave" style="flex:1;padding:11px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600">⬆ Buluta Yükle</button></div>' +
      '<button id="cbForgot" style="margin-top:8px;width:100%;padding:9px;border:0;border-radius:10px;background:transparent;color:#60a5fa;text-decoration:underline">Şifremi unuttum</button></div>' +
      '<div id="cbReady" style="display:none"><p style="font-size:12px;color:#4ade80;margin:10px 0 0">Bulut şifresi bu cihazda kayıtlı. Tekrar sorulmaz.</p>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><button id="cbRestore2" style="flex:1;padding:11px;border:0;border-radius:10px;background:#0f7b4f;color:#fff;font-weight:600">⬇ Buluttan İndir</button><button id="cbSave2" style="flex:1;padding:11px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600">⬆ Buluta Yükle</button></div></div>' +
      '<div id="cbFp" style="display:none">' + L("ŞİFREMİ UNUTTUM") +
      '<p style="font-size:12px;color:#9aa9c2;margin:0 0 8px">Kayıtlı e-postanıza 6 haneli doğrulama kodu gönderilir.</p>' +
      B("cbFpSend", "#2563eb", "Kod Gönder", 0) +
      '<div id="cbFpStep2" style="display:none">' + L("KOD") + '<input type="text" id="cbFpCode" inputmode="numeric" maxlength="6" placeholder="6 haneli kod" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #2b3b57;background:#0e1626;color:#fff">' + B("cbFpVerify", "#0f7b4f", "Doğrula", 8) + '</div>' +
      '<div id="cbFpStep3" style="display:none">' + L("YENİ BULUT ŞİFRESİ") + pwField("cbFpPw1", "En az 8 karakter") + pwField("cbFpPw2", "Şifre (tekrar)") +
      '<p style="font-size:12px;color:#fbbf24;margin:6px 0 0">Dikkat: Eski bulut yedeği bu şifreyle açılamaz. Yeni şifre kaydedilince eski yedek silinir ve bu cihazdaki verilerle yeni yedek oluşturulur.</p>' +
      B("cbFpSave", "#2563eb", "Şifreyi Kaydet", 8) + '</div>' +
      '<button id="cbFpBack" style="margin-top:8px;width:100%;padding:9px;border:0;border-radius:10px;background:transparent;color:#9aa9c2">← Geri</button></div>' +
      '<p id="cbState" style="font-size:12px;color:#9aa9c2;margin:10px 0 0"></p>' +
      '<button type="button" id="cbDeleteOwned" hidden style="margin-top:10px;color:#fca5a5;background:#44202a;padding:10px;border:0;border-radius:8px;width:100%">Bulut yedeklerimi sil</button>' +
      '<button id="cbCancel" style="margin-top:10px;width:100%;padding:10px;border:0;border-radius:10px;background:#334155;color:#fff">Kapat</button>';
    try { if (!(window.CSS && CSS.supports && CSS.supports("-webkit-text-security", "disc"))) { ["cbPw1","cbPw2","cbPw3","cbFpPw1","cbFpPw2"].forEach(function (id) { var e = el(id); if (e) e.type = "password"; }); } } catch (e) {}
    modal.appendChild(box);
    document.body.appendChild(modal);
    modal.addEventListener("click", function (e) { if (e.target === modal) modal.style.display = "none"; });
    el("cbDeleteOwned").onclick = async function () {
      if (BUSY || !confirm("Bulut yedeğiniz ve parçaları aktif depodan silinsin mi? Telefonunuzdaki veriler ve hesabınız kalır. Git geçmişindeki kopyalar silinmez.")) return;
      BUSY = true;
      showMode(null);
      el("cbDeleteOwned").hidden = true;
      try {
        var cfg = await kvGet("cfg") || {};
        await kvSet("cfg", Object.assign({}, cfg, { enabled: false }));
        var response = await wreq("DELETE", "/backup/owned");
        if (!response || !(await response.json()).ok) throw new Error("Silme doğrulanamadı.");
        await kvSet("last", null);
        pwErr("Aktif bulut yedeği kaldırıldı. Bu cihazda zamanlanmış yedek kapatıldı.");
      } catch (e) {
        pwErr("Silme doğrulanamadı: " + e.message);
      } finally { BUSY = false; }
    };
    el("cbX").onclick = el("cbCancel").onclick = function () { modal.style.display = "none"; };
    el("cbCreateBtn").onclick = createCloud;
    el("cbSave").onclick = uploadWithPw;
    el("cbSave2").onclick = uploadWithKey;
    el("cbRestore").onclick = downloadWithPw;
    el("cbRestore2").onclick = downloadWithKey;
    el("cbForgot").onclick = openForgot;
    el("cbFpSend").onclick = fpSend;
    el("cbFpVerify").onclick = fpVerify;
    el("cbFpSave").onclick = fpSave;
    el("cbFpBack").onclick = function () { showMode("login"); pwErr(""); };
    box.querySelectorAll("button[data-eye]").forEach(function (b) {
      b.onclick = function () {
        var inp2 = el(b.getAttribute("data-eye")); if (!inp2) return;
        var show = b.getAttribute("aria-pressed") !== "true";
        if (inp2.type === "password") { inp2.type = show ? "text" : "password"; } else { inp2.style.webkitTextSecurity = show ? "none" : "disc"; inp2.style.textSecurity = show ? "none" : "disc"; }
        b.style.color = show ? "#60a5fa" : "#9aa9c2";
        b.title = show ? "Şifreyi gizle" : "Şifreyi göster";
        b.setAttribute("aria-label", b.title);
        b.setAttribute("aria-pressed", show ? "true" : "false");
        b.innerHTML = show ? EYE_OFF : EYE_ON;
      };
    });
  }
  async function paintState() {
    var st = el("cbState"); if (!st) return;
    var l = await kvGet("last");
    if (l && l.at) { var d = Date.now() - l.at; st.textContent = "Son yedek: " + (d < 60000 ? "az önce" : d < 3600000 ? Math.round(d / 60000) + " dk önce" : Math.round(d / 3600000) + " saat önce"); }
    else st.textContent = "";
  }
  async function ensureIdentity() {
    var ph = await phone(), mail = await appEmail();
    if (!ph) { pwErr("Telefon numarası uygulamadaki profilinizde yok. Önce profilinize telefon ekleyin."); return null; }
    if (!mail) { pwErr("Hesabınızda e-posta yok. Profilinize e-posta ekleyin."); return null; }
    return { ph: ph, mail: mail };
  }
  async function makeKey(p1, p2) {
    if (!p1 || p1.length < 8) { pwErr("Şifre en az 8 karakter olmalı."); return null; }
    if (p1 !== p2) { pwErr("Şifreler eşleşmiyor."); return null; }
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var key = await deriveKey(p1, salt, 600000);
    await kvSet("key", key); await kvSet("keySalt", { salt: b64(salt), iters: 600000 });
    return key;
  }
  async function uploadWithKey() {
    var key = await kvGet("key"); if (!key) { showMode("login"); return; }
    var cfg0 = (await kvGet("cfg")) || {};
    await kvSet("cfg", { enabled: true, period: cfg0.period || "daily", lastAt: 0, parts: {}, lastHash: "" });
    try {
      var r = await doBackup("", key, function (p, t) { pwErr(t + " (" + p + "%)"); });
      await contactsPush();
      pwErr(r && r.ok ? "Buluta yüklendi." : r && r.unchanged ? "Değişiklik yok, yedek güncel." : "Durum: " + JSON.stringify(r));
      showMode("ready");
    } catch (e) { pwErr("Hata: " + String((e && e.message) || e)); }
  }
  async function createCloud() {
    var id = await ensureIdentity(); if (!id) return;
    var p1 = (el("cbPw1") && el("cbPw1").value) || "", p2 = (el("cbPw2") && el("cbPw2").value) || "";
    pwErr("Bulut hesabı oluşturuluyor...");
    var key = await makeKey(p1, p2); if (!key) return;
    await uploadWithKey();
  }
  async function uploadWithPw() {
    var p = (el("cbPw3") && el("cbPw3").value) || "";
    if (!p) { pwErr("Bulut şifrenizi girin."); return; }
    pwErr("Şifre kontrol ediliyor...");
    try { await doRestore(p, true); } catch (e) { pwErr((e && e.message) === "BAD_PASSWORD" ? "Şifre hatalı." : "Hata: " + ((e && e.message) || e)); return; }
    await uploadWithKey();
  }
  function chooseMode() {
    var hasData = false; try { hasData = !!(localStorage.getItem("p2p_contacts") || localStorage.getItem("p2p_groups") || (JSON.parse(localStorage.getItem("p2p_yerel_rehber_v1") || "[]") || []).length); } catch (e) {}
    if (!hasData) return "merge";
    return confirm("Cihazdaki mevcut veri silinsin mi? Tamam = üzerine yaz, İptal = birleştir.") ? "overwrite" : "merge";
  }
  async function finishDownload(snap) {
    await restoreAll(snap, chooseMode());
    try { await contactsPull(true); } catch (e) {}
    pwErr("Geri yüklendi. Yeniden başlatılıyor...");
    setTimeout(function () { location.reload(); }, 600);
  }
  async function downloadWithPw() {
    var p = (el("cbPw3") && el("cbPw3").value) || "";
    if (!p) { pwErr("Bulut şifrenizi girin."); return; }
    pwErr("İndiriliyor ve çözülüyor...");
    try { var snap = await doRestore(p, true); await finishDownload(snap); }
    catch (e) { var m = String((e && e.message) || e); pwErr(m === "BAD_PASSWORD" ? "Şifre hatalı veya dosya bozuk." : m === "NO_BACKUP" ? "Bulutta yedek bulunamadı." : "Hata: " + m); }
  }
  async function downloadWithKey() {
    var key = await kvGet("key"); if (!key) { showMode("login"); return; }
    pwErr("İndiriliyor ve çözülüyor...");
    try { var snap = await doRestoreKey(key); await finishDownload(snap); }
    catch (e) { var m = String((e && e.message) || e); pwErr(m === "BAD_PASSWORD" ? "Şifre hatalı veya dosya bozuk." : "Hata: " + m); }
  }
  function openForgot() {
    var s2 = el("cbFpStep2"), s3 = el("cbFpStep3"); if (s2) s2.style.display = "none"; if (s3) s3.style.display = "none";
    showMode("fp"); pwErr("");
  }
  async function fpSend() {
    // Recovery Key akisi: e-posta OTP yok. APK'da kayitli anahtari otomatik getirir.
    pwErr("Recovery anahtarı aranıyor...");
    try {
      var v = null;
      if (window.NativeBridge && NativeBridge.secureGet) v = await NativeBridge.secureGet('p2p_backup_rk');
      if (v) { var ce = el('cbFpCode'); if (ce) ce.value = v; pwErr('Recovery anahtarı bulundu. Yeni şifre belirleyin.'); }
      else { pwErr('Recovery anahtarı yok. Eğer kaydetmediyseniz, daha önce size verilen anahtarı buraya yapıştırın.'); }
      var s2 = el('cbFpStep2'); if (s2) s2.style.display = '';
      var s3 = el('cbFpStep3'); if (s3) s3.style.display = '';
    } catch (e) {
      pwErr('Recovery anahtarı alınamadı. Anahtarı elle girin.');
      var s2 = el('cbFpStep2'); if (s2) s2.style.display = '';
      var s3 = el('cbFpStep3'); if (s3) s3.style.display = '';
    }
  }
  async function fpVerify() {
    // OTP dogrulama kaldirildi (Recovery Key kullanilir).
    return;
  }
  async function fpSave() {
    try {
      var rk = ((el('cbFpCode') && el('cbFpCode').value) || '').trim();
      if (!rk || rk.length < 12) { pwErr('Recovery anahtarı boş veya çok kısa.'); return; }
      var p1 = ((el('cbFpPw1') && el('cbFpPw1').value) || '');
      var p2 = ((el('cbFpPw2') && el('cbFpPw2').value) || '');
      // Yeni şifreyi ayarla
      var key = await makeKey(p1, p2); if (!key) return;
      await kvSet('rk', { rk: rk, savedAt: Date.now() });
      // APK'da istenirse güvenli alana da yaz
      if (window.NativeBridge && NativeBridge.secureSet) { try { await NativeBridge.secureSet('p2p_backup_rk', rk); } catch(e) {} }
      pwErr('Şifre güncellendi. Buluta yüklenecek...');
      await uploadWithKey();
    } catch (e) {
      pwErr('Hata: ' + String((e && e.message) || e));
    }
  }
  async function refreshModal() {
    fillIdentity();
    el("cbDeleteOwned").hidden = true;
    var k = null; try { k = await kvGet("key"); } catch (e) {}
    showMode(null); pwErr("Kontrol ediliyor...");
    var ph = await phone(), mail = await appEmail();
    if (!ph) { pwErr("Telefon numarası uygulamadaki profilinizde yok. Önce profilinize telefon ekleyin."); return; }
    if (!mail) { pwErr("Hesabınızda e-posta yok. Profilinize e-posta ekleyin."); return; }
    try {
      var has = await checkCloud();
      showMode(has ? (k ? "ready" : "login") : (k ? "ready" : "create"));
      el("cbDeleteOwned").hidden = !has;
      pwErr(has ? "" : "Bulutta yedek bulunamadı.");
    } catch (e) {
      pwErr(String(e.message).indexOf("HTTP_403") === 0 ? "Yedeğe erişim reddedildi. Doğrulanmış numaranızın bağlı olduğu hesapla giriş yapın." : "Yedek kontrol edilemedi: " + e.message);
    }
  }
  function openModal() {
    if (!modal) buildModal();
    modal.style.display = "flex";
    refreshModal();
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

  try { setInterval(function () { autoContacts(false); }, 15000); document.addEventListener("DOMContentLoaded", function () { setTimeout(function () { autoContacts(true); }, 2500); }); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) autoContacts(false); }); } catch (e) {}
  try { window.addEventListener("online", function () { autoContacts(false); }); } catch (e) {}


  /* Bulut hesabi zorunlu: giris var, telefon+e-posta var, cihazda anahtar yok -> pencereyi kendiliginden ac */
  async function autoPrompt() {
    try {
      if (sessionStorage.getItem("p2p_cloud_autoprompt") === "1") return;
      var tk = await jwt(); if (!tk) return;
      var k = null; try { k = await kvGet("key"); } catch (e) {}
      if (k) return;
      var ph = await phone(), mail = await appEmail();
      if (!ph || !mail) return;
      sessionStorage.setItem("p2p_cloud_autoprompt", "1");
      openModal();
    } catch (e) {}
  }
  try { setTimeout(function () { addIcon(); autoPrompt(); }, 6000); } catch (e) {}

  window.P2PCloudBackup = { open: openModal, collectAll: collectAll, restoreAll: restoreAll, encryptBytes: encryptBytes, decryptBytes: decryptBytes, decryptBytesKey: decryptBytesKey, doBackup: doBackup, doRestore: doRestore, doRestoreKey: doRestoreKey, runPeriodic: runPeriodic, _setWorker: function (u) { localStorage.setItem("p2p_backup_worker", u); }, contactsPush: contactsPush, contactsPull: contactsPull, autoContacts: autoContacts, _b64: b64, _ub64: ub64 };

  /* --- Telefon numarasi degisince bulutun yeni numaraya tasinmasi (t53) --- */
  function kvSetP(k, v) { return new Promise(function (r) { try { var q = indexedDB.open("p2p_phone_db", 1); q.onupgradeneeded = function (e) { var x = e.target.result; if (!x.objectStoreNames.contains("kv")) x.createObjectStore("kv"); }; q.onsuccess = function () { try { var t = q.result.transaction("kv", "readwrite").objectStore("kv").put(v, k); t.onsuccess = function () { r(true); }; t.onerror = function () { r(false); }; } catch (e) { r(false); } }; q.onerror = function () { r(false); }; } catch (e) { r(false); } }); }
  async function onPhoneChanged(oldPhone, newPhone) {
    try {
      var np = normPh(newPhone || ""); if (!np) return;
      try { await kvSetP("verified", { phone: np, source: "profile", at: Date.now() }); } catch (e) {}
      try { await kvSet("backup_phone", np); } catch (e) {}
      var key = await kvGet("key"); if (!key) return;
      /* Yeni numara yeni bulut kimligi demek; eski cfg.lastHash yuzunden "degisiklik yok" dememesi icin sifirla */
      var cfg0 = (await kvGet("cfg")) || {};
      await kvSet("cfg", { enabled: true, period: cfg0.period || "daily", lastAt: 0, parts: {}, lastHash: "" });
      await doBackup("", key, function () {});
      try { await contactsPush(); } catch (e) {}
      try { var _op = normPh(oldPhone || ""); if (_op && _op !== np) { var _dr = await wreq("DELETE", "/backup/manifest", null, null, _op); if (_dr && _dr.ok && _dr.deleted) { try { if (window.toast) toast("Eski numaradaki bulut yedegi silindi", "ok"); } catch (e) {} } } } catch (e) {}
      try { if (window.toast) toast("Bulut yedegi yeni numaraya tasindi", "ok"); } catch (e) {}
    } catch (e) { try { console.warn("phone-changed backup", e && e.message); } catch (_) {} }
  }
  try { window.addEventListener("p2p-phone-changed", function (ev) { var d = (ev && ev.detail) || {}; onPhoneChanged(d.oldPhone, d.newPhone); }); } catch (e) {}
})();
