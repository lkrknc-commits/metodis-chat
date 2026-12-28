/* ==========================================================
   Modül: Supabase bulut katmanı
   - kimlik (e-posta/şifre), profil, telefon tekilliği (biber sunucuda)
   - global arama, kalıcı arkadaşlık teklifleri
   - çevrimdışı mesaj kuyruğu, okundu bilgisi
   - 24 saatlik durum (Storage + tablo), izleyen/reaksiyon
   Bağımlılık: supabase-js v2 (index.html'de CDN ile yüklenir)
   ========================================================== */
(function () {
  "use strict";
  const CFG = window.P2P_CONFIG || {};
  let sb = null, readyPromise = null;

  function configured() { return !!(CFG.url && CFG.anonKey && window.supabase); }
  function client() {
    if (!configured()) return null;
    if (!sb) {
      sb = window.supabase.createClient(CFG.url, CFG.anonKey, {
        auth: {
          persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
          /* Opsiyon 1: Web Locks (navigator.locks) bazi Android Chrome/WebView'da takili kaliyor.
             Supabase-js'nin kilit adimini dogrudan calistiriyoruz. */
          lock: function (_name, _acquireTimeout, fn) { return Promise.resolve().then(fn); }
        }
      });
      try {
        sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") window.__p2pPwRecovery = true; });
      } catch (e) {}
    }
    return sb;
  }
  function ready() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise(res => {
      let tries = 0;
      const t = setInterval(() => {
        tries++;
        if (configured() || tries > 40) { clearInterval(t); res(configured()); }
      }, 150);
    });
    return readyPromise;
  }

  /* -------- OAuth geri dönüş (?code= / #access_token=) -------- */
  function cleanAuthUrl() {
    try { history.replaceState({}, document.title, location.origin + location.pathname); } catch (e) {}
  }
  function hasAuthRedirect() {
    return /[?&]code=/.test(location.search) || /[?&]token_hash=/.test(location.search)
        || /(?:\?|&)(error|error_description)=/.test(location.search)
        || /(?:#|&)access_token=/.test(location.hash) || /(?:#|&)error_description=/.test(location.hash)
        || /type=recovery/.test(location.href);
  }
  function isRecovery() {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    return window.__p2pPwRecovery === true || (q.get("type") === "recovery" || h.get("type") === "recovery") || /type=recovery/.test(location.href);
  }
  function recoveryType() {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    const ty = (q.get("type") || h.get("type") || "").toLowerCase();
    if (ty === "recovery") return "recovery";
    if (ty === "invite") return "invite";
    if (ty === "email_change") return "email_change";
    if (ty === "signup") return "signup";
    if (ty === "magiclink") return "magiclink";
    return "email";        // e-posta onay / giriş bağlantısı varsayılanı
  }
  /* token_hash doğrulaması: token tipi şablonla birebir eşleşmeyebilir.
     Sırayla dene, ilk başarılı olanı kullan. */
  async function verifyTokenHash(cl, th) {
    const first = recoveryType();
    const order = [first, "email", "magiclink", "signup", "recovery"];
    const seen = {};
    let lastErr = null;
    for (const ty of order) {
      if (seen[ty]) continue;
      seen[ty] = 1;
      const { data, error } = await cl.auth.verifyOtp({ token_hash: th, type: ty });
      if (!error && data) return { data, error: null, type: ty };
      lastErr = error || lastErr;
    }
    return { data: null, error: lastErr, type: first };
  }
  function redirectError() {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    return q.get("error_description") || h.get("error_description") || q.get("error") || h.get("error") || null;
  }
  async function handleRedirect() {
    const cl = client();
    if (!cl || !hasAuthRedirect()) return { handled: false };
    const err0 = redirectError();
    if (err0) { cleanAuthUrl(); return { handled: true, error: decodeURIComponent(err0).replace(/\+/g, " ") }; }
    let session = null;
    if (/[?&]token_hash=/.test(location.search)) {
      try {
        const th = new URLSearchParams(location.search).get("token_hash");
        const r = await verifyTokenHash(cl, th);
        if (r.error || !r.data) { cleanAuthUrl(); return { handled: true, error: (r.error && r.error.message) || "Bağlantı doğrulanamadı" }; }
        session = r.data.session || null;
        if (session) window.__p2pPwRecovery = (r.type === "recovery");
      } catch (e) { /* aşağıda getSession */ }
    }
    if (!session && /[?&]code=/.test(location.search)) {
      try {
        const { data, error } = await cl.auth.exchangeCodeForSession(location.href);
        if (error) {
          const m = error.message || "exchange_failed";
          if (/already|verifier|auth code/i.test(m)) {
            // kod tüketilmiş olabilir: oturum zaten varsa devam et
            const { data: gs } = await cl.auth.getSession();
            session = gs ? gs.session : null;
          }
          if (!session) { cleanAuthUrl(); return { handled: true, error: m }; }
        } else {
          session = data ? data.session : null;
        }
      } catch (e) { /* aşağıda getSession ile tekrar denenir */ }
    }
    if (!session) {
      session = await new Promise(res => {
        let done = false, sub = null;
        const finish = s => { if (done) return; done = true; clearTimeout(to); try { sub && sub.unsubscribe && sub.unsubscribe(); } catch (e) {} res(s || null); };
        const to = setTimeout(() => finish(null), 5000);
        try {
          const r = cl.auth.onAuthStateChange((ev, s) => { if (s && (ev === "SIGNED_IN" || ev === "INITIAL_SESSION" || ev === "TOKEN_REFRESHED")) finish(s); });
          sub = r ? r.data : null;
        } catch (e) {}
        cl.auth.getSession().then(({ data }) => { if (data && data.session) finish(data.session); }).catch(() => {});
      });
    }
    const rec = isRecovery();
    cleanAuthUrl();
    return { handled: true, session: session || null, recovery: rec };
  }

  /* ---------------- kimlik ---------------- */
  /* Ağ hatasında oturumu "yok" sayma: yerel oturuma düş. Kullanıcı kendiliğinden çıkmasın. */
  function isNetErr(e) {
    if (!e) return false;
    var st = (typeof e.status === "number") ? e.status : -1;
    if (st === 0 || st >= 500) return true;
    var n = String(e.name || ""), m = String(e.message || e);
    if (n === "AuthRetryableFetchError" || n === "TypeError") return true;
    return /failed to fetch|fetch failed|network|timeout|timed out|offline|load failed|internet|connection/i.test(m);
  }
  var _lastNetErr = false;
  function lastNetError() { return _lastNetErr === true; }
  async function cachedSessionUser(c) {
    try {
      const gs = await c.auth.getSession();
      const s = gs && gs.data && gs.data.session;
      if (s && s.user) return s.user;
    } catch (e) {}
    return null;
  }
  async function currentUser() {
    const c = client(); if (!c) return null;
    try {
      const r = await c.auth.getUser();
      if (r && r.data && r.data.user) return r.data.user;
      if (isNetErr(r && r.error)) return await cachedSessionUser(c);
      return null;
    } catch (e) {
      if (isNetErr(e)) return await cachedSessionUser(c);
      return null;
    }
  }
  /* Alt dizin guvenli taban adres (GitHub Pages /repo/ gibi) */
  function siteBase() {
    try { return location.origin + location.pathname.replace(/[^/]*$/, ""); }
    catch (e) { return location.origin + "/"; }
  }
  try { window.P2P_SITE_BASE = siteBase(); } catch (e) {}

  async function signUp({ email, password, username, fullName, phone }) {
    const c = client(); if (!c) throw new Error("Bulut yapılandırılmadı");
    const { data, error } = await c.auth.signUp({
      email, password,
      options: { data: { username, full_name: fullName, phone: phone || "" } }
    });
    if (error) throw error;
    const uid = data.user && data.user.id;
    if (!uid) throw new Error("Kayıt oluşturulamadı");
    // oturum yoksa (e-posta onayı açık) burada durur
    if (!data.session) {
      try { window.__lastSignupEmail = email; } catch (e) {}
      return { needsEmailConfirm: true, userId: uid };
    }
    await c.from("profiles").update({ full_name: fullName, username }).eq("id", uid);
    if (phone) {
      const { error: phErr } = await c.rpc("claim_phone", { p_phone: phone });
      if (phErr) {
        if (/PHONE_TAKEN/.test(phErr.message)) { const e = new Error("PHONE_TAKEN"); e.code = "PHONE_TAKEN"; throw e; }
        throw phErr;
      }
    }
    return { needsEmailConfirm: false, userId: uid };
  }
  function withTimeout(p, ms, msg) {
    return new Promise((res, rej) => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; rej(new Error(msg)); } }, ms);
      Promise.resolve(p).then(
        v => { if (!done) { done = true; clearTimeout(t); res(v); } },
        e => { if (!done) { done = true; clearTimeout(t); rej(e); } }
      );
    });
  }
  async function signIn(email, password) {
    const c = client(); if (!c) throw new Error("Bulut yapılandırılmadı");
    const r = await withTimeout(c.auth.signInWithPassword({ email, password }), 20000,
      "Giris istegi yanit vermedi (20 sn). Sayfayi kapatip yeniden acin ve tekrar deneyin.");
    const { data, error } = r;
    if (error) throw error;
    return data.user;
  }
  /* ---------------- sikayetler ---------------- */
  async function sendComplaint(o) {
    const c = client(); if (!c) throw new Error("Baglanti yok");
    const u = await c.auth.getUser();
    const uid = u && u.data && u.data.user ? u.data.user.id : null;
    if (!uid) throw new Error("Oturum bulunamadi");
    const row = {
      reporter_id: uid,
      target_id: String((o && o.targetId) || ""),
      reporter_name: String((o && o.reporterName) || "").slice(0, 120),
      reporter_avatar: String((o && o.reporterAvatar) || "").slice(0, 400),
      target_avatar: String((o && o.targetAvatar) || "").slice(0, 400),
      target_name: String((o && o.targetName) || ""),
      target_email: String((o && o.targetEmail) || ""),
      target_phone: String((o && o.targetPhone) || ""),
      body: String((o && o.body) || "").slice(0, 4000)
    };
    const { data, error } = await c.from("complaints").insert(row).select("id").single();
    if (error) throw error;
    return data;
  }
  async function myComplaints() {
    const c = client(); if (!c) return [];
    const { data, error } = await c.from("complaints")
      .select("id,body,status,admin_reply,created_at,answered_at")
      .order("created_at", { ascending: false }).limit(50);
    if (error) return [];
    return data || [];
  }

  async function signOut() {
    const c = client(); if (!c) return;
    /* Yalnız BU cihazın oturumu kapanır; diğer cihazların oturumu yaşamaya devam eder. */
    try { await c.auth.signOut({ scope: "local" }); }
    catch (e) { try { await c.auth.signOut({ scope: "local" }); } catch (e2) {} }
  }
  /* ---------------- uygulama ayarlari (admin panelden) ---------------- */
  let _settingsCache = null, _settingsAt = 0;
  async function getSettings(force) {
    const c = client(); if (!c) return {};
    if (!force && _settingsCache && Date.now() - _settingsAt < 60000) return _settingsCache;
    try {
      const { data, error } = await c.from("app_settings").select("key,value");
      if (error) throw error;
      const o = {};
      (data || []).forEach(r => { o[r.key] = r.value || {}; });
      _settingsCache = o; _settingsAt = Date.now();
      return o;
    } catch (e) {
      return _settingsCache || {};
    }
  }
  async function myProfile() {
    const c = client(); if (!c) return null;
    const u = await currentUser(); if (!u) return null;
    let { data, error } = await c.from("profiles").select("id,username,full_name,avatar_url,phone_masked,telegram_id,auth_provider,is_discoverable,show_email,show_phone,allow_video_rec,allow_screenshot,allow_audio_rec,is_online,last_seen,status,role").eq("id", u.id).maybeSingle();
    _lastNetErr = false;
    if (error && isNetErr(error)) { _lastNetErr = true; return null; }
    if (error) {
      /* status/role kolonlari yoksa (admin SQL calistirilmadiysa) eski listeye don.
         Bu durumda onay kapisi da yok; kimse kilitlenmesin. */
      const r2 = await c.from("profiles").select("id,username,full_name,avatar_url,phone_masked,telegram_id,auth_provider,is_discoverable,show_email,show_phone,allow_video_rec,allow_screenshot,allow_audio_rec,is_online,last_seen").eq("id", u.id).maybeSingle();
      data = r2.data;
      if (data) { data.status = "approved"; data.role = "user"; data.__noGate = true; }
    }
    if (data) data.email = (u && u.email) || null;
    if (data) {
      try {
        const rl = await c.from("profiles").select("lang").eq("id", u.id).maybeSingle();
        const lg = (rl && rl.data && rl.data.lang) ? String(rl.data.lang).slice(0, 2).toLowerCase() : "";
        if (lg) {
          data.lang = lg;
          try {
            if (window.I18N && typeof window.I18N.setLang === "function" && window.I18N.getLang() !== lg) window.I18N.setLang(lg);
          } catch (e2) {}
        }
      } catch (e1) {}
    }
    return data || null;
  }
  /* Profildeki dil: cihaz degistirse de ayni hesapta ayni dil kullanilsin (profil tablosunda lang sutunu gerekir) */
  async function getLang() {
    const c = client(); if (!c) return null;
    const u = await currentUser(); if (!u) return null;
    try {
      const r = await c.from("profiles").select("lang").eq("id", u.id).maybeSingle();
      return (r && r.data && r.data.lang) ? String(r.data.lang).slice(0, 2).toLowerCase() : null;
    } catch (e) { return null; }
  }
  async function setLang(l) {
    const c = client(); if (!c) return false;
    const u = await currentUser(); if (!u) return false;
    try {
      const r = await c.from("profiles").update({ lang: String(l || "tr").slice(0, 2).toLowerCase() }).eq("id", u.id);
      return !(r && r.error);
    } catch (e) { return false; }
  }

  /* ---------------- arama & rehber ---------------- */
  async function search(q) {
    const c = client(); if (!c) return [];
    const { data, error } = await c.rpc("search_profiles", { q: q });
    if (error) { console.warn("search", error.message); return []; }
    return (data || []).map(r => ({ id: r.user_id, username: r.username, name: r.full_name, avatar: r.avatar_url, email: r.email, cloud: true }));
  }
  async function matchContacts(phones) {
    const c = client(); if (!c) return [];
    /* once numara -> profil haritasi (girdi numarasini da dondurur) */
    try {
      const r2 = await c.rpc("match_contacts_map", { p_phones: phones });
      if (!r2.error) {
        return (r2.data || []).map(r => ({
          id: r.user_id, uid: r.user_id, phone: r.phone, phone_e164: r.phone,
          username: r.username, name: r.full_name,
          avatar: r.avatar_url, avatar_url: r.avatar_url, cloud: true
        }));
      }
      console.warn("match_contacts_map", r2.error.message);
    } catch (e) { console.warn("match_contacts_map", e && e.message); }
    const { data, error } = await c.rpc("match_contacts", { p_phones: phones });
    if (error) { console.warn("match", error.message); return []; }
    return (data || []).map(r => ({ id: r.user_id, uid: r.user_id, username: r.username, name: r.full_name, avatar: r.avatar_url, avatar_url: r.avatar_url, cloud: true }));
  }

  /* ---------------- arkadaşlık ---------------- */
  async function profilesByIds(ids, strict) {
    const c = client(); if (!c || !ids || !ids.length) return strict ? null : {};
    const map = {};
    let hata = false;
    try {
      const r0 = await c.from("profiles").select("id,username,full_name,avatar_url,presence,last_seen").in("id", ids);
      if (r0.error) { hata = true; console.warn("profilesByIds:tablo", r0.error.message, r0.error.code); }
      (r0.data || []).forEach(p => { map[p.id] = p; });
    } catch (e) { hata = true; console.warn("profilesByIds:tablo", e && e.message); }
    const eksik = ids.filter(function (x) { return x && !map[x]; });
    if (eksik.length) {
      try {
        const r1 = await c.rpc("p2p_profiles_basic", { p_users: eksik });
        if (r1.error) { hata = true; console.warn("profilesByIds:rpc", r1.error.message, r1.error.code); }
        (r1.data || []).forEach(function (p) {
          map[p.id] = { id: p.id, username: p.username, full_name: p.full_name, avatar_url: p.avatar_url };
        });
      } catch (e) { hata = true; console.warn("profilesByIds:rpc", e && e.message); }
    }
    if (strict && hata) return null;
    return map;
  }
  async function listFriendships() {
    const c = client(); if (!c) return { incoming: [], outgoing: [], friends: [] };
    const u = await currentUser(); if (!u) return { incoming: [], outgoing: [], friends: [] };
    const { data, error } = await c.from("friendships").select("*").or(`requester.eq.${u.id},addressee.eq.${u.id}`);
    if (error) { console.warn("friendships", error.message); return { incoming: [], outgoing: [], friends: [] }; }
    const otherIds = (data || []).map(f => f.requester === u.id ? f.addressee : f.requester);
    const profs = await profilesByIds(otherIds);
    const out = { incoming: [], outgoing: [], friends: [] };
    (data || []).forEach(f => {
      const other = f.requester === u.id ? f.addressee : f.requester;
      const p = profs[other] || {};
      const item = { id: other, username: p.username || "", name: p.full_name || p.username || "", avatar: p.avatar_url || "", ts: new Date(f.created_at).getTime(), fid: f.id };
      if (f.status === "accepted") out.friends.push(item);
      else if (f.status === "pending" && f.addressee === u.id) out.incoming.push(item);
      else if (f.status === "pending" && f.requester === u.id) out.outgoing.push(item);
    });
    return out;
  }
  async function sendFriendRequest(userId) {
    const c = client(); if (!c) throw new Error("Bulut yapılandırılmadı");
    const u = await currentUser(); if (!u) throw new Error("Oturum yok");
    const { error } = await c.from("friendships").insert({ requester: u.id, addressee: userId, status: "pending" });
    if (error) {
      if (error.code === "23505") return { already: true };
      throw error;
    }
    return { ok: true };
  }
  async function acceptRequest(friendId) {
    const c = client(); if (!c) return;
    const u = await currentUser(); if (!u) return;
    await c.from("friendships").update({ status: "accepted", updated_at: new Date().toISOString() })
      .or(`and(requester.eq.${friendId},addressee.eq.${u.id}),and(requester.eq.${u.id},addressee.eq.${friendId})`);
  }
  async function removeFriendship(friendId) {
    const c = client(); if (!c) return;
    const u = await currentUser(); if (!u) return;
    await c.from("friendships").delete()
      .or(`and(requester.eq.${friendId},addressee.eq.${u.id}),and(requester.eq.${u.id},addressee.eq.${friendId})`);
  }

  /* ---------------- mesaj kuyruğu ---------------- */
  /* ---------------- varlik (online/offline) ---------------- */
    async function touchPresence(state) {
      const c = client(); if (!c) return;
      const u = await currentUser(); if (!u) return;
      const now = new Date().toISOString();
      const stt = (state === "bg" || state === "busy" || state === "off") ? state : "on";
      const online = stt !== "off";
      const av = stt === "busy" ? "occupied" : "available";
      const bg = stt === "bg";
      /* avail/bg sutunlari varsa yaz (yoksa sessizce eski yola dus) */
      try {
        const r = await c.from("profiles").update({ is_online: online, last_seen: now, avail: av, bg: bg }).eq("id", u.id);
        if (!r || !r.error) return;
      } catch (e) {}
      try { await c.from("profiles").update({ is_online: online, last_seen: now }).eq("id", u.id); } catch (e) {}
    }
    async function leavePresence() {
      const c = client(); if (!c) return;
      const u = await currentUser(); if (!u) return;
      const key = String(window.__p2pDeviceKey || "").slice(0, 40);
      try {
        if (key) {
          const { data, error } = await c.rpc("device_unregister", { p_key: key, p_all: false });
          if (!error && data) {
            /* baska cihaz hala acik ise cevrimici kal */
            if (data.online) return;
            return; /* device_unregister is_online'i kendisi guncelledi */
          }
        }
      } catch (e) {}
      /* yedek yol (devices tablosu yoksa) */
      try { await c.from("profiles").update({ is_online: false, last_seen: new Date().toISOString() }).eq("id", u.id); } catch (e) {}
    }

    /* ---------------- cihaz kaydi (cok cihaz destegi) ---------------- */
    async function deviceRegister(info) {
      const c = client(); if (!c) return null;
      const u = await currentUser(); if (!u) return null;
      const o = info || {};
      try {
        const { data, error } = await c.rpc("device_register", {
          p_key: String(o.deviceKey || "").slice(0, 40),
          p_peer: String(o.peerId || "").slice(0, 140),
          p_label: o.label ? String(o.label).slice(0, 40) : null
        });
        if (error) { console.warn("deviceRegister", error.message); return null; }
        return data;
      } catch (e) { return null; }
    }
    async function devicePeers(uid) {
      const c = client(); if (!c || !uid) return [];
      try {
        const { data, error } = await c.rpc("device_peers", { p_user: uid });
        if (error) { console.warn("devicePeers", error.message); return []; }
        return (data || []).map(r => r.peer_id).filter(Boolean);
      } catch (e) { return []; }
    }
    async function deviceList(uid) {
      const c = client(); if (!c || !uid) return [];
      try {
        const { data, error } = await c.rpc("device_peers", { p_user: uid });
        if (error) return [];
        return data || [];
      } catch (e) { return []; }
    }
    async function deviceUnregister(key, all) {
      const c = client(); if (!c) return null;
      try {
        const { data, error } = await c.rpc("device_unregister", {
          p_key: String(key || "").slice(0, 40), p_all: !!all
        });
        if (error) { console.warn("deviceUnregister", error.message); return null; }
        return data;
      } catch (e) { return null; }
    }
    async function presenceMap(ids) {
      const c = client(); if (!c) return {};
      if (!ids || !ids.length) return {};
      let rows = null;
      try {
        const r = await c.from("profiles").select("id,is_online,last_seen,avail,bg").in("id", ids);
        if (!r.error) rows = r.data || [];
        else {
          const r2 = await c.from("profiles").select("id,is_online,last_seen").in("id", ids);
          if (r2.error) return {};
          rows = r2.data || [];
        }
      } catch (e) { return {}; }
      const map = {}, stMap = {}, now = Date.now();
      (rows || []).forEach(p => {
        const seen = p.last_seen ? new Date(p.last_seen).getTime() : 0;
        const age = seen ? (now - seen) : 1e12;
        const fresh = age < 120000;              /* 25 sn kalp atisi + pay */
        const bg = !!p.bg;
        let st = "off";
        if (p.is_online !== false) {
          if (fresh) st = bg ? "bg" : ((p.avail === "dnd" || p.avail === "occupied" || p.avail === "busy") ? "busy" : "on");
          else if (bg && age < 600000) st = "bg"; /* arka planda zamanlayici kisitli olabilir */
        }
        stMap[p.id] = st;
        map[p.id] = st !== "off";
      });
      try { window.__p2pCloudState = stMap; } catch (e) {}
      return map;
    }

    async function pushMessage({ recipientId, kind, body, meta, clientMsgId }) {
    const c = client(); if (!c) return null;
    const u = await currentUser(); if (!u) return null;
    const { data, error } = await c.from("messages").insert({
      sender_id: u.id, recipient_id: recipientId, kind: kind || "text",
      body: body || "", meta: meta || {}, client_msg_id: clientMsgId || null
    }).select().maybeSingle();
    if (error) { console.warn("pushMessage", error.message); return null; }
    return data;
  }
  async function pullQueue(sinceIso) {
    const c = client(); if (!c) return [];
    const u = await currentUser(); if (!u) return [];
    /* Artimli cagride (sinceIso) eski->yeni; ilk cagride EN YENI 200 mesaj (eski kod en eski 400'u
       cekiyordu, yeni mesajlar 400'den sonra hic gelmiyordu). Sonuc her zaman eskiden yeniye. */
    let q = c.from("messages").select("*").or(`sender_id.eq.${u.id},recipient_id.eq.${u.id}`)
      .order("created_at", { ascending: !!sinceIso }).limit(sinceIso ? 400 : 200);
    if (sinceIso) q = q.gt("created_at", sinceIso);
    const { data, error } = await q;
    if (error) { console.warn("pullQueue", error.message); return []; }
    const rows = data || [];
    return sinceIso ? rows : rows.slice().reverse();
  }
  async function markRead(ids) {
    const c = client(); if (!c || !ids.length) return;
    await c.from("messages").update({ read_at: new Date().toISOString() }).in("id", ids);
  }
  async function deleteForAll(id) {
    const c = client(); if (!c) return;
    await c.from("messages").update({ deleted_for_all: true, body: "" }).eq("id", id);
  }

  /* ---------------- genel bildirim kuyrugu ---------------- */
  async function pushNotify(o) {
    const c = client(); if (!c) return null;
    const u = await currentUser(); if (!u) return null;
    const d0 = o || {};
    if (!d0.toId) return null;
    const { data, error } = await c.from("p2p_notifications").insert({
      user_id: d0.toId, actor_id: u.id, kind: d0.kind || "info",
      title: d0.title || "", body: d0.body || "",
      data: d0.data || {}, client_key: d0.clientKey || null
    }).select().maybeSingle();
    if (error) { console.warn("pushNotify", error.message); return null; }
    return data;
  }
  async function pullNotifies(unreadOnly) {
    const c = client(); if (!c) return [];
    const u = await currentUser(); if (!u) return [];
    let q = c.from("p2p_notifications").select("*").eq("user_id", u.id)
      .order("created_at", { ascending: false }).limit(50);
    if (unreadOnly !== false) q = q.eq("read", false);
    const { data, error } = await q;
    if (error) { console.warn("pullNotifies", error.message); return []; }
    return data || [];
  }
  async function readNotifies(ids) {
    const c = client(); if (!c || !ids || !ids.length) return;
    await c.from("p2p_notifications").update({ read: true }).in("id", ids);
  }

  /* ---------------- durumlar (24 saat) ---------------- */
  /* ---------------- R2 medya (Cloudflare Worker) ---------------- */
  function mediaBase() {
    const w = String(CFG.backupWorker || "").replace(/\/+$/, "");
    return w ? w + "/media/" : "";
  }
  function mediaKey(path) {
    const raw = String(path || "");
    return raw.indexOf("r2:") === 0 ? raw.slice(3) : raw;
  }
  function mediaUrl(path) {
    const base = mediaBase();
    const key = mediaKey(path);
    if (!base || !key) return "";
    return base + key.split("/").map(encodeURIComponent).join("/");
  }
  async function mediaToken() {
    const c = client(); if (!c) return "";
    try { const r = await c.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ""; } catch (e) { return ""; }
  }
  async function r2Put(key, blob) {
    const base = mediaBase(); if (!base) throw new Error("R2 yok");
    const tok = await mediaToken(); if (!tok) throw new Error("Oturum yok");
    const res = await fetch(base + key.split("/").map(encodeURIComponent).join("/"), {
      method: "PUT",
      headers: { Authorization: "Bearer " + tok, "Content-Type": blob.type || "application/octet-stream" },
      body: blob
    });
    if (!res.ok) throw new Error("R2 yukleme: HTTP " + res.status);
    return "r2:" + key;
  }
  async function r2Delete(key) {
    const base = mediaBase(); if (!base) return false;
    const tok = await mediaToken(); if (!tok) return false;
    try {
      const res = await fetch(base + key.split("/").map(encodeURIComponent).join("/"), { method: "DELETE", headers: { Authorization: "Bearer " + tok } });
      return res.ok;
    } catch (e) { return false; }
  }
  async function uploadChatMedia(path, blob) {
    if (mediaBase()) {
      try { return await r2Put(path, blob); } catch (e) { console.warn("[r2] chat upload", e && e.message); }
    }
    const c = client(); if (!c) throw new Error("Bulut yapilandirilmadi");
    const up = await c.storage.from("chat-media").upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: true });
    if (up.error) throw up.error;
    return path;
  }
  async function chatMediaUrl(path) {
    if (String(path || "").indexOf("r2:") === 0) return mediaUrl(path);
    const c = client(); if (!c) throw new Error("Bulut yapilandirilmadi");
    const { data, error } = await c.storage.from("chat-media").createSignedUrl(path, 3600);
    if (error) throw error;
    return data && data.signedUrl;
  }
  async function deleteChatMedia(path) {
    if (String(path || "").indexOf("r2:") === 0) return r2Delete(mediaKey(path));
    const c = client(); if (!c) return false;
    try { const r = await c.storage.from("chat-media").remove([path]); return !r.error; } catch (e) { return false; }
  }
  async function uploadStatus(opts) {
    const { blob, type, durationSec, musicUrl, caption } = opts || {};
    const c = client(); if (!c) throw new Error("Bulut yapılandırılmadı");
    const u = await currentUser(); if (!u) throw new Error("Oturum yok");
    const _wid = (opts && opts.id) ? String(opts.id) : "";
    const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_wid) ? _wid : (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
    const ext = type === "video" ? "webm" : "jpg";
    const key = u.id + "/" + id + "." + ext;
    let stored = "";
    if (mediaBase()) {
      try { stored = await r2Put(key, blob); } catch (e) { console.warn("[r2] status upload", e && e.message); }
    }
    if (!stored) {
      const up = await c.storage.from("status-media").upload(key, blob, { contentType: blob.type || (type === "video" ? "video/webm" : "image/jpeg"), upsert: false });
      if (up.error) throw up.error;
      stored = key;
    }
    const { data, error } = await c.from("statuses").insert({
      id, owner_id: u.id, media_path: stored, media_type: type,
      duration_sec: durationSec || 0, music_url: musicUrl || "", caption: caption || ""
    }).select().maybeSingle();
    if (error) throw error;
    return data;
  }
  async function friendStatuses() {
    const c = client(); if (!c) return [];
    const { data, error } = await c.from("statuses")
      .select("*").gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true });
    if (error) { console.warn("statuses", error.message); return []; }
    const rows = data || [];
    const owners = [...new Set(rows.map(r => r.owner_id))];
    const profs = await profilesByIds(owners);
    return rows.map(r => ({ ...r, owner: profs[r.owner_id] || {} }));
  }
  async function signedUrl(path) {
    if (String(path || "").indexOf("r2:") === 0) return mediaUrl(path);
    const c = client(); if (!c) return null;
    try {
      const { data } = await c.storage.from("status-media").createSignedUrl(path, 3600);
      if (data && data.signedUrl) return data.signedUrl;
    } catch (e) {}
    try {
      const pub = c.storage.from("status-media").getPublicUrl(path);
      if (pub && pub.data && pub.data.publicUrl) return pub.data.publicUrl;
    } catch (e) {}
    return null;
  }
  async function markViewed(statusId) {
    const c = client(); if (!c) return;
    const u = await currentUser(); if (!u) return;
    await c.from("status_views").upsert({ status_id: statusId, viewer_id: u.id }, { onConflict: "status_id,viewer_id" });
  }
  async function react(statusId, { emoji, comment }) {
    const c = client(); if (!c) return;
    const u = await currentUser(); if (!u) return;
    await c.from("status_reactions").insert({ status_id: statusId, user_id: u.id, emoji: emoji || "", comment: comment || "" });
  }
  async function statusInsights(statusId, ts) {
    const c = client(); if (!c) return { views: [], reactions: [] };
    let v, r;
    [v, r] = await Promise.all([
      c.from("status_views").select("viewer_id,viewed_at").eq("status_id", statusId),
      c.from("status_reactions").select("user_id,emoji,comment,created_at").eq("status_id", statusId)
    ]);
    // Eski kayitlarda bulut kimligi yerel kimlikten farkli olabilir: zaman damgasindan eslestir.
    if (!((v && v.data && v.data.length) || (r && r.data && r.data.length)) && ts) {
      try {
        const u = await currentUser();
        if (u) {
          const t0 = new Date(+ts - 20000).toISOString(), t1 = new Date(+ts + 20000).toISOString();
          const q = await c.from("statuses").select("id,created_at").eq("owner_id", u.id).gte("created_at", t0).lte("created_at", t1).order("created_at", { ascending: true }).limit(1);
          const alt = q && q.data && q.data[0] && q.data[0].id;
          if (alt && alt !== statusId) {
            const [v2, r2] = await Promise.all([
              c.from("status_views").select("viewer_id,viewed_at").eq("status_id", alt),
              c.from("status_reactions").select("user_id,emoji,comment,created_at").eq("status_id", alt)
            ]);
            if ((v2 && v2.data && v2.data.length) || (r2 && r2.data && r2.data.length)) { v = v2; r = r2; }
          }
        }
      } catch (e) {}
    }
    const ids = [...new Set([...(v.data || []).map(x => x.viewer_id), ...(r.data || []).map(x => x.user_id)])];
    const profs = await profilesByIds(ids);
    return {
      views: (v.data || []).map(x => ({ ...x, profile: profs[x.viewer_id] || {} })),
      reactions: (r.data || []).map(x => ({ ...x, profile: profs[x.user_id] || {} }))
    };
  }

  /* ---------------- realtime ---------------- */
  let chan = null, rtState = "idle", rtRetry = 0, rtTimer = null, rtArgs = null;
  function rtSet(s) {
    rtState = s;
    try { if (rtArgs && typeof rtArgs.onChannel === "function") rtArgs.onChannel(s); } catch (e) {}
    if (s === "ok") rtRetry = 0;
  }
  function scheduleRtReconnect() {
    if (rtTimer) return;
    rtRetry = Math.min(rtRetry + 1, 5);
    const wait = Math.min(30000, 1500 * Math.pow(2, rtRetry - 1));
    rtTimer = setTimeout(function () { rtTimer = null; subscribe(rtArgs || {}); }, wait);
  }
  async function subscribe(opts) {
    rtArgs = opts || {};
    if (rtTimer) { clearTimeout(rtTimer); rtTimer = null; }
    const c = client(); if (!c) { rtSet("down"); return; }
    const u = await currentUser(); if (!u) { rtSet("down"); return; }
    if (chan) { try { c.removeChannel(chan); } catch (e) {} chan = null; }
    rtSet("connecting");
    const ch = c.channel("p2p-sync-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    chan = ch;
    ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "recipient_id=eq." + u.id },
        p => rtArgs.onMessage && rtArgs.onMessage(p.new))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "sender_id=eq." + u.id },
        p => rtArgs.onMessage && rtArgs.onMessage(p.new))
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" },
        p => rtArgs.onFriendship && rtArgs.onFriendship(p))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "statuses" },
        p => rtArgs.onStatus && rtArgs.onStatus(p.new))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "statuses" },
        p => rtArgs.onStatusDelete && rtArgs.onStatusDelete(p.old))
      .subscribe(function (status) {
        if (ch !== chan) return;
        if (status === "SUBSCRIBED") rtSet("ok");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          rtSet("down");
          scheduleRtReconnect();
        }
      });
  }
  function realtimeOk() { return rtState === "ok"; }
  function rtKick() {
    if (rtState === "ok") return;
    if (rtTimer) { clearTimeout(rtTimer); rtTimer = null; }
    rtRetry = 0;
    try { subscribe(rtArgs || {}); } catch (e) {}
  }


  /* ---------------- OAuth / OTP / Telegram ---------------- */
  async function signInWithOAuth(provider) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const redirectTo = native ? "metodischat://auth" : (location.origin + location.pathname);
    const { data, error } = await cl.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectTo, skipBrowserRedirect: true }
    });
    if (error) throw error;
    if (data && data.url) {
      if (native) {
        // Capacitor WebView: dis konaga giden ana cerceve yonlendirmesi sistem tarayicisinda acilir
        // (BridgeWebViewClient -> Bridge.launchIntent -> ACTION_VIEW).
        // Eski "intent://..." adresi WebView tarafindan islenmiyordu (ActivityNotFoundException sessizce yutuluyordu)
        // -> tarayici hic acilmiyordu. Duz https adresi kullan.
        location.href = data.url;
        return { redirected: true, external: true };
      }
      location.href = data.url; return { redirected: true };
    }
    return { redirected: false };
  }

  /* -------- Derin baglanti: metodischat://auth?code=... (Chrome'dan donus) -------- */
  async function handleDeepLink(url) {
    const cl = client();
    if (!cl || !url) return { handled: false };
    let s = String(url || "");
    if (!/^metodischat:\/\//i.test(s)) return { handled: false };
    s = s.replace(/^metodischat:\/\//i, "https://deep.local/");
    const q = {}, h = {};
    try {
      const u = new URL(s);
      u.searchParams.forEach((v, k) => { q[k] = v; });
      const hh = u.hash.replace(/^#/, "");
      if (hh) new URLSearchParams(hh).forEach((v, k) => { h[k] = v; });
    } catch (e) {}
    const err = q.error_description || h.error_description || q.error || h.error;
    if (err) return { handled: true, error: String(err).replace(/\+/g, " ") };
    let session = null;
    if (q.code) {
      try {
        const { data, error } = await cl.auth.exchangeCodeForSession(String(q.code));
        if (error) {
          const m = error.message || "exchange_failed";
          if (/already|verifier|auth code/i.test(m)) {
            const { data: gs } = await cl.auth.getSession();
            session = gs ? gs.session : null;
          }
          if (!session) return { handled: true, error: m };
        } else session = data ? data.session : null;
      } catch (e) {}
    }
    if (!session && h.access_token) {
      try {
        const { data, error } = await cl.auth.setSession({ access_token: h.access_token, refresh_token: h.refresh_token || "" });
        if (!error) session = data ? data.session : null;
      } catch (e) {}
    }
    if (!session) {
      try { const { data: gs } = await cl.auth.getSession(); session = gs ? gs.session : null; } catch (e) {}
    }
    return { handled: true, session: session || null };
  }
  /* ============ E-POSTA BEKCISI (kod yolu kaldirildi) ============
     email-otp fonksiyonu artik oturum ACMAZ; yalnizca adresin
     kullanilabilir oldugunu denetler (format + disposable + MX).
     Oturum, Supabase'in kendi onay e-postasi ile acilir. */
  function fnMissing(e) {
    const m = String((e && (e.message || e.name)) || e || "");
    return /404|not found|Failed to send|FunctionsFetchError|NetworkError|Edge Function/i.test(m);
  }
  const DISP_LOCAL = ["mailinator.com","guerrillamail.com","10minutemail.com","temp-mail.org",
    "yopmail.com","trashmail.com","maildrop.cc","getnada.com","sharklasers.com","tempmail.com",
    "throwawaymail.com","dispostable.com","mailnesia.com","1secmail.com","moakt.com","tempr.email"];
  function localCheck(email) {
    const e = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) {
      return { ok: false, code: "BAD_FORMAT", error: "Geçerli bir e-posta adresi girin." };
    }
    const d = e.split("@")[1] || "";
    if (DISP_LOCAL.indexOf(d) >= 0) {
      return { ok: false, code: "DISPOSABLE", error: "Tek kullanımlık e-posta adresleri kabul edilmiyor." };
    }
    return { ok: true, deliverable: true, offline: true };
  }
  async function checkEmail(email) {
    const cl = client();
    if (!cl) return localCheck(email);
    try {
      const { data, error } = await cl.functions.invoke("email-otp", { body: { action: "check", email } });
      if (error) throw error;
      if (data && data.ok === false) {
        return { ok: false, code: data.code || "", error: data.error || "Bu e-posta adresi kullanılamıyor." };
      }
      return { ok: true, deliverable: true, mxCount: (data && data.mx_count) || 0 };
    } catch (e) {
      if (!fnMissing(e)) {
        return { ok: true, deliverable: true, warn: String((e && e.message) || e) };
      }
      return localCheck(email);
    }
  }
  /* Supabase'in kendi onay e-postasini tekrar gonder */
  async function resendConfirm(email) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const { error } = await cl.auth.resend({ type: "signup", email, options: { emailRedirectTo: siteBase() } });
    if (error) throw error;
    return { ok: true };
  }
  /* Bu iki isim yalnizca geriye uyum icin duruyor; arayuzde kapali. */
  async function sendEmailOtp() {
    const e = new Error("E-posta kodu yöntemi kaldırıldı. Google veya e-posta + şifre ile giriş yapın.");
    e.remote = true; throw e;
  }
  async function signInEmailOtp() { return sendEmailOtp(); }
  async function verifyEmailOtp() { return sendEmailOtp(); }
  async function telegramVerify(code) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const { data, error } = await cl.functions.invoke("telegram-otp", { body: { action: "verify", code } });
    if (error) throw error;
    if (!data || !data.ok) throw new Error((data && data.error) || "Kod doğrulanamadı");
    const { error: e2 } = await cl.auth.signInWithPassword({ email: data.email, password: data.password });
    if (e2) throw e2;
    return { needsProfile: !!data.needsProfile };
  }
  async function resetPassword(email) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const redirectTo = siteBase();
    const r = await withTimeout(cl.auth.resetPasswordForEmail(email, { redirectTo: redirectTo }), 20000,
      "İstek yanıt vermedi (20 sn). İnterneti kontrol edip tekrar deneyin.");
    if (r && r.error) throw r.error;
    return { ok: true };
  }
  async function updatePassword(newPassword) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const { data, error } = await cl.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data ? data.user : null;
  }
  async function telegramBotName() {
    const local = (window.P2P_CONFIG && window.P2P_CONFIG.telegramBot) || null;
    if (local) return local;
    const cl = client(); if (!cl) return null;
    try {
      const { data } = await cl.functions.invoke("telegram-otp", { body: { action: "status" } });
      return data && data.bot ? data.bot : null;
    } catch (e) { return null; }
  }
  async function completeProfile({ username, fullName, phone }) {
    const cl = client(); if (!cl) throw new Error("Bulut yapılandırılmadı");
    const u = await currentUser(); if (!u) throw new Error("Oturum yok");
    const { error } = await cl.from("profiles").update({
      username: username, full_name: fullName || ""
    }).eq("id", u.id);
    if (error) {
      if (error.code === "23505" || /duplicate/i.test(error.message)) {
        const e = new Error("USERNAME_TAKEN"); e.code = "USERNAME_TAKEN"; throw e;
      }
      throw error;
    }
    if (phone) {
      const { error: ph } = await cl.rpc("claim_phone", { p_phone: phone });
      if (ph) {
        if (/PHONE_TAKEN/.test(ph.message)) { const e = new Error("PHONE_TAKEN"); e.code = "PHONE_TAKEN"; throw e; }
        throw ph;
      }
    }
    return await myProfile();
  }
  function needsProfile(p) { return !p || !p.username; }

  
/* ---------------- TELEFON + SMS OTP ---------------- */
async function sendPhoneOtp(phone) {
  const r = await cl.functions.invoke("phone-otp", { body: { action: "send", phone: String(phone || "") } });
  let d = r && r.data, e = r && r.error;
  if (e) {
    let msg = e.message || String(e);
    try { if (e.context && typeof e.context.json === "function") { const j = await e.context.json(); if (j && j.error) msg = j.error; } } catch (_) {}
    if (d && d.error) msg = d.error;
    throw new Error(msg);
  }
  if (!d || !d.ok) throw new Error((d && d.error) || "SMS gönderilemedi");
  return d;
}
async function verifyPhoneOtp(phone, code) {
  const r = await cl.functions.invoke("phone-otp", { body: { action: "verify", phone: String(phone || ""), code: String(code || "") } });
  let d = r && r.data, e = r && r.error;
  if (e) {
    let msg = e.message || String(e);
    try { if (e.context && typeof e.context.json === "function") { const j = await e.context.json(); if (j && j.error) msg = j.error; } } catch (_) {}
    if (d && d.error) msg = d.error;
    throw new Error(msg);
  }
  if (!d || !d.ok || !d.token_hash) throw new Error((d && d.error) || "Kod doğrulanamadı");
  const v = await cl.auth.verifyOtp({ token_hash: d.token_hash, type: "magiclink" });
  if (v && v.error) throw new Error(v.error.message || "Oturum açılamadı");
  return d;
}
async function myPhone() {
  try {
    const c = client(); if (!c) return "";
    try {
      const r = await c.rpc("my_phone");
      if (r && !r.error && typeof r.data === "string" && r.data) return r.data;
    } catch (_) {}
    const r2 = await c.auth.getUser();
    const u = r2 && r2.data && r2.data.user;
    return (u && u.user_metadata && u.user_metadata.phone) || "";
  } catch (_) { return ""; }
}
async function setPhone(phone) {
  const c = client(); if (!c) throw new Error("Bulut yapılandırılmadı");
  const r = await c.rpc("set_my_phone", { p_phone: String(phone || "") });
  if (r && r.error) {
    const m = String(r.error.message || "");
    if (/PHONE_TAKEN/.test(m)) { const e = new Error("PHONE_TAKEN"); e.code = "PHONE_TAKEN"; throw e; }
    if (/BAD_PHONE/.test(m)) { const e = new Error("BAD_PHONE"); e.code = "BAD_PHONE"; throw e; }
    if (/Could not find the function|does not exist|PGRST202/i.test(m)) return { ok: false, missing: true };
    throw r.error;
  }
  return { ok: true, phone: String((r && r.data) || phone || "") };
}

  async function deleteConversation(peerUid) {
    const c = client(); if (!c || !peerUid) return { ok: false };
    const u = await currentUser(); if (!u) return { ok: false };
    try {
      await c.from("messages").delete()
        .or(`and(sender_id.eq.${u.id},recipient_id.eq.${peerUid}),and(sender_id.eq.${peerUid},recipient_id.eq.${u.id})`);
    } catch (e) {}
    try { await c.from("friendships").delete()
      .or(`and(requester_id.eq.${u.id},addressee_id.eq.${peerUid}),and(requester_id.eq.${peerUid},addressee_id.eq.${u.id})`); } catch (e) {}
    try { await c.from("notifications").delete().eq("user_id", peerUid); } catch (e) {}
    try {
      const { data: fl } = await c.storage.from("chat-media").list(peerUid, { limit: 200 });
      if (fl && fl.length) await c.storage.from("chat-media").remove(fl.map(x => peerUid + "/" + x.name));
    } catch (e) {}
    return { ok: true };
  }

  
  /* ---------------- profil fotografi: storage + profiles.avatar_url ---------------- */
  async function saveAvatar(dataUrl) {
    const c = client(); if (!c) throw new Error("Bulut yapilandirilmadi");
    const s0 = String(dataUrl || "");
    if (s0.indexOf("data:") !== 0) return s0;
    const u = await currentUser(); if (!u) return "";
    const blob = await (await fetch(s0)).blob();
    const ext = (blob.type && blob.type.indexOf("png") > -1) ? "png" : "jpg";
    const path = u.id + "/avatar." + ext;
    const up = await c.storage.from("avatars").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true });
    if (up.error) throw up.error;
    let url = "";
    try { const gu = c.storage.from("avatars").getPublicUrl(path); url = (gu && gu.data && gu.data.publicUrl) || ""; } catch (e) {}
    if (!url) throw new Error("Avatar URL alinamadi");
    const urlT = url + "?v=" + Date.now();
    try { const r = await c.from("profiles").update({ avatar_url: urlT }).eq("id", u.id); if (r.error) console.warn("saveAvatar", r.error.message); } catch (e) {}
    return urlT;
  }

window.P2PCloud = { saveAvatar: saveAvatar,
    sendPhoneOtp: sendPhoneOtp, verifyPhoneOtp: verifyPhoneOtp, myPhone: myPhone, setPhone: setPhone,
    checkEmail, resendConfirm, getSettings,
    configured, ready, client,
    currentUser, lastNetError, signUp, signIn, signOut, myProfile, sendComplaint, myComplaints,
    search, matchContacts, profilesByIds,
    signInWithOAuth, handleDeepLink, signInEmailOtp, sendEmailOtp, verifyEmailOtp, telegramVerify, telegramBotName,
    handleRedirect, hasAuthRedirect, cleanAuthUrl, isRecovery,
    resetPassword, updatePassword,
    completeProfile, needsProfile,
    listFriendships, sendFriendRequest, acceptRequest, removeFriendship,
    touchPresence, leavePresence, presenceMap,
    deviceRegister, devicePeers, deviceList, deviceUnregister,
    pushMessage, pullQueue, markRead, deleteForAll, deleteConversation, pushNotify, pullNotifies, readNotifies,
    uploadStatus, friendStatuses, signedUrl, uploadChatMedia, chatMediaUrl, deleteChatMedia, markViewed, react, statusInsights,
    getLang, setLang,
    subscribe, realtimeOk, rtKick
  };
})();

/* ===== Bagimsiz yedek: e-posta bekcisi cagrilari =====
   P2PCloud nesnesine checkEmail/resendConfirm eklenemediyse
   dogrudan Edge Function'a gider. */
(function () {
  var SB_URL = "https://uvzopmkttkcrtdlrkhmw.supabase.co", SB_KEY = "sb_publishable_1v5ZT00uGpJ7j444aDWkBw_PlMfAThF";
  function call(fn, body) {
    return fetch(SB_URL + "/functions/v1/" + fn, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SB_KEY, Authorization: "Bearer " + SB_KEY },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  window.P2PCheckLocal = function (email) {
    var e = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return { ok: false, code: "BAD_FORMAT", error: "Geçerli bir e-posta adresi girin." };
    var d = e.split("@")[1] || "";
    var bad = ["mailinator.com","guerrillamail.com","10minutemail.com","temp-mail.org","yopmail.com","trashmail.com","maildrop.cc","getnada.com"];
    if (bad.indexOf(d) >= 0) return { ok: false, code: "DISPOSABLE", error: "Tek kullanımlık e-posta adresleri kabul edilmiyor." };
    return { ok: true, deliverable: true };
  };
  function pickCheck() {
    if (window.P2PCloud && typeof window.P2PCloud.checkEmail === "function") return window.P2PCloud.checkEmail;
    return function (email) {
      return call("email-otp", { action: "check", email: email }).then(function (d) {
        if (d && d.ok === false) return { ok: false, code: d.code || "", error: d.error || "Bu e-posta kullanılamıyor." };
        if (d && d.ok === true) return { ok: true, deliverable: true };
        return window.P2PCheckLocal(email);
      }).catch(function () { return window.P2PCheckLocal(email); });
    };
  }
  window.p2pCheckEmail = function (email) { return pickCheck()(email); };
})();

/* ---- IP yakalama: giris sonrasi sunucuya signup_ip yazar ---- */
(function(){
  var busy=false;
  async function pubIp(){
    try { var r=await fetch("https://api.ipify.org?format=json",{cache:"no-store"}); var j=await r.json(); return (j&&j.ip)?String(j.ip):""; } catch(e){ return ""; }
  }
  async function captureIp(){
    if (busy) return null; busy=true;
    try {
      var C=window.P2PCloud; if(!C||typeof C.client!=="function") return null;
      var c=C.client(); if(!c) return null;
      var ss=await c.auth.getSession(); if(!ss||!ss.data||!ss.data.session) return null;
      var ip=await pubIp();
      var r=await c.rpc("p2p_set_signup_ip",{ p_ip: ip||null });
      if (r && r.error) { try{ console.warn("p2p_set_signup_ip", r.error.message); }catch(e){} return null; }
      return (r&&r.data)||ip||null;
    } catch(e){ return null; } finally { busy=false; }
  }
  try { window.P2PCloud.captureIp=captureIp; } catch(e){}
  try { setTimeout(function tick(){ captureIp(); setTimeout(tick,60000); }, 4000); } catch(e){}
})();
