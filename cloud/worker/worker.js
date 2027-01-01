/* Metodis P2P - Cloudflare Worker yedek koprusu
   Supabase JWT dogrular, numarayi normalize edip backup_id'yi kendisi hesaplar (HMAC).
   GitHub private depoya Git Data API ile tek-commit (parents: []) amend eder.
   GitHub token yalnizca Worker secret'inda durur. Numara URL'e/loga yazilmaz. */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-p2p-phone",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
};
const RL = new Map();

function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...CORS } });
}
function hex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function normPhone(raw) {
  let s = String(raw || "").replace(/[\s\-().]/g, "");
  if (!s) return "";
  if (s.charAt(0) === "+") return "+" + s.slice(1).replace(/\D/g, "");
  s = s.replace(/\D/g, "");
  if (s.indexOf("00") === 0) return "+" + s.slice(2);
  if (s.charAt(0) === "0") return "+90" + s.slice(1);
  if (s.length === 10 && s.charAt(0) === "5") return "+90" + s;
  if (s.indexOf("90") === 0 && s.length === 12) return "+" + s;
  return "+" + s;
}
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)));
}
function b64(buf) {
  const u = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function rateOk(uid, env) {
  const max = Number(env.RATE_PER_MIN || 90);
  const now = Date.now();
  const arr = (RL.get(uid) || []).filter((t) => now - t < 60000);
  if (arr.length >= max) { RL.set(uid, arr); return false; }
  arr.push(now); RL.set(uid, arr);
  if (RL.size > 5000) RL.clear();
  return true;
}
async function authUser(req, env) {
  const a = req.headers.get("Authorization") || "";
  const jwt = a.startsWith("Bearer ") ? a.slice(7) : "";
  if (!jwt) return null;
  const r = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + jwt },
  });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? u : null;
}
function ghHeaders(env) {
  return {
    Authorization: "Bearer " + env.GITHUB_TOKEN,
    Accept: "application/vnd.github+json",
    "User-Agent": "metodis-backup-worker",
    "Content-Type": "application/json",
  };
}
async function gh(env, method, path, body) {
  const r = await fetch("https://api.github.com/repos/" + env.GITHUB_REPO + path, {
    method, headers: ghHeaders(env), body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) {}
  return { ok: r.ok, status: r.status, data: d };
}
async function defaultBranch(env) {
  const r = await gh(env, "GET", "");
  return (r.ok && r.data && r.data.default_branch) || env.GITHUB_BRANCH || "main";
}
async function baseRef(env) {
  let br = env.GITHUB_BRANCH || "main";
  let r = await gh(env, "GET", "/git/ref/heads/" + br);
  if (!r.ok && (r.status === 404 || r.status === 409)) {
    const d = await defaultBranch(env);
    if (d && d !== br) { br = d; r = await gh(env, "GET", "/git/ref/heads/" + br); }
  }
  if (!r.ok && (r.status === 404 || r.status === 409)) {
    /* bos depo: ilk commit (README) olustur */
    const init = await gh(env, "PUT", "/contents/README.md", {
      message: "init: metodis yedek deposu",
      content: b64(new TextEncoder().encode("# metodis-backups\n\nMetodis Chat otomatik yedek deposu. Elle degistirmeyin.\n")),
    });
    if (!init.ok) throw new Error("init:" + init.status + ":" + ((init.data && init.data.message) || ""));
    const d2 = await defaultBranch(env); if (d2) br = d2;
    r = await gh(env, "GET", "/git/ref/heads/" + br);
  }
  if (!r.ok) throw new Error("ref:" + r.status + ":" + ((r.data && r.data.message) || ""));
  const commitSha = r.data.object.sha;
  const c = await gh(env, "GET", "/git/commits/" + commitSha);
  if (!c.ok) throw new Error("commit:" + c.status);
  return { commitSha, treeSha: c.data.tree.sha, branch: br };
}
async function createBlob(env, buf) {
  let b = await gh(env, "POST", "/git/blobs", { content: b64(buf), encoding: "base64" });
  if (!b.ok && (b.status === 409 || /empty/i.test((b.data && b.data.message) || ""))) {
    /* bos depo: once ilk commit'i (README) olustur, sonra blob'u tekrar dene */
    await baseRef(env);
    b = await gh(env, "POST", "/git/blobs", { content: b64(buf), encoding: "base64" });
  }
  if (!b.ok) throw new Error("blob:" + b.status + ":" + ((b.data && b.data.message) || ""));
  return b.data.sha;
}
/* Yeni agac: base_tree + degisen dosyalar; sha:null olan girdi silinir */
async function commitTree(env, entries, message) {
  const base = await baseRef(env);
  const t = await gh(env, "POST", "/git/trees", { base_tree: base.treeSha, tree: entries });
  if (!t.ok) throw new Error("tree:" + t.status + ":" + ((t.data && t.data.message) || ""));
  const c = await gh(env, "POST", "/git/commits", { message: message || "backup", tree: t.data.sha, parents: [] });
  if (!c.ok) throw new Error("commit2:" + c.status + ":" + ((c.data && c.data.message) || ""));
  const p = await gh(env, "PATCH", "/git/refs/heads/" + base.branch, { sha: c.data.sha, force: true });
  if (!p.ok) throw new Error("refupd:" + p.status + ":" + ((p.data && p.data.message) || ""));
  return c.data.sha;
}
async function findBlob(env, path) {
  const base = await baseRef(env);
  const tr = await gh(env, "GET", "/git/trees/" + base.treeSha + "?recursive=1");
  if (!tr.ok) return null;
  const e = (tr.data.tree || []).find((x) => x.path === path && x.type === "blob");
  return e || null;
}
async function getBlob(env, sha) {
  const r = await gh(env, "GET", "/git/blobs/" + sha);
  if (!r.ok) return null;
  const bin = atob((r.data.content || "").replace(/\n/g, ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function partName(req) {
  const u = new URL(req.url);
  const n = (u.searchParams.get("name") || "").replace(/[^0-9a-zA-Z_-]/g, "");
  if (!/^[0-9A-Za-z_-]{1,32}$/.test(n)) return "";
  return n;
}

function bearer(req){ const a=req.headers.get("Authorization")||""; return a.startsWith("Bearer ")?a.slice(7):""; }
/* Numara gercekten JWT sahibine mi ait? match_contacts RPC'si numarayi baska bir kullaniciya eslestiriyorsa reddet. */
async function phoneNotOwned(env, jwt, user, phone, strict) {
  try {
    const base = env.SUPABASE_URL.replace(/\/$/, "");
    const r = await fetch(base + "/rest/v1/rpc/match_contacts", {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
      body: JSON.stringify({ p_phones: [phone] }),
    });
    if (r.ok) {
      const rows = await r.json().catch(() => null);
      if (Array.isArray(rows) && rows.length) {
        const mine = rows.some((x) => (x.user_id || x.id) === user.id);
        return !mine;
      }
    }
  } catch (e) {}
  if (strict) return true;
  try {
    if (env.MEDIA) {
      const id0 = (await hmacHex(env.GH_PEPPER, phone)).slice(0, 32);
      const o = await env.MEDIA.get("identity/" + id0 + ".json");
      if (o) { let j = null; try { j = JSON.parse(await o.text()); } catch (e) {} if (j && j.uid && j.uid !== user.id) return true; }
    }
  } catch (e) {}
  return false;
}

async function mediaRoute(req, env, u) {
  if (!env.MEDIA) return json({ ok: false, error: "r2_not_configured" }, 503);
  const key = decodeURIComponent(u.pathname.slice("/media/".length));
  if (!/^[A-Za-z0-9_-]{8,64}\/[A-Za-z0-9._-]{1,120}$/.test(key)) return json({ ok: false, error: "bad_key" }, 400);
  if (req.method === "GET" || req.method === "HEAD") {
    const range = req.headers.get("Range");
    const obj = await env.MEDIA.get(key, range ? { range: req.headers } : undefined);
    if (!obj) return json({ ok: false, error: "not_found" }, 404);
    const h = new Headers(CORS);
    h.set("Content-Type", (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream");
    h.set("Cache-Control", "public, max-age=31536000, immutable");
    h.set("ETag", obj.httpEtag || "");
    h.set("Accept-Ranges", "bytes");
    let status = 200;
    if (range && obj.range) {
      const r = obj.range;
      h.set("Content-Range", "bytes " + r.offset + "-" + (r.offset + r.length - 1) + "/" + obj.size);
      h.set("Content-Length", String(r.length));
      status = 206;
    } else {
      h.set("Content-Length", String(obj.size));
    }
    if (req.method === "HEAD") return new Response(null, { status, headers: h });
    return new Response(obj.body, { status, headers: h });
  }
  const user = await authUser(req, env);
  if (!user) return json({ ok: false, error: "unauthorized" }, 401);
  const ownerDir = key.indexOf(user.id + "/") === 0;
  if (req.method === "PUT") {
    if (!ownerDir) return json({ ok: false, error: "forbidden" }, 403);
    const ct = req.headers.get("Content-Type") || "application/octet-stream";
    const len = Number(req.headers.get("content-length") || 0);
    if (len > 80 * 1024 * 1024) return json({ ok: false, error: "too_large" }, 413);
    await env.MEDIA.put(key, req.body, { httpMetadata: { contentType: ct } });
    return json({ ok: true, path: key });
  }
  if (req.method === "DELETE") {
    /* teslim sonrasi silme: medya aliciya ulasti, gecici olarak tutulur.
       Kimligi dogrulanmis her kullanici (alici) silebilir; anahtar tahmin edilemez. */
    await env.MEDIA.delete(key);
    return json({ ok: true });
  }
  return json({ ok: false, error: "method" }, 405);
}

async function identityRoute(req, env, u) {
  if (u.pathname !== "/identity/phone") return json({ ok: false, error: "not_found" }, 404);
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  if (!env.MEDIA) return json({ ok: false, error: "r2_not_configured" }, 503);
  const user = await authUser(req, env);
  if (!user) return json({ ok: false, error: "unauthorized" }, 401);
  let body = {};
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400); }
  const phone = normPhone(body.phone || "");
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return json({ ok: false, error: "bad_phone" }, 400);
  const hash = (await hmacHex(env.GH_PEPPER, phone)).slice(0, 32);
  const key = "identity/" + hash + ".json";
  const ex = await env.MEDIA.get(key);
  if (ex) {
    let prev = null;
    try { prev = JSON.parse(await ex.text()); } catch (e) {}
    if (prev && prev.uid && prev.uid !== user.id) return json({ ok: false, error: "phone_taken" }, 409);
  }
  const rec = { uid: user.id, hash: hash, pubkey: String(body.pubkey || "").slice(0, 600), source: String(body.source || "").slice(0, 16), at: new Date().toISOString() };
  await env.MEDIA.put(key, JSON.stringify(rec), { httpMetadata: { contentType: "application/json" } });
  return json({ ok: true });
}


async function sttRoute(req, env, u) {
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  const user = await authUser(req, env);
  if (!user) return json({ ok: false, error: "unauthorized" }, 401);
  if (!rateOk(user.id, env)) return json({ ok: false, error: "rate" }, 429);
  if (!env.AI) return json({ ok: false, error: "ai_not_configured" }, 503);
  let audio = "", lang = "";
  const ct = String(req.headers.get("content-type") || "").toLowerCase();
  try {
    if (ct.indexOf("application/json") >= 0) {
      const b = await req.json();
      audio = String((b && b.audio) || "");
      lang = String((b && b.lang) || "").slice(0, 2).toLowerCase();
    } else {
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 12 * 1024 * 1024) return json({ ok: false, error: "too_large" }, 413);
      const u8 = new Uint8Array(buf);
      let s = "";
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      audio = btoa(s);
    }
  } catch (e) { return json({ ok: false, error: "bad_json" }, 400); }
  if (!audio) return json({ ok: false, error: "audio_required" }, 400);
  if (audio.length > 16 * 1024 * 1024) return json({ ok: false, error: "too_large" }, 413);
  const models = [env.WHISPER_MODEL || "@cf/openai/whisper-large-v3-turbo", "@cf/openai/whisper"];
  let lastErr = "";
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    if (!model) continue;
    const tries = lang ? [{ audio: audio, language: lang }, { audio: audio }] : [{ audio: audio }];
    for (let ti = 0; ti < tries.length; ti++) {
      try {
        const out = await env.AI.run(model, tries[ti]);
        let text = "";
        if (out && typeof out.text === "string") text = out.text;
        else if (out && out.result && typeof out.result.text === "string") text = out.result.text;
        else if (out && out.transcription && typeof out.transcription.text === "string") text = out.transcription.text;
        return json({ ok: true, text: String(text || "").trim(), lang: lang || "", model: model });
      } catch (e) {
        lastErr = String((e && e.message) || e);
        if (ti === 0 && lang && /language|lang/i.test(lastErr)) continue;
        break;
      }
    }
  }
  return json({ ok: false, error: lastErr || "stt_failed" }, 502);
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url);
    const p = u.pathname;
    if (p === "/stt") {
      try { return await sttRoute(req, env, u); } catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    if (p === "/identity/phone") {
      try { return await identityRoute(req, env, u); } catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    if (p === "/media" || p.indexOf("/media/") === 0) {
      try { return await mediaRoute(req, env, u); } catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    const user = await authUser(req, env);
    if (!user) return json({ ok: false, error: "unauthorized" }, 401);
    if (!rateOk(user.id, env)) return json({ ok: false, error: "rate" }, 429);

    const phone = normPhone(req.headers.get("x-p2p-phone") || "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return json({ ok: false, error: "phone_required" }, 400);
    const id = (await hmacHex(env.GH_PEPPER, phone)).slice(0, 32);
    const ownedDelete = p === "/backup/owned" && req.method === "DELETE";
    if (await phoneNotOwned(env, bearer(req), user, phone, ownedDelete)) return json({ ok: false, error: "phone_forbidden" }, 403);
    try {
      if (p === "/backup/manifest" && req.method === "GET") {
        const f = await findBlob(env, "backups/" + id + ".json");
        if (!f) return json({ ok: false, error: "not_found" }, 404);
        const bytes = await getBlob(env, f.sha);
        if (!bytes) return json({ ok: false, error: "not_found" }, 404);
        return new Response(bytes, { status: 200, headers: { "Content-Type": "application/json", ...CORS } });
      }
      if (p === "/backup/manifest" && req.method === "PUT") {
        const buf = await req.arrayBuffer();
        if (buf.byteLength > 1024 * 1024) return json({ ok: false, error: "too_large" }, 413);
        const text = new TextDecoder().decode(buf);
        try { JSON.parse(text); } catch (e) { return json({ ok: false, error: "bad_json" }, 400); }
        const bsha = await createBlob(env, buf);
        await commitTree(env, [{ path: "backups/" + id + ".json", mode: "100644", type: "blob", sha: bsha }], "manifest " + id.slice(0, 6));
        return json({ ok: true });
      }
      if (p === "/backup/part" && req.method === "GET") {
        const n = partName(req);
        if (!n) return json({ ok: false, error: "bad_name" }, 400);
        const f = await findBlob(env, "backups/" + id + ".p2pb." + n);
        if (!f) return json({ ok: false, error: "not_found" }, 404);
        const bytes = await getBlob(env, f.sha);
        if (!bytes) return json({ ok: false, error: "not_found" }, 404);
        return new Response(bytes, { status: 200, headers: { "Content-Type": "application/octet-stream", ...CORS } });
      }
      if (p === "/backup/part" && req.method === "PUT") {
        const n = partName(req);
        if (!n) return json({ ok: false, error: "bad_name" }, 400);
        const max = Number(env.MAX_PART || 16 * 1024 * 1024);
        const len = Number(req.headers.get("content-length") || 0);
        if (len > max) return json({ ok: false, error: "too_large" }, 413);
        const buf = await req.arrayBuffer();
        if (buf.byteLength > max) return json({ ok: false, error: "too_large" }, 413);
        const bsha = await createBlob(env, buf);
        await commitTree(env, [{ path: "backups/" + id + ".p2pb." + n, mode: "100644", type: "blob", sha: bsha }], "part " + n);
        return json({ ok: true });
      }
      if (p === "/backup/part" && req.method === "DELETE") {
        const n = partName(req);
        if (!n) return json({ ok: false, error: "bad_name" }, 400);
        const f = await findBlob(env, "backups/" + id + ".p2pb." + n);
        if (!f) return json({ ok: true, deleted: false });
        await commitTree(env, [{ path: "backups/" + id + ".p2pb." + n, mode: "100644", type: "blob", sha: null }], "del " + n);
        return json({ ok: true, deleted: true });
      }
      if (ownedDelete || (p === "/backup/manifest" && req.method === "DELETE")) {
        const base = await baseRef(env);
        const tr = await gh(env, "GET", "/git/trees/" + base.treeSha + "?recursive=1");
        if (!tr.ok) return json({ ok: false, error: "tree:" + tr.status }, 502);
        if (tr.data.truncated) return json({ ok: false, error: "tree_truncated" }, 502);
        const manPath = "backups/" + id + ".json";
        const pref = "backups/" + id + ".p2pb.";
        const entries = [];
        let parts = 0, hasMan = false;
        for (const x of (tr.data.tree || [])) {
          if (x.type !== "blob") continue;
          if (x.path === manPath) { hasMan = true; entries.push({ path: x.path, mode: "100644", type: "blob", sha: null }); }
          else if (x.path.indexOf(pref) === 0) { parts++; entries.push({ path: x.path, mode: "100644", type: "blob", sha: null }); }
        }
        if (!entries.length) return json({ ok: true, deleted: false, manifest: false, parts: 0 });
        await commitTree(env, entries, "del backup " + id.slice(0, 6));
        return json({ ok: true, deleted: true, manifest: hasMan, parts: parts });
      }
      return json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  },
};
