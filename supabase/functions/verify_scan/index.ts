// Metodis P2P - verify_scan
// action:"issue"  -> web sayfasi icin imzali, tek kullanimlik, 120 sn gecerli QR token uretir
// action:"verify" -> uygulamanin QR'dan okudugu tokeni dogrular ve tek kullanimlik isaretler
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("SCAN_SECRET") || SERVICE;
const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const te = new TextEncoder();
function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmacHex(msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", te.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, te.encode(msg)));
}
function json(o: unknown, status = 200): Response {
  return new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  let body: any = {};
  try { body = await req.json(); } catch (_) { body = {}; }

  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) return json({ ok: false, error: "no_session" }, 401);
  const sb = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser(jwt);
  if (!u || !u.user) return json({ ok: false, error: "no_session" }, 401);
  const uid = u.user.id;

  try { await sb.rpc("p2p_cleanup_scan_sessions"); } catch (_) {}

  const action = body.action || (body.token ? "verify" : "issue");

  if (action === "issue") {
    const rnd = crypto.getRandomValues(new Uint8Array(24));
    const nonce = Array.from(rnd).map((b) => b.toString(16).padStart(2, "0")).join("");
    const exp = Math.floor(Date.now() / 1000) + 120;
    const sig = await hmacHex("v1." + nonce + "." + exp);
    const { error } = await sb.from("scan_sessions").insert({
      nonce, user_id: uid, exp: new Date(exp * 1000).toISOString(), used: false,
    });
    if (error) return json({ ok: false, error: "db:" + error.message }, 500);
    return json({ ok: true, token: { v: 1, nonce, exp, sig }, ttl: 120 });
  }

  if (action !== "verify") return json({ ok: false, error: "bad_action" }, 400);

  const t = body.token;
  if (!t || t.v !== 1 || typeof t.nonce !== "string" || typeof t.exp !== "number" || typeof t.sig !== "string") {
    return json({ ok: false, error: "bad_token" }, 400);
  }
  if (t.exp * 1000 < Date.now()) return json({ ok: false, error: "expired" }, 400);
  const want = await hmacHex("v1." + t.nonce + "." + t.exp);
  if (t.sig !== want) return json({ ok: false, error: "bad_sig" }, 400);

  const { data: row } = await sb.from("scan_sessions").select("nonce,user_id,used,exp").eq("nonce", t.nonce).maybeSingle();
  if (!row) return json({ ok: false, error: "expired" }, 400);
  if (row.used) return json({ ok: false, error: "used" }, 400);
  if (new Date(row.exp).getTime() < Date.now()) return json({ ok: false, error: "expired" }, 400);
  if (row.user_id && row.user_id !== uid) return json({ ok: false, error: "user_mismatch" }, 403);

  const { data: upd, error: e2 } = await sb.from("scan_sessions")
    .update({ used: true, used_at: new Date().toISOString() })
    .eq("nonce", t.nonce).eq("used", false).select("nonce");
  if (e2) return json({ ok: false, error: "db:" + e2.message }, 500);
  if (!upd || !upd.length) return json({ ok: false, error: "used" }, 400);

  return json({ ok: true });
});
