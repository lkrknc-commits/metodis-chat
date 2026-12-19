// Metodis P2P - bind_phone
// Numara normalize edilir, HMAC-SHA256(pepper, numara) ile phone_claims'e baglanir.
// Ayni numara baska cihazda (farkli pubkey) ise: oturum sahibi ayni + QR taze ise yenilenir; degilse 409.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("SCAN_SECRET") || SERVICE;
const PEPPER = Deno.env.get("PHONE_PEPPER") || SERVICE;
const GRACE_MS = 300000;
const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const te = new TextEncoder();
const RL = new Map<string, number[]>();
function rateOk(uid: string): boolean {
  const now = Date.now();
  const arr = (RL.get(uid) || []).filter((t) => now - t < 60000);
  if (arr.length >= 6) { RL.set(uid, arr); return false; }
  arr.push(now); RL.set(uid, arr); return true;
}
function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmacHex(keyStr: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", te.encode(keyStr), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, te.encode(msg)));
}
function normPhone(raw: string): string {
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
  if (!rateOk(uid)) return json({ ok: false, error: "rate" }, 429);

  // Admin muafiyeti (sunucu tarafi): admin rolundeki oturumlar telefon baglamaz.
  const { data: prof } = await sb.from("profiles").select("role").eq("id", uid).maybeSingle();
  if (prof && prof.role === "admin") return json({ ok: true, skipped: "admin" });

  const phone = normPhone(String(body.phone || ""));
  const pubkey = String(body.pubkey || "");
  const t = body.token;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return json({ ok: false, error: "bad_phone" }, 400);
  if (!pubkey || pubkey.length < 20) return json({ ok: false, error: "bad_pubkey" }, 400);
  if (!t || t.v !== 1 || typeof t.nonce !== "string" || typeof t.exp !== "number" || typeof t.sig !== "string") {
    return json({ ok: false, error: "qr_required" }, 409);
  }
  if (t.exp * 1000 + GRACE_MS < Date.now()) return json({ ok: false, error: "qr_expired" }, 409);
  const want = await hmacHex(SECRET, "v1." + t.nonce + "." + t.exp);
  if (t.sig !== want) return json({ ok: false, error: "bad_sig" }, 409);

  const { data: row } = await sb.from("scan_sessions").select("nonce,user_id,used,exp").eq("nonce", t.nonce).maybeSingle();
  if (!row || !row.used || row.user_id !== uid) return json({ ok: false, error: "qr_required" }, 409);
  if (new Date(row.exp).getTime() + GRACE_MS < Date.now()) return json({ ok: false, error: "qr_expired" }, 409);

  const phone_hash = await hmacHex(PEPPER, phone);
  const now = new Date().toISOString();
  const { data: ex } = await sb.from("phone_claims").select("phone_hash,user_id,device_pubkey").eq("phone_hash", phone_hash).maybeSingle();

  if (!ex) {
    const { error } = await sb.from("phone_claims").insert({ phone_hash, user_id: uid, device_pubkey: pubkey });
    if (error) return json({ ok: false, error: "db:" + error.message }, 500);
  } else if (ex.user_id && ex.user_id !== uid) {
    return json({ ok: false, error: "phone_taken" }, 409);
  } else if (ex.device_pubkey === pubkey) {
    const { error } = await sb.from("phone_claims").update({ last_seen: now, user_id: uid }).eq("phone_hash", phone_hash);
    if (error) return json({ ok: false, error: "db:" + error.message }, 500);
  } else {
    const { error } = await sb.from("phone_claims").update({ device_pubkey: pubkey, user_id: uid, bound_at: now, last_seen: now }).eq("phone_hash", phone_hash);
    if (error) return json({ ok: false, error: "db:" + error.message }, 500);
  }

  try { await sb.from("scan_sessions").delete().eq("nonce", t.nonce); } catch (_) {}
  return json({ ok: true });
});
