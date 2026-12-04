// =====================================================================
// Supabase Edge Function: telegram-otp
// Tek fonksiyon, iki görev:
//   1) Telegram webhook  -> /start gelince 6 haneli kod üretip kullanıcıya yollar
//   2) Uygulamadan doğrulama -> kodu kontrol eder, hesabı oluşturur/bulur ve
//      deterministik bir parola ile oturum açılmasını sağlar
//
// Dağıtım:
//   supabase functions deploy telegram-otp --no-verify-jwt
// Gizli değerler:
//   supabase secrets set TELEGRAM_BOT_TOKEN=123456:ABC...
//   supabase secrets set TELEGRAM_WEBHOOK_SECRET=rastgele-uzun-anahtar
// Webhook kaydı:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<PROJE>.supabase.co/functions/v1/telegram-otp&secret_token=<SECRET>"
// =====================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BOT = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const HOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const URL_SB = Deno.env.get("SUPABASE_URL") ?? "";
const SRV = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(URL_SB, SRV, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

async function tg(method: string, payload: unknown) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return r.json();
}

function sixDigits(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(100000 + (a[0] % 900000));
}

// Telegram kimliğinden deterministik parola üret (bot doğrulaması = kimlik kanıtı)
async function derivePassword(telegramId: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(SRV),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("tg:" + telegramId));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* boş gövde */ }

  // ---------- 1) TELEGRAM WEBHOOK ----------
  if (body && (body.update_id !== undefined || body.message)) {
    if (HOOK_SECRET && req.headers.get("x-telegram-bot-api-secret-token") !== HOOK_SECRET) {
      return json({ ok: false, error: "secret" }, 401);
    }
    const msg = body.message ?? body.edited_message;
    if (!msg || !msg.chat) return json({ ok: true });

    const chatId = msg.chat.id as number;
    const text = String(msg.text ?? "");
    const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || "Kullanıcı";

    if (text.startsWith("/start") || text === "") {
      const code = sixDigits();
      const { error } = await admin.from("otp_codes").insert({
        telegram_id: chatId, code, purpose: "login",
      });
      if (error) {
        await tg("sendMessage", { chat_id: chatId, text: "Sunucu hatası, birazdan tekrar deneyin." });
        return json({ ok: false, error: error.message }, 500);
      }
      await tg("sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        text: `Merhaba <b>${name}</b>!\n\nP2P Smart Chat giriş kodunuz:\n\n<b>${code}</b>\n\n` +
              `Kod 5 dakika geçerlidir ve tek kullanımlıktır.\nUygulamaya dönüp bu kodu girin.`,
      });
      return json({ ok: true });
    }

    await tg("sendMessage", {
      chat_id: chatId,
      text: "Giriş kodu almak için /start yazın.",
    });
    return json({ ok: true });
  }

  // ---------- 2) UYGULAMADAN DOĞRULAMA ----------
  const action = body?.action;
  if (action === "verify") {
    const code = String(body?.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) return json({ ok: false, error: "Kod 6 haneli olmalı" }, 400);

    const { data: rows, error } = await admin
      .from("otp_codes")
      .select("*")
      .eq("code", code)
      .eq("used", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1);

    if (error) return json({ ok: false, error: error.message }, 500);
    if (!rows || !rows.length) return json({ ok: false, error: "Kod geçersiz veya süresi doldu" }, 400);

    const otp = rows[0];
    // tek kullanımlık: hemen işaretle
    const { error: updErr } = await admin.from("otp_codes")
      .update({ used: true }).eq("id", otp.id).eq("used", false);
    if (updErr) return json({ ok: false, error: updErr.message }, 500);

    const telegramId = Number(otp.telegram_id);
    const email = `tg_${telegramId}@telegram.local`;
    const password = await derivePassword(telegramId);

    // kullanıcı var mı?
    const { data: prof } = await admin.from("profiles")
      .select("id,username,phone_hash").eq("telegram_id", telegramId).maybeSingle();

    if (!prof) {
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { telegram_id: String(telegramId), full_name: "" },
        app_metadata: { provider: "telegram" },
      });
      if (cErr) return json({ ok: false, error: cErr.message }, 500);
      await admin.from("profiles")
        .update({ telegram_id: telegramId, auth_provider: "telegram", email })
        .eq("id", created.user.id);
    } else {
      // var olan kullanıcının parolasını tazele (deterministik, aynı çıkar)
      await admin.auth.admin.updateUserById(prof.id, { password });
    }

    return json({ ok: true, email, password, needsProfile: !prof || !prof.username || !prof.phone_hash });
  }

  if (action === "status") {
    const info = BOT ? await tg("getMe", {}) : { ok: false };
    return json({ ok: true, bot: info?.result?.username ?? null });
  }

  return json({ ok: false, error: "bilinmeyen istek" }, 400);
});
