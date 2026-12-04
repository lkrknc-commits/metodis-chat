// =====================================================================
// Supabase Edge Function: email-otp  (v3 - E-POSTA BEKCISI)
//
// 6 HANELI KOD / ANLIK KOD YOLU TAMAMEN KALDIRILDI.
// Bu fonksiyon artik oturum ACMAZ. Yalnizca bir e-posta adresinin
// kullanilabilir olup olmadigini denetler:
//   action = "status"  -> fonksiyon ayakta mi
//   action = "check"   -> format + tek kullanimlik alan adi + MX kaydi
//
// Oturum acma isini Supabase'in KENDI onay e-postasi yapar
// ("Confirm email" acik + Custom SMTP). Boylece e-posta sahipligi
// gercekten kanitlanir.
//
// Deploy: supabase functions deploy email-otp --no-verify-jwt
// =====================================================================

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ---- Tek kullanimlik (disposable) alan adlari ---- */
const DISPOSABLE = new Set([
  "mailinator.com","guerrillamail.com","guerrillamail.net","guerrillamail.org","sharklasers.com",
  "10minutemail.com","10minutemail.net","temp-mail.org","tempmail.com","tempmail.net","tempmailo.com",
  "throwawaymail.com","yopmail.com","yopmail.fr","getnada.com","nada.email","dispostable.com",
  "trashmail.com","trashmail.de","maildrop.cc","mailnesia.com","spam4.me","grr.la","mailcatch.com",
  "fakeinbox.com","mintemail.com","mohmal.com","emailondeck.com","burnermail.io","33mail.com",
  "mailtemp.info","tempr.email","discard.email","mailnull.com","spambox.us","spamgourmet.com",
  "mailsac.com","inboxkitten.com","email-temp.com","tempinbox.com","moakt.com","luxusmail.org",
  "mytemp.email","tmpmail.org","tmpmail.net","1secmail.com","1secmail.net","1secmail.org",
  "guerrillamailblock.com","pokemail.net","spam.la","klzlk.com","mt2009.com","thankyou2010.com",
  "veryrealemail.com","mailforspam.com","mailmetrash.com","trash2009.com","spamavert.com",
  "tempail.com","tempmailaddress.com","throwawaymail.net","wegwerfmail.de","wegwerfmail.net",
  "byom.de","einrot.com","frapmail.com","getairmail.com","kurzepost.de","mailbox.org.invalid",
  "meltmail.com","msgos.com","mytrashmail.com","nospamfor.us","objectmail.com","proxymail.eu",
  "rcpt.at","safe-mail.net","sofimail.com","spamherelots.com","superrito.com","teleworm.us",
  "trbvm.com","trbvn.com","trbvo.com","tyldd.com","uggsrock.com","webemail.me","zetmail.com",
  "cock.li","cumallover.me","horsefucker.org","national.shitposting.agency","tuta.io.invalid",
  "armyspy.com","dayrep.com","einrot.de","fleckens.hu","gustr.com","jourrapide.com",
  "rhyta.com","teleworm.com","superposta.com","cuvox.de","gero.us","gurumail.xyz",
]);

/* Rol hesaplari: tek kisiye ait olmadigi icin kayit icin uygun degil */
const ROLE = new Set(["admin","administrator","info","support","sales","postmaster","hostmaster",
  "abuse","webmaster","noreply","no-reply","billing","office","contact","help","root"]);

/* ---- MX kaydi: DNS-over-HTTPS (Cloudflare) ----
   DNS sorgusu basarisiz olursa ENGELLEMEYIZ (fail-open),
   boylece gecici ag sorunu kayitlari kilitlemez. */
async function mxLookup(domain: string) {
  try {
    const r = await fetch(
      "https://cloudflare-dns.com/dns-query?type=MX&name=" + encodeURIComponent(domain),
      { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(4000) },
    );
    if (!r.ok) return { known: false, mx: [] as string[] };
    const d = await r.json();
    const mx = (d?.Answer ?? [])
      .filter((a: any) => a.type === 15)
      .map((a: any) => String(a.data ?? "").replace(/^\d+\s+/, "").replace(/\.$/, ""))
      .filter(Boolean);
    return { known: true, mx };
  } catch {
    return { known: false, mx: [] as string[] };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "Yalnizca POST" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "Gecersiz istek" }, 400); }

  const action = String(body?.action ?? "");

  if (action === "status") {
    return json({ ok: true, mode: "guard", version: 3, checks: ["format", "disposable", "mx"], disposable_count: DISPOSABLE.size });
  }

  const email = String(body?.email ?? "").trim().toLowerCase();

  if (action === "check") {
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return json({ ok: false, code: "BAD_FORMAT", error: "Geçerli bir e-posta adresi girin." });
    }
    const domain = email.split("@")[1] ?? "";
    const local = email.split("@")[0] ?? "";

    if (DISPOSABLE.has(domain)) {
      return json({ ok: false, code: "DISPOSABLE", error: "Tek kullanımlık e-posta adresleri kabul edilmiyor. Kendi kalıcı adresinizi kullanın." });
    }
    if (ROLE.has(local)) {
      return json({ ok: false, code: "ROLE", error: "Bu adres kişisel bir hesap değil. Kendi e-posta adresinizi kullanın." });
    }

    const res = await mxLookup(domain);
    if (res.known && res.mx.length === 0) {
      const a = await fetch("https://cloudflare-dns.com/dns-query?type=A&name=" + encodeURIComponent(domain),
        { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(4000) }).catch(() => null);
      let hasA = false;
      try {
        const ad: any = a ? await a.json() : {};
        hasA = (ad?.Answer ?? []).some((x: any) => x.type === 1);
      } catch { hasA = true; }
      if (!hasA) {
        return json({ ok: false, code: "NO_MX", error: "Bu alan adı e-posta kabul etmiyor gibi görünüyor. Adresi kontrol edin." });
      }
    }

    return json({ ok: true, deliverable: true, domain, mx_count: res.mx.length, mx_known: res.known });
  }

  return json({ ok: false, error: "Bilinmeyen islem. Gecerli: status, check" }, 400);
});
