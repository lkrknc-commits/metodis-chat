// Supabase Edge Function: phone-auth
// Firebase Phone Auth ile doğrulanmış numarayı Supabase oturumuna çevirir.
// Deploy:  supabase functions deploy phone-auth --no-verify-jwt
// Secret:  supabase secrets set FIREBASE_API_KEY="<Firebase Web API Key>"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (o: unknown, st = 200) =>
  new Response(JSON.stringify(o), { status: st, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "POST gerekli" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const idToken = String((body && body.idToken) || "");
    if (!idToken) return json({ ok: false, error: "idToken yok" }, 400);

    const FB_KEY = Deno.env.get("FIREBASE_API_KEY") || "";
    if (!FB_KEY) return json({ ok: false, error: "FIREBASE_API_KEY secret yok" }, 503);

    const vr = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    });
    const vd = await vr.json().catch(() => ({}));
    const phone = vd && vd.users && vd.users[0] && vd.users[0].phoneNumber;
    if (!vr.ok || !phone) return json({ ok: false, error: "Firebase jetonu geçersiz" }, 401);

    const digits = String(phone).replace(/\D/g, "");
    const email = "phone-" + digits + "@phone.metodis.chat";

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const c = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (c.error && !/registered|exists|already/i.test(c.error.message || "")) {
      return json({ ok: false, error: c.error.message }, 500);
    }

    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (link.error) return json({ ok: false, error: link.error.message }, 500);

    const token_hash = (link.data && link.data.properties && link.data.properties.hashed_token) || "";
    if (!token_hash) return json({ ok: false, error: "token_hash üretilemedi" }, 500);

    return json({ ok: true, phone, email, token_hash });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500);
  }
});
