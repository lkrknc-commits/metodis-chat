/* Metodis P2P - Cloudflare Worker yedek koprusu
   Supabase JWT dogrular, numarayi normalize edip backup_id'yi kendisi hesaplar (HMAC).
   GitHub private depoya Git Data API ile tek-commit (parents: []) amend eder.
   GitHub token yalnizca Worker secret'inda durur. Numara URL'e/loga yazilmaz. */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-p2p-phone",
  "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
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
async function baseRef(env) {
  const br = env.GITHUB_BRANCH || "main";
  const r = await gh(env, "GET", "/git/ref/heads/" + br);
  if (!r.ok) throw new Error("ref:" + r.status);
  const commitSha = r.data.object.sha;
  const c = await gh(env, "GET", "/git/commits/" + commitSha);
  if (!c.ok) throw new Error("commit:" + c.status);
  return { commitSha, treeSha: c.data.tree.sha };
}
/* Yeni agac: base_tree + degisen dosyalar; sha:null olan girdi silinir */
async function commitTree(env, entries, message) {
  const base = await baseRef(env);
  const t = await gh(env, "POST", "/git/trees", { base_tree: base.treeSha, tree: entries });
  if (!t.ok) throw new Error("tree:" + t.status);
  const c = await gh(env, "POST", "/git/commits", { message: message || "backup", tree: t.data.sha, parents: [] });
  if (!c.ok) throw new Error("commit2:" + c.status);
  const br = env.GITHUB_BRANCH || "main";
  const p = await gh(env, "PATCH", "/git/refs/heads/" + br, { sha: c.data.sha, force: true });
  if (!p.ok) throw new Error("refupd:" + p.status);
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

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const user = await authUser(req, env);
    if (!user) return json({ ok: false, error: "unauthorized" }, 401);
    if (!rateOk(user.id, env)) return json({ ok: false, error: "rate" }, 429);

    const phone = normPhone(req.headers.get("x-p2p-phone") || "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return json({ ok: false, error: "phone_required" }, 400);
    const id = (await hmacHex(env.GH_PEPPER, phone)).slice(0, 32);
    const u = new URL(req.url);
    const p = u.pathname;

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
        const b = await gh(env, "POST", "/git/blobs", { content: b64(buf), encoding: "base64" });
        if (!b.ok) throw new Error("blob:" + b.status);
        await commitTree(env, [{ path: "backups/" + id + ".json", mode: "100644", type: "blob", sha: b.data.sha }], "manifest " + id.slice(0, 6));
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
        const b = await gh(env, "POST", "/git/blobs", { content: b64(buf), encoding: "base64" });
        if (!b.ok) throw new Error("blob:" + b.status);
        await commitTree(env, [{ path: "backups/" + id + ".p2pb." + n, mode: "100644", type: "blob", sha: b.data.sha }], "part " + n);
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
      return json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  },
};
