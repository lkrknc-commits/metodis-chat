

  /* Desktop QR-only gate helper (t90)
     Default: desktop QR-only.
     Admin override: login_modes.desktop_qr_only === false ise kapat. */
  function __p2pIsDesktop() {
    try {
      if (window.__P2P_IS_DESKTOP != null) return !!window.__P2P_IS_DESKTOP;
      var ua = navigator.userAgent || "";
      var isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
      var fine = false;
      try { fine = !!(window.matchMedia && matchMedia('(pointer:fine)').matches); } catch(e) {}
      return !isMobile && (fine || (window.innerWidth >= 820));
    } catch (e) { return false; }
  }
  function __p2pApplyDesktopGate(modes) {
    try {
      if (!__p2pIsDesktop()) return;
      var m = modes || {};
      var v = null;
      if (typeof m.desktop_qr_only === 'boolean') v = m.desktop_qr_only;
      else if (typeof m.desktopQrOnly === 'boolean') v = m.desktopQrOnly;
      else if (typeof m.pc_qr_only === 'boolean') v = m.pc_qr_only;
      else if (typeof m.pcQrOnly === 'boolean') v = m.pcQrOnly;
      if (v === false) {
        window.__P2P_QR_ONLY__ = false;
        try { document.documentElement.classList.remove('p2p-qr-only'); } catch(_) {}
      } else {
        window.__P2P_QR_ONLY__ = true;
        try { document.documentElement.classList.add('p2p-qr-only'); } catch(_) {}
      }
    } catch (e) {}
  }
/* ==========================================================
   Modül: Kayıt + SMS doğrulama + kalıcı oturum  ve
          Web QR oturum eşleştirme
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const ACC_KEY = "p2p_account";
  const REG_KEY = "p2p_accounts";
  const PROF_KEY = "p2p_profile_v2";
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : null);

  /* ---------- kimlik ---------- */
  const normPhone = p => String(p || "").replace(/[^0-9]/g, "");
  // aynı numaranın farklı yazımlarını (0555… / +90555…) yakalamak için son 10 hane
  const tailOf = p => normPhone(p).slice(-10);
  async function sha256Hex(t) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  async function phoneHash(phone) { return sha256Hex("p2psmartchat:v2:" + normPhone(phone)); }
  function makeId() { return "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /* ---------- IndexedDB: hesap defteri ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      const r = indexedDB.open("p2p_auth_db", 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("accounts")) d.createObjectStore("accounts", { keyPath: "hash" }); };
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    });
    return dbp;
  }
  async function dbPutAccount(rec) {
    const d = await db(); if (!d) return;
    return new Promise(res => { const t = d.transaction("accounts", "readwrite"); t.objectStore("accounts").put(rec); t.oncomplete = () => res(true); t.onerror = () => res(false); });
  }
  async function dbGet(hash) {
    const d = await db(); if (!d) return null;
    return new Promise(res => { const t = d.transaction("accounts", "readonly"); const q = t.objectStore("accounts").get(hash); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  }

  /* ---------- oturum durumu ---------- */
  function currentAccount() { return LS.get(ACC_KEY, null); }
  function hasProfile() { return !!LS.get(PROF_KEY, null); }

  /* ---------- arayüz ---------- */
  /* ---------- arayüz: Kayıt / Giriş ---------- */
  let AUTH_MODE = "register";
  function buildLocalOverlay() {
    if ($("authOverlay")) return;
    const ov = document.createElement("section");
    ov.id = "authOverlay"; ov.className = "auth-overlay";
    ov.innerHTML =
      '<div class="auth-card glass auth-box">' +
        '<img src="icons/icon-192.png" alt="" class="auth-logo">' +
        '<h1>Metodis Smart Chat</h1>' +
        '<nav class="auth-tabs">' +
          '<button class="auth-tab active" id="tabReg" data-mode="register">Kayıt Ol</button>' +
          '<button class="auth-tab" id="tabLog" data-mode="login">Giriş Yap</button>' +
        '</nav>' +
        '<div id="authForm">' +
          '<label class="field auth-only-reg"><span>Kullanıcı adı</span><input id="regUser" maxlength="20" placeholder="ornek_kullanici" autocomplete="username" spellcheck="false"></label>' +
          '<label class="field auth-only-reg"><span>Ad Soyad</span><input id="regName" maxlength="40" placeholder="Adınız Soyadınız" autocomplete="name"></label>' +
          '<label class="field"><span>E-posta</span><input id="regMail" type="email" placeholder="ornek@mail.com" autocomplete="email" spellcheck="false"></label>' +
          '<label class="field auth-only-reg"><span>Telefon (opsiyonel)</span><input id="regPhone" maxlength="20" inputmode="tel" placeholder="+90 5xx xxx xx xx" autocomplete="tel"></label>' +
          '<label class="field"><span>Şifre</span><input id="regPass" type="password" placeholder="En az 6 karakter" autocomplete="current-password"></label>' +
          '<label class="field auth-only-reg"><span>Şifre (tekrar)</span><input id="regPass2" type="password" placeholder="Şifreyi tekrar girin" autocomplete="new-password"></label>' +
          '<p class="auth-err hidden" id="regErr"></p>' +
          '<button class="btn primary block" id="regSubmit">Kayıt Ol</button>' +
        '</div>' +
        '<p class="auth-hint">Şifrenizi kaybederseniz hesabınıza erişemezsiniz; bu uygulama sunucusuz çalışır.</p>' +
        
      '</div>';
    document.body.appendChild(ov);

    $("tabReg").onclick = () => setMode("register");
    $("tabLog").onclick = () => setMode("login");
    $("regSubmit").onclick = submitAuth;
    ["regUser", "regName", "regMail", "regPhone", "regPass", "regPass2"].forEach(id => {
      const el = $(id); if (el) el.addEventListener("keydown", e => { if (e.key === "Enter") submitAuth(); });
    });
  }
  function setMode(m) {
    AUTH_MODE = m;
    document.querySelectorAll(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.mode === m));
    document.querySelectorAll(".auth-only-reg").forEach(el => el.classList.toggle("hidden", m !== "register"));
    const btn = $("regSubmit"); if (btn) btn.textContent = m === "register" ? "Kayıt Ol" : "Giriş Yap";
    err("regErr", "");
  }
  function returningUserPane() {
    try {
      if (window.__p2pApplySingleLogin) window.__p2pApplySingleLogin();
      const ov = $("authOverlay"); if (!ov) return;
      const blocked = ["completePane", "newPassPane"].some(function (id) {
        const e = $(id); return e && !e.classList.contains("hidden");
      });
      if (blocked) return;
      let em = "";
      try { em = localStorage.getItem("p2p_last_email") || ""; } catch (e) {}
      if (!em || typeof window.__p2pShowPwd !== "function") return;
      window.__p2pShowPwd(true);
      const pe = $("pwdEmail"); if (pe && !pe.value) pe.value = em;
      setTimeout(function () { try { const pw = $("pwdPass"); if (pw) pw.focus(); } catch (e) {} }, 160);
      const sub = ov.querySelector(".auth-sub");
      if (sub) sub.textContent = "Tekrar hoş geldiniz — şifrenizle giriş yapın";
    } catch (e) {}
  }
  function p2pHideAuthPanes(keep) {
    ["providerPane","emailPane","tgPane","pwdPane","forgotPane","newPassPane","phonePane","telPane","smsPane","completePane","regConfirmPane"].forEach(function (id) {
      if (id === keep) return;
      var e = document.getElementById(id); if (e) e.classList.add("hidden");
    });
  }
  function ensureLoginEntry() {
    try {
      var pp = document.getElementById("providerPane"); if (!pp) return;
      if (document.getElementById("p2pLoginEntry")) return;
      var b = document.createElement("button");
      b.id = "p2pLoginEntry"; b.type = "button"; b.className = "btn ghost block";
      b.style.cssText = "margin-top:10px";
      b.textContent = "Zaten üyeyim — Giriş Yap";
      b.onclick = function () {
        try {
          window.__p2pPwdPinned = Date.now();
          if (typeof window.__p2pShowPwd === "function") window.__p2pShowPwd(true);
          p2pHideAuthPanes("pwdPane");
          var p = document.getElementById("pwdPane"); if (p) p.classList.remove("hidden");
          var em = document.getElementById("pwdEmail"); if (em) { try { em.focus(); } catch (e) {} }
        } catch (e) {}
      };
      pp.parentNode.insertBefore(b, pp.nextSibling);
    } catch (e) {}
  }
  window.__p2pShowComplete = function (phone) {
    try {
      var __sess = null;
      try { for (var __k in localStorage) { if (/^sb-.*auth-token$/.test(__k)) { var __v = null; try { __v = JSON.parse(localStorage.getItem(__k) || "null"); } catch (e00) {} if (__v && (__v.access_token || __v.user)) { var __exp = __v.expires_at || (__v.user && __v.user.expires_at) || 0; if (!__exp || (__exp * 1000) > (Date.now() + 5000)) __sess = __v; } } } } catch (e00) {}
      if (!__sess) { if (typeof window.__p2pShowPwd === "function") window.__p2pShowPwd(true); p2pHideAuthPanes("pwdPane"); var __pp = document.getElementById("pwdPane"); if (__pp) __pp.classList.remove("hidden"); if (phone) { var __ph = document.getElementById("pwdPhone"); if (__ph) __ph.value = phone; } return true; }
      var ov = document.getElementById("authOverlay");
      if (!ov) {
        if (window.P2PCloud && window.P2PCloud.configured()) buildCloudOverlay();
        ov = document.getElementById("authOverlay");
      }
      if (!ov) return false;
      ov.classList.remove("hidden");
      var cp = document.getElementById("completePane");
      if (!cp) return false;
      p2pHideAuthPanes("completePane"); cp.classList.remove("hidden");
      if (phone) {
        var ph = document.getElementById("cpPhone");
        if (ph && !ph.value) { ph.value = phone; ph.readOnly = true; }
      }
      var nb = document.getElementById("p2pOtherMethod");
      if (!nb) {
        nb = document.createElement("button");
        nb.id = "p2pOtherMethod"; nb.type = "button"; nb.className = "btn ghost block";
        nb.style.cssText = "margin-top:8px";
        nb.textContent = "Farklı bir giriş yöntemi seç";
        nb.onclick = function () {
          try {
            cp.classList.add("hidden");
            var pp = document.getElementById("providerPane");
            if (pp) pp.classList.remove("hidden");
          } catch (e) {}
        };
        cp.appendChild(nb);
      }
      return true;
    } catch (e) { return false; }
  };
  function showOverlay() {
    if (window.P2PCloud && window.P2PCloud.configured()) { buildCloudOverlay(); }
    else { buildLocalOverlay(); setMode("register"); }
    const o = $("authOverlay"); if (o) o.classList.remove("hidden");
    try { ensureLoginEntry(); } catch (e) {}
    if (typeof window.__p2pSimpleLogin === "function") window.__p2pSimpleLogin();
    returningUserPane();
  }
  function hideOverlay() { const o = $("authOverlay"); if (o) o.classList.add("hidden"); }
  function err(id, msg) { const e = $(id); if (!e) return; e.textContent = msg; e.classList.toggle("hidden", !msg); }

  /* ---------- hesap anahtarları ---------- */
  const normMail = m => String(m || "").trim().toLowerCase();
  const normUser = u => String(u || "").trim().toLowerCase().replace(/[^a-z0-9_.]/g, "");
  // deterministik hesap kimliği: aynı e-posta + şifre her cihazda aynı kimliği üretir
  async function accountKey(email, pass) { return sha256Hex("p2psmartchat:acct:" + normMail(email) + ":" + pass); }
  async function accountId(email, pass) { const h = await accountKey(email, pass); return "u" + h.slice(0, 20); }
  async function mailHash(email) { return sha256Hex("p2psmartchat:mail:" + normMail(email)); }
  async function userHash(u) { return sha256Hex("p2psmartchat:user:" + normUser(u)); }

  function findAccount(emailLower) {
    const reg = LS.get(REG_KEY, []);
    return reg.find(r => r.emailLower === emailLower) || null;
  }
  function findUsername(u) {
    const reg = LS.get(REG_KEY, []);
    return reg.find(r => r.usernameLower === normUser(u)) || null;
  }
  async function saveAccount(rec) {
    const reg = LS.get(REG_KEY, []).filter(r => r.emailLower !== rec.emailLower && r.usernameLower !== rec.usernameLower);
    reg.push(rec); LS.set(REG_KEY, reg);
    await dbPutAccount(rec);
  }
  function sessionStart(rec) {
    LS.set(ACC_KEY, { id: rec.id, name: rec.fullName || rec.username, email: rec.email, username: rec.username,
      phone: rec.phone || "", at: rec.at || Date.now() });
  }
  // Supabase profilini yerel profile dönüştür
  function cloudProfileToLocal(cp) {
    return { id: cp.id, nick: cp.full_name || cp.username, phone: (cp.phone || cp.phone_raw || cp.phone_number || (function(){ try { return (JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}").phone) || ""; } catch (e) { return ""; } })()), email: cp.email || "",
      username: cp.username, avatar: cp.avatar_url || "", slogan: cp.slogan || "", status: "available",
      shareLoc: false, pin: "", autoLock: false, sounds: { msg: true, call: true }, theme: "dark",
      presence: cp.presence || "online", privacy: cp.privacy || { searchable: true, showEmail: false, showPhone: false } };
  }
  function makeProfile(rec) {
    return { id: rec.id, nick: rec.fullName || rec.username, phone: rec.phone || "", email: rec.email,
      username: rec.username, avatar: "", slogan: "", status: "available", shareLoc: false, pin: "",
      autoLock: false, sounds: { msg: true, call: true }, theme: "dark", presence: "online",
      privacy: { searchable: true, showEmail: false, showPhone: false } };
  }

  /* ---------- kayıt / giriş ---------- */

  /* ================= BULUT GİRİŞ EKRANI (4 seçenek) ================= */
  function buildCloudOverlay() {
    try { if (window.__P2P_QR_ONLY__ && __p2pIsDesktop && __p2pIsDesktop()) return; } catch(e) {}

    if ($("authOverlay")) return;
    const ov = document.createElement("section");
    ov.id = "authOverlay"; ov.className = "auth-overlay";
    ov.innerHTML =
      '<div class="auth-card glass auth-box">' +
        '<img src="icons/icon-192.png" alt="" class="auth-logo">' +
        '<h1>Metodis Smart Chat</h1>' +
        '<p class="auth-sub">Devam etmek için bir yöntem seçin</p>' +
        '<div id="providerPane" class="provider-pane">' +
          '<button class="auth-provider google" id="btnGoogle"><span>G</span> Google (Gmail) ile Devam Et</button>' +
          '<button class="auth-provider linkedin" id="btnLinkedin"><span>in</span> LinkedIn ile Devam Et</button>' +
          '<button class="auth-provider telegram" id="btnTelegram"><span>✈</span> Telegram Bot ile Kod Al</button>' +
          '<button class="auth-provider email" id="btnEmail"><span>✉</span> E-posta ile 6 Haneli Kod</button><button class="auth-provider pwd" id="btnPwd"><span>🔑</span> E-posta + Şifre ile Giriş</button>' +
          '<button class="auth-provider phone" id="btnPhone"><span>📱</span> Telefon (SMS) ile Giriş</button>' +
        '</div>' +
        '<div id="phonePane" class="hidden">' +
          '<label class="field"><span>Telefon numarası</span><input id="phoneNumber" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="+90 5xx xxx xx xx"></label>' +
          '<button class="btn primary block" id="btnPhoneSend">📱 SMS Kodu Gönder</button>' +
          '<p class="hint" style="margin:8px 0 0">Numaranıza 6 haneli doğrulama kodu göndereceğiz. Doğrulanan numara profilinizde sabit kalır.</p>' +
          '<p class="auth-err hidden" id="phoneErr"></p>' +
          '<div id="phoneStep2" class="hidden" style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(120,150,200,.22)">' +
            '<p class="hint" style="margin:0 0 8px">📩 <b id="phoneSentTo"></b> numarasına gelen 6 haneli kodu girin.</p>' +
            '<label class="field"><span>Gelen kod</span><input id="phoneCode" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="______" style="letter-spacing:8px;text-align:center;font-size:22px"></label>' +
            '<button class="btn primary block" id="btnPhoneVerify">Doğrula ve Devam Et</button>' +
            '<div class="auth-row"><button class="btn ghost xs" id="phoneResend">Kodu tekrar gönder</button><button class="btn ghost xs" id="phoneChange">Numarayı değiştir</button></div>' +
          '</div>' +
          '<div class="auth-row" style="margin-top:8px"><button class="btn ghost xs" id="phoneOther">← Diğer giriş yöntemleri</button></div>' +
        '</div>' +
        '<div id="emailPane" class="hidden">' +
          '<label class="field"><span>E-posta adresi</span><input id="otpEmail" type="email" placeholder="ornek@mail.com" autocomplete="email" inputmode="email"></label>' +
          '<button class="btn primary block" id="btnSendOtp">\ud83d\udce7 Onay Ba\u011flant\u0131s\u0131 G\u00f6nder</button>' +
          '<p class="hint" style="margin:8px 0 0">E-posta adresinize bir <b>onay ba\u011flant\u0131s\u0131</b> g\u00f6nderece\u011fiz. Ba\u011flant\u0131ya t\u0131klay\u0131nca giri\u015finiz tamamlan\u0131r.</p>' +
          '<div id="otpMsg" class="hidden"></div>' +
          '<div class="auth-row" style="margin-top:8px"><button class="btn ghost xs" id="otpCodeToggle">\ud83d\udd22 Kodum var, kodu gireyim</button></div>' +
          '<div id="otpVerifyPane" class="hidden" style="margin-top:6px;padding-top:8px;border-top:1px solid rgba(120,150,200,.22)">' +
            '<p class="hint" style="margin:0 0 8px">\ud83d\udcec E-postan\u0131za gelen <b>6 haneli</b> (baz\u0131 hesaplarda 8 haneli) say\u0131sal kodu buraya girin.</p>' +
            '<label class="field"><span>E-postan\u0131za gelen kod</span><input id="otpCode" maxlength="8" inputmode="numeric" autocomplete="one-time-code" placeholder="______" style="letter-spacing:8px;text-align:center;font-size:22px"></label>' +
            '<button class="btn primary block" id="btnVerifyOtp">Do\u011frula ve Giri\u015f Yap</button>' +
          '</div>' +
          '<div class="auth-row"><button class="btn ghost xs" id="emailBack">\u2190 Geri</button></div>' +
        '</div>' +
        '<div id="pwdPane" class="hidden">' +
          '<label class="field"><span>E-posta</span><input id="pwdEmail" type="email" placeholder="ornek@mail.com" autocomplete="email" spellcheck="false"></label>' +
          '<div id="pwdRegOnly" class="hidden">' +
            '<label class="field"><span>Ad Soyad</span><input id="pwdName" placeholder="Adınız Soyadınız" autocomplete="name"></label>' +
            '<label class="field"><span>Telefon numarası</span><input id="pwdPhone" maxlength="20" inputmode="tel" placeholder="+90 5xx xxx xx xx" autocomplete="tel"></label>' +
          '</div>' +
          '<label class="field"><span>Şifre</span><input id="pwdPass" type="password" placeholder="En az 6 karakter" autocomplete="current-password"></label>' +
          '<label class="field hidden" id="pwdPass2Wrap"><span>Şifre (tekrar)</span><input id="pwdPass2" type="password" placeholder="Şifreyi tekrar girin" autocomplete="new-password"></label>' +
          '<button class="btn primary block" id="btnPwdGo">Giriş Yap</button>' +
          '<div id="pwdErr" class="err hidden"></div>' +
          '<div class="auth-row" style="margin-top:8px">' +
            '<button class="btn ghost xs" id="btnPwdToggle">Hesabınız yok mu? → Üye Ol</button>' +
            '<button class="btn ghost xs" id="btnForgot">🔑 Parolamı Unuttum</button>' +
          '</div>' +
          '<div class="auth-row" style="margin-top:4px"><button class="btn ghost xs" id="pwdBack">← Geri</button></div>' +
        '</div>' +
        '<div id="tgPane" class="hidden">' +
          '<p class="hint" id="tgHint">Telegram uygulamasında botu açıp <b>/start</b> yazın. Bot size 6 haneli kodu gönderecek.</p>' +
          '<div class="tg-bot-card" style="background:#229ED9;color:#fff;border-radius:12px;padding:10px 12px;margin-bottom:8px;font-size:13px;line-height:1.45">' +
            '<b>🤖 @metodis_p2p_2026_bot</b><br>Telegram’da açıp <b>/start</b> yazın — kod anında gelir.' +
          '</div>' +
          '<a class="btn ghost block" id="tgOpenBot" target="_blank" rel="noopener" href="https://t.me/metodis_p2p_2026_bot">✈ Telegram Botu Aç (@metodis_p2p_2026_bot)</a>' +
          '<label class="field" style="margin-top:10px"><span>Botun verdiği 6 haneli kod</span><input id="tgCode" maxlength="6" inputmode="numeric" placeholder="______" style="letter-spacing:8px;text-align:center;font-size:22px"></label>' +
          '<button class="btn primary block" id="btnTgVerify">Kodu Doğrula ve Giriş Yap</button>' +
          '<div class="auth-row"><button class="btn ghost xs" id="tgBack">← Geri</button></div>' +
        '</div>' +
        '<div id="forgotPane" class="hidden">' +
          '<p class="auth-sub">🔑 Şifremi Unuttum</p>' +
          '<p class="hint">E-posta adresinizi girin; şifre sıfırlama bağlantısı göndereceğiz.</p>' +
          '<label class="field"><span>E-posta</span><input id="fgEmail" type="email" autocomplete="email" placeholder="ornek@mail.com"></label>' +
          '<button class="btn primary block" id="btnForgotSend">Sıfırlama Bağlantısı Gönder</button>' +
          '<div id="fgErr" class="err hidden"></div>' +
          '<div class="auth-row"><button class="btn ghost xs" id="fgBack">← Geri</button></div>' +
        '</div>' +
        '<div id="newPassPane" class="hidden">' +
          '<p class="auth-sub">🔐 Yeni Şifre Belirle</p>' +
          '<p class="hint">Sıfırlama bağlantınız doğrulandı. Lütfen yeni şifrenizi belirleyin.</p>' +
          '<label class="field"><span>Yeni şifre</span><input id="npwPass" type="password" autocomplete="new-password" placeholder="En az 6 karakter"></label>' +
          '<label class="field"><span>Yeni şifre (tekrar)</span><input id="npwPass2" type="password" autocomplete="new-password" placeholder="••••••••"></label>' +
          '<button class="btn primary block" id="btnNewPassGo">Şifremi Güncelle</button>' +
          '<div id="npwErr" class="err hidden"></div>' +
        '</div>' +
        '<div id="completePane" class="hidden">' +
          '<p class="auth-sub">Son bir adım: profilinizi tamamlayın</p>' +
          '<label class="field"><span>Kullanıcı adı (@)</span><input id="cpUser" maxlength="20" placeholder="ornek_kullanici" spellcheck="false"></label>' +
          '<label class="field"><span>Ad Soyad</span><input id="cpName" maxlength="40" placeholder="Adınız Soyadınız"></label>' +
          '<label class="field"><span>Telefon numarası</span><input id="cpPhone" maxlength="20" inputmode="tel" placeholder="+90 5xx xxx xx xx"></label>' +
          '<p class="auth-err hidden" id="cpErr"></p>' +
          '<button class="btn primary block" id="btnComplete">Kaydı Tamamla</button>' +
        '</div>' +
        '<p class="auth-err hidden" id="cloudErr"></p>' +
      '</div>';
    document.body.appendChild(ov);

    const pane = id => { ["providerPane", "emailPane", "tgPane", "completePane"].forEach(x => $(x).classList.toggle("hidden", x !== id)); };
    const cErr = m => { const e = $("cloudErr"); if (!e) return; e.textContent = m || ""; e.classList.toggle("hidden", !m); };

    $("btnGoogle").onclick = () => cloudOauth("google", cErr);
    $("btnLinkedin").onclick = () => cloudOauth("linkedin_oidc", cErr);
    $("btnEmail").onclick = () => { cErr(""); pane("emailPane"); const m=$("otpMsg"); if(m){m.classList.add("hidden"); m.innerHTML="";} const vp=$("otpVerifyPane"); if(vp) vp.classList.add("hidden"); const tg=$("otpCodeToggle"); if(tg) tg.classList.remove("hidden"); const oe=$("otpEmail"); if(oe) oe.focus(); };
    /* ---- e-posta + şifre ---- */
    /* ---- e-posta kayıt onay kodu ekranı ---- */
    function ensureRegConfirmPane() {
      var d = document.getElementById("regConfirmPane");
      if (d) return d;
      var host = null;
      try { var cp = document.getElementById("completePane"); host = cp && cp.parentNode; } catch (e) {}
      if (!host) { try { host = document.querySelector("#authOverlay .auth-card") || document.getElementById("authOverlay"); } catch (e) {} }
      if (!host) return null;
      d = document.createElement("div");
      d.id = "regConfirmPane";
      d.className = "hidden";
      d.innerHTML =
        '<p class="auth-sub">\ud83d\udce7 E-postan\u0131za <b>6 haneli onay kodu</b> g\u00f6nderdik. Kodu girip kayd\u0131n\u0131z\u0131 tamamlay\u0131n.</p>' +
        '<div class="hint" id="regConfirmEmail" style="margin-bottom:6px"></div>' +
        '<label class="field"><span>Onay kodu (6 hane)</span><input id="regCode" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="______" style="letter-spacing:8px;text-align:center;font-size:22px"></label>' +
        '<button class="btn primary block" id="btnRegVerify">Do\u011frula ve Kayd\u0131 Tamamla</button>' +
        '<div id="regCodeErr" class="err hidden"></div>' +
        '<div class="auth-row" style="margin-top:8px">' +
          '<button class="btn ghost xs" id="btnRegResend">Kodu tekrar g\u00f6nder</button>' +
          '<button class="btn ghost xs" id="btnRegBack">\u2190 Giri\u015f / Kay\u0131t ekran\u0131na d\u00f6n</button>' +
        '</div>' +
        '<p class="hint" style="margin-top:8px">Kod gelmezse e-postan\u0131zdaki onay ba\u011flant\u0131s\u0131na da t\u0131klayabilirsiniz. Gereksiz/spam klas\u00f6r\u00fcne bak\u0131n.</p>';
      host.appendChild(d);
      var ce = function (m) { var e = document.getElementById("regCodeErr"); if (!e) return; if (m) { e.textContent = m; e.classList.remove("hidden"); } else { e.textContent = ""; e.classList.add("hidden"); } };
      var vb = document.getElementById("btnRegVerify");
      if (vb) vb.onclick = async function () {
        ce("");
        var code = (document.getElementById("regCode").value || "").replace(/\D/g, "");
        if (code.length !== 6) { ce("6 haneli kodu girin."); return; }
        var em = window.__lastSignupEmail || "";
        if (!em) { ce("E-posta bulunamad\u0131. Kay\u0131t ekran\u0131na d\u00f6n\u00fcp tekrar deneyin."); return; }
        try {
          vb.disabled = true;
          var cl = window.P2PCloud.client();
          var r = await cl.auth.verifyOtp({ email: em, token: code, type: "signup" });
          if (r && r.error) throw r.error;
          await cloudAfterAuth();
        } catch (e) {
          ce("Kod hatal\u0131 veya s\u00fcresi dolmu\u015f. Yeni kod isteyin.");
        } finally { vb.disabled = false; }
      };
      var rb = document.getElementById("btnRegResend");
      if (rb) rb.onclick = async function () {
        ce("");
        var em = window.__lastSignupEmail || "";
        if (!em) { ce("E-posta bulunamad\u0131."); return; }
        try {
          rb.disabled = true;
          if (window.P2PCloud && typeof window.P2PCloud.resendConfirm === "function") await window.P2PCloud.resendConfirm(em);
          else { var cl = window.P2PCloud.client(); var rr = await cl.auth.resend({ type: "signup", email: em, options: { emailRedirectTo: (window.P2P_SITE_BASE || location.origin + "/") } }); if (rr && rr.error) throw rr.error; }
          ce("Kod tekrar g\u00f6nderildi. Gereksiz/spam klas\u00f6r\u00fcne bak\u0131n.");
        } catch (e) { ce("G\u00f6nderilemedi: " + ((e && e.message) || e)); }
        finally { rb.disabled = false; }
      };
      var bb = document.getElementById("btnRegBack");
      if (bb) bb.onclick = function () {
        d.classList.add("hidden");
        try { if (typeof window.__p2pShowPwd === "function") window.__p2pShowPwd(false); } catch (e) {}
        var pp = document.getElementById("pwdPane"); if (pp) pp.classList.remove("hidden");
      };
      return d;
    }
    function showRegConfirm(email) {
      window.__lastSignupEmail = email || window.__lastSignupEmail || "";
      var d = ensureRegConfirmPane(); if (!d) return;
      var lbl = document.getElementById("regConfirmEmail"); if (lbl) lbl.textContent = "Kodun g\u00f6nderildi\u011fi adres: " + (window.__lastSignupEmail || "");
      try { p2pHideAuthPanes("regConfirmPane"); } catch (e) {}
      ["providerPane","emailPane","tgPane","pwdPane","forgotPane","newPassPane","completePane","phonePane","telPane","smsPane"].forEach(function (id) { var e = document.getElementById(id); if (e) e.classList.add("hidden"); });
      d.classList.remove("hidden");
      var re = document.getElementById("regCode"); if (re) { re.value = ""; try { re.focus(); } catch (e) {} }
    }
    let PWD_REG = true;
    const showPane = id => ["providerPane","emailPane","tgPane","pwdPane","forgotPane","newPassPane","completePane","phonePane","telPane","smsPane","regConfirmPane"].forEach(x => { const e=$(x); if (e) e.classList.toggle("hidden", x !== id); });
    const pErr = m => { const e=$("pwdErr"); if(!e) return; e.textContent=m||""; e.classList.toggle("hidden", !m); };
    var bPwd = $("btnPwd"); if (bPwd) bPwd.onclick = () => { cErr(""); pErr(""); window.__p2pPwdPinned = Date.now(); if (typeof window.__p2pShowPwd === "function") window.__p2pShowPwd(true); var pe0=$("pwdEmail"); if (pe0) pe0.focus(); };
    $("btnPhone").onclick = () => { cErr(""); const pe=$("phoneErr"); if(pe){pe.classList.add("hidden"); pe.textContent="";} showPane("phonePane"); const ph=$("phoneNumber"); if(ph) ph.focus(); };
    window.__p2pSimpleLogin = function () {
      const pp = $("providerPane"); if (pp) pp.classList.add("hidden");
      const pb = $("pwdBack"); if (pb) pb.style.display = "none";
      const uf = $("pwdUser");
      if (uf) { const w = uf.closest("label"); if (w) w.style.display = "none"; }
      PWD_REG = false;
      const ro = $("pwdRegOnly"); if (ro) ro.classList.add("hidden");
      const g = $("btnPwdGo"); if (g) g.textContent = "Giriş Yap";
      const tg = $("btnPwdToggle"); if (tg) tg.textContent = "Üye Ol";
      showPane("pwdPane");
      const sub = document.querySelector("#authOverlay .auth-sub");
      if (sub) sub.textContent = "E-posta ve şifrenizle giriş yapın";
    };
    window.__p2pShowNewPass = function (title) {
      cErr(""); showPane("newPassPane");
      const paneEl = $("newPassPane");
      if (paneEl) {
        const sub = paneEl.querySelector(".auth-sub");
        if (sub && title) sub.textContent = title;
        const hint = paneEl.querySelector(".hint");
        if (hint) hint.textContent = "Hesabınız onaylandı. Aynı zamanda e-posta + şifre ile de giriş yapabilmeniz için lütfen bir şifre belirleyin.";
      }
      setTimeout(function () { try { const e = $("npwPass"); if (e) e.focus(); } catch (e) {} }, 150);
    };
    window.__p2pShowPwd = function (mode) {
    /* QR_ONLY_BLOCK_PWD (t90): desktop QR-only modda login/kayit acma */
    try { if (window.__P2P_QR_ONLY__ && __p2pIsDesktop && __p2pIsDesktop()) {
      try { if (window.P2PQrLogin && window.P2PQrLogin.startDesk) window.P2PQrLogin.startDesk(); } catch(e1) {}
      return;
    } } catch(e0) {}

      const login = (mode === true || mode === "login");
      PWD_REG = !login;
      const ro = $("pwdRegOnly"); if (ro) ro.classList.toggle("hidden", login);
      const w2 = $("pwdPass2Wrap"); if (w2) w2.classList.toggle("hidden", login);
      const g = $("btnPwdGo"); if (g) g.textContent = login ? "Giriş Yap" : "Üye Ol";
      const t = $("btnPwdToggle"); if (t) t.textContent = login ? "Hesabınız yok mu? → Üye Ol" : "Zaten üyeyim → Giriş Yap";
      const pa = $("pwdPass"); if (pa) pa.setAttribute("autocomplete", login ? "current-password" : "new-password");
      showPane("pwdPane");
    };
    $("pwdBack").onclick = () => { cErr(""); pErr(""); showPane("providerPane"); };
    $("btnPwdToggle").onclick = () => {
      PWD_REG = !PWD_REG; pErr("");
      $("pwdRegOnly").classList.toggle("hidden", !PWD_REG);
      const w2 = $("pwdPass2Wrap"); if (w2) w2.classList.toggle("hidden", !PWD_REG);
      const pa = $("pwdPass"); if (pa) pa.setAttribute("autocomplete", PWD_REG ? "new-password" : "current-password");
      const p2 = $("pwdPass2"); if (p2 && !PWD_REG) p2.value = "";
      $("btnPwdGo").textContent = PWD_REG ? "Kayıt Ol" : "Giriş Yap";
      $("btnPwdToggle").textContent = PWD_REG ? "Zaten hesabım var → Giriş" : "Yeni hesap oluştur → Kayıt";
    };
    /* ---- şifremi unuttum / yeni şifre ---- */
    $("btnForgot").onclick = () => {
      cErr(""); pErr("");
      const em0 = ($("pwdEmail").value || "").trim();
      showPane("forgotPane");
      const fe = $("fgErr"); if (fe) { fe.textContent = ""; fe.classList.add("hidden"); }
      if (em0) $("fgEmail").value = em0;
      $("fgEmail").focus();
    };
    $("fgBack").onclick = () => showPane("pwdPane");
    $("btnForgotSend").onclick = async () => {
      const fe = $("fgErr"); fe.textContent = ""; fe.classList.add("hidden");
      const em = ($("fgEmail").value || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { fe.textContent = "Geçerli bir e-posta girin."; fe.classList.remove("hidden"); return; }
      $("btnForgotSend").disabled = true;
      var _fgsOld = $("btnForgotSend").textContent;
      $("btnForgotSend").textContent = "Gönderiliyor…";
      try {
        await window.P2PCloud.resetPassword(em);
        fe.textContent = "✅ Sıfırlama bağlantısı gönderildi. E-posta kutunuzu (spam dahil) kontrol edin.";
        fe.classList.remove("hidden");
      } catch (e) {
        fe.textContent = "Gönderilemedi: " + (e.message || e);
        fe.classList.remove("hidden");
      } finally { $("btnForgotSend").disabled = false; $("btnForgotSend").textContent = _fgsOld; }
    };
    $("btnNewPassGo").onclick = async () => {
      const ne = $("npwErr"); ne.textContent = ""; ne.classList.add("hidden");
      const p1 = $("npwPass").value || "", p2 = $("npwPass2").value || "";
      if (p1.length < 6) { ne.textContent = "Şifre en az 6 karakter olmalı."; ne.classList.remove("hidden"); return; }
      if (p1 !== p2) { ne.textContent = "Şifreler eşleşmiyor."; ne.classList.remove("hidden"); return; }
      $("btnNewPassGo").disabled = true;
      try { await window.P2PCloud.updatePassword(p1); finishAuth("Şifreniz güncellendi"); }
      catch (e) { ne.textContent = "Güncellenemedi: " + (e.message || e); ne.classList.remove("hidden"); }
      finally { $("btnNewPassGo").disabled = false; }
    };

    $("btnPwdGo").onclick = async () => {
      pErr(""); cErr("");
      const modes = window.__p2pLoginModes;
      if (typeof modes === "function" && (await modes(false)).email === false) return pErr("E-posta ile giriş şu anda kapalı.");
      const em = ($("pwdEmail").value||"").trim(), pw = $("pwdPass").value||"";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return pErr("Geçerli bir e-posta adresi girin.");
      if (pw.length < 6) return pErr("Şifre en az 6 karakter olmalı.");
      const btn = $("btnPwdGo"); btn.disabled = true; const old = btn.textContent;
      btn.textContent = PWD_REG ? "Kayıt olunuyor…" : "Giriş yapılıyor…";
      try {
        if (PWD_REG) {
          if (!em || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { pErr("Geçerli bir e-posta adresi girin."); return; }
          const nm = ($("pwdName").value||"").trim(), ph = ($("pwdPhone").value||"").trim();
          const pw2 = ($("pwdPass2") ? $("pwdPass2").value || "" : "");
          if (nm.length < 3) { pErr("Ad Soyad girin."); return; }
          if (ph.replace(/\D/g, "").length < 6) { pErr("Geçerli bir telefon numarası girin."); return; }
          if (pw2 && pw2 !== pw) { pErr("Şifreler eşleşmiyor."); return; }
          const base = (em.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 14) || "user";
          const un = (base.length >= 3 ? base : "user" + base).slice(0, 20);
          const r = await window.P2PCloud.signUp({ email: em, password: pw, username: un, fullName: nm, phone: ph });
          if (r.needsEmailConfirm) { try { localStorage.setItem("p2p_pending_signup", JSON.stringify({ email: em, phone: ph, name: nm, username: un, at: Date.now() })); } catch (e) {} showRegConfirm(em); return; }
        } else {
          await withTimeout(window.P2PCloud.signIn(em, pw), 15000);
          let _uid = "";
          try { const _su = await window.P2PCloud.client().auth.getUser(); _uid = _su && _su.data && _su.data.user ? _su.data.user.id : ""; } catch (e2) {}
          if (!_uid) { pErr("Giriş oturumu açılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin."); return; }
        }
        try { localStorage.setItem("p2p_last_email", em); } catch (e) {}
        await cloudAfterAuth();
      } catch (e) {
        const m = (e && e.message) || String(e);
        if (e && e.code === "PHONE_TAKEN") pErr("Bu telefon numarası zaten kayıtlı.");
        else if (/PHONE_TAKEN/.test(m)) pErr("Bu telefon numarası zaten kayıtlı.");
        else if (/already registered|already exists|duplicate/i.test(m)) pErr("Bu e-posta veya kullanıcı adı zaten kayıtlı.");
        else if (/invalid login credentials/i.test(m)) pErr("E-posta veya şifre hatalı. Şifrenizi unuttuysanız \"Parolamı Unuttum\" ile sıfırlayın.");
        else if (/email not confirmed|email_not_confirmed/i.test(m) || (e && e.code === "email_not_confirmed")) pErr("E-posta adresiniz henüz onaylanmadı. Onay bağlantısına tıklayın; ulaşmadıysa yöneticiniz panelden tek tıkla onaylayabilir.");
        else if (/failed to fetch|networkerror|network request failed|load failed/i.test(m)) pErr("Sunucuya ulaşılamadı (ağ hatası). İnterneti kontrol edip tekrar deneyin.");
        else pErr("Hata: " + m);
      } finally { btn.disabled = false; btn.textContent = old; }
    };
    $("emailBack").onclick = () => { cErr(""); pane("providerPane"); };
    $("btnTelegram").onclick = async () => {
      cErr(""); pane("tgPane");
      const bot = await (window.P2PCloud.telegramBotName ? window.P2PCloud.telegramBotName() : null);
      if (bot) { $("tgOpenBot").href = "https://t.me/" + bot; $("tgHint").textContent = "Telegram'da @" + bot + " botunu açıp /start yazın. Bot size 6 haneli kodu gönderecek."; }
      $("tgCode").focus();
    };
    $("tgBack").onclick = () => { cErr(""); pane("providerPane"); };
    const oMsg = (kind, html) => {
       const e = $("otpMsg"); if (!e) return;
       if (!html) { e.classList.add("hidden"); e.innerHTML = ""; return; }
       e.className = "";
       e.style.cssText = "margin:10px 0;padding:11px 13px;border-radius:11px;font-size:13px;line-height:1.5;" +
         (kind === "err"
           ? "background:rgba(255,86,86,.13);border:1px solid rgba(255,86,86,.5);color:#ffc9c9"
           : "background:rgba(64,190,120,.13);border:1px solid rgba(64,190,120,.5);color:#c7f5da");
       e.innerHTML = html; e.classList.remove("hidden");
     };
     const mailTr = e => {
       const m = String((e && (e.message || e)) || "").toLowerCase();
       if (/rate limit|too many|over_email_send_rate_limit/.test(m)) return "\u00c7ok fazla istek g\u00f6nderildi. Birka\u00e7 dakika bekleyip tekrar deneyin.";
       if (/invalid format|unable to validate|invalid email|email address.*invalid/.test(m)) return "E-posta adresi ge\u00e7ersiz g\u00f6r\u00fcn\u00fcyor. Kontrol edip tekrar deneyin.";
       if (/smtp|sending|mail.*fail|resend/.test(m)) return "E-posta g\u00f6nderilemedi (posta sunucusu hatas\u0131). Biraz sonra tekrar deneyin.";
       if (/network|fetch|failed to send|timeout/.test(m)) return "Sunucuya ula\u015f\u0131lamad\u0131. \u0130nternet ba\u011flant\u0131n\u0131z\u0131 kontrol edin.";
       return (e && (e.message || e)) || "Bilinmeyen hata";
     };
     const otpVerifyOpen = () => {
       const vp = $("otpVerifyPane"); if (vp) vp.classList.remove("hidden");
       const tg = $("otpCodeToggle"); if (tg) tg.classList.add("hidden");
     };
     $("otpCodeToggle").onclick = () => { oMsg("", ""); otpVerifyOpen(); const c = $("otpCode"); if (c) c.focus(); };
     $("btnSendOtp").onclick = async () => {
       cErr(""); oMsg("", "");
       const mail = ($("otpEmail").value || "").trim();
       if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
         return oMsg("err", "\u26a0\ufe0f Ge\u00e7erli bir e-posta adresi girin.<br>\u00d6rnek: adiniz@gmail.com");
       }
       const btn = $("btnSendOtp"); const label = btn.textContent;
       btn.disabled = true; btn.textContent = "\u23f3 G\u00f6nderiliyor\u2026";
       try {
         const res = await (window.P2PCloud.sendEmailOtp || window.P2PCloud.signInEmailOtp)(mail);
         const oldBox = $("otpDemoBox"); if (oldBox) oldBox.remove();
         if (res && res.instant && res.demoCode) {
           const box = document.createElement("div");
           box.id = "otpDemoBox";
           box.style.cssText = "margin:8px 0;padding:10px 12px;border-radius:10px;background:rgba(90,176,255,.12);border:1px solid rgba(90,176,255,.45);color:#cfe4ff;font-size:13px;line-height:1.5";
           box.innerHTML = "\u26a1 <b>Do\u011frulama kodunuz:</b> <span style='font-size:19px;font-weight:700;letter-spacing:4px'>" +
             res.demoCode + "</span><br><span style='opacity:.85'>" +
             (res.note || "Posta servisi tanimli degil; kod ekranda gosterildi.") +
             " 10 dakika ge\u00e7erlidir.</span>";
           otpVerifyOpen();
           const vp = $("otpVerifyPane");
           vp.insertBefore(box, vp.firstChild);
           $("otpCode").value = res.demoCode;
           oMsg("ok", "\u2705 <b>Kodunuz olu\u015fturuldu.</b> A\u015fa\u011f\u0131daki kutuya otomatik yaz\u0131ld\u0131 \u2014 <b>Do\u011frula ve Giri\u015f Yap</b> d\u00fc\u011fmesine bas\u0131n.");
           $("otpCode").focus();
         } else if (res && res.via === "builtin") {
           const tg = $("otpCodeToggle"); if (tg) tg.classList.add("hidden");
           oMsg("ok", "\u2705 <b>Onay ba\u011flant\u0131n\u0131z e-posta adresinize g\u00f6nderilmi\u015ftir.</b><br>" +
             mail + "<br><span style='opacity:.85'>Gelen kutunuzu kontrol edin (Spam/Gereksiz klas\u00f6r\u00fc dahil). Ba\u011flant\u0131ya t\u0131klad\u0131\u011f\u0131n\u0131zda giri\u015finiz tamamlan\u0131r.</span>");
         } else {
           const tg = $("otpCodeToggle"); if (tg) tg.classList.remove("hidden");
           oMsg("ok", "\u2705 <b>Onay ba\u011flant\u0131n\u0131z ve 6 haneli kodunuz</b> e-posta adresinize g\u00f6nderilmi\u015ftir.<br>" +
             mail + "<br><span style='opacity:.85'>Ba\u011flant\u0131ya t\u0131klayabilir veya <b>kodum var</b> ba\u011flant\u0131s\u0131ndan kodu girebilirsiniz.</span>");
         }
       } catch (e) {
         oMsg("err", "\u274c <b>G\u00f6nderilemedi:</b> " + mailTr(e) +
           "<br><span style='opacity:.85'>E-posta adresinizi kontrol edip yeniden deneyin.</span>");
       } finally { btn.disabled = false; btn.textContent = label; }
     };
     $("btnVerifyOtp").onclick = async () => {
       cErr(""); const mail = ($("otpEmail").value || "").trim();
       const tok = ($("otpCode").value || "").replace(/\D/g, "");
       if (tok.length !== 6 && tok.length !== 8) return oMsg("err", "\u26a0\ufe0f 6 haneli kodu girin (baz\u0131 hesaplarda 8 hane).");
       try { await window.P2PCloud.verifyEmailOtp(mail, tok); await cloudAfterAuth(); }
       catch (e) { oMsg("err", "\u274c <b>Do\u011frulama ba\u015far\u0131s\u0131z:</b> " + mailTr(e)); }
     };
     $("btnTgVerify").onclick = async () => {
      cErr(""); const code = ($("tgCode").value || "").replace(/\D/g, "");
      if (code.length !== 6) return cErr("6 haneli kodu girin.");
      try { await window.P2PCloud.telegramVerify(code); await cloudAfterAuth(); }
      catch (e) { cErr("Doğrulama başarısız: " + (e.message || e)); }
    };
    $("btnComplete").onclick = async () => {
      cErr(""); err("cpErr", "");
      const u = ($("cpUser").value || "").trim(), n = ($("cpName").value || "").trim(), ph = ($("cpPhone").value || "").trim();
      if (u.length < 3) return err("cpErr", "Kullanıcı adı en az 3 karakter olmalı.");
      if (n.length < 2) return err("cpErr", "Ad soyad girin.");
      if (ph.replace(/\D/g, "").length < 6) return err("cpErr", "Geçerli bir telefon numarası girin.");
      try {
        const up = await withTimeout(window.P2PCloud.completeProfile({ username: u, fullName: n, phone: ph }), 15000);
        persistCloudProfile(up);
        try { await cloudAfterAuth(); } catch (e2) { finishAuth("Kayıt tamamlandı…"); }
      } catch (e) {
        if (e.code === "USERNAME_TAKEN") return err("cpErr", "Bu kullanıcı adı zaten alınmış.");
        if (e.code === "PHONE_TAKEN") return err("cpErr", "Bu telefon numarası ile sistemde zaten kayıt mevcut.");
        err("cpErr", e.message || "Kayıt tamamlanamadı.");
      } finally { var _bc2 = document.getElementById("btnComplete"); if (_bc2) _bc2.disabled = false; }
    };
  }

  function applySingleLogin() {
    try {
      /* saglayici dugmeleri admin "Giris Modlari" ayarina gore apply() tarafindan yonetilir; burada gizlenmez */
      var pp = document.getElementById("providerPane");
      if (!pp || document.getElementById("btnLoginNow")) return;
      var mk = function (id, icon, label, fn) {
        var b = document.createElement("button");
        b.className = "auth-provider"; b.id = id; b.type = "button";
        b.innerHTML = "<span>" + icon + "</span> " + label;
        b.onclick = fn; pp.appendChild(b);
      };
      mk("btnLoginNow", "\uD83D\uDD11", "Giriş Yap", function () { window.__p2pPwdPinned = Date.now(); if (window.__p2pShowPwd) window.__p2pShowPwd(true); });
      mk("btnRegisterNow", "\u270D\uFE0F", "Üye Ol", function () { if (window.__p2pShowPwd) window.__p2pShowPwd("reg"); });
      mk("btnForgotNow", "\u2753", "Parolamı Unuttum", function () {
        var e = document.getElementById("authOverlay"); if (!e) return;
        ["providerPane", "emailPane", "tgPane", "pwdPane", "completePane", "newPassPane"].forEach(function (x) {
          var el = document.getElementById(x); if (el) el.classList.add("hidden");
        });
        var f = document.getElementById("forgotPane"); if (f) f.classList.remove("hidden");
      });
    } catch (e) {}
  }

  window.__p2pApplySingleLogin = applySingleLogin;
  async function cloudOauth(provider, cErr) {
    try { await window.P2PCloud.signInWithOAuth(provider); }
    catch (e) { cErr("Bu sağlayıcı yapılandırılmamış: " + (e.message || e)); }
  }

  /* Hesap kimligi degistiyse (silinip yeniden kayit olan kisi / baska hesap) eski hesabin
     cihazda kalan sohbet, medya, rehber ve durum kayitlarini sil. Dil/tema/PIN korunur. */
  function wipeOldAccountLocal() {
    try {
      var del = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        if (!/^p2p_/i.test(k)) continue;
        if (/lang|theme|p2p_last_email|pin|lock/i.test(k)) continue;
        if (k === "p2p_profile_v2") continue;
        del.push(k);
      }
      for (var j = 0; j < del.length; j++) { try { localStorage.removeItem(del[j]); } catch (e) {} }
    } catch (e) {}
    try { indexedDB.deleteDatabase("p2p_files_v1"); } catch (e) {}
    try { indexedDB.deleteDatabase("p2p_media_v1"); } catch (e) {}
    try { indexedDB.deleteDatabase("p2p_files"); } catch (e) {}
  }

  function persistCloudProfile(cp) {
    const prof = cp ? cloudProfileToLocal(cp) : null;
    if (!prof) return;
    try { if (prof.email) localStorage.setItem("p2p_last_email", prof.email); } catch (e) {}
    try { var _op = JSON.parse(localStorage.getItem(PROF_KEY) || "{}"); if (!prof.phone && _op && _op.phone) prof.phone = _op.phone; } catch (e) {}
    LS.set(PROF_KEY, prof);
    LS.set(ACC_KEY, { id: prof.id, name: prof.nick, email: prof.email, username: prof.username, at: Date.now() });
  }

  function withTimeout(p, ms) { return Promise.race([Promise.resolve(p), new Promise(function (_, rej) { setTimeout(function () { rej(new Error("timeout")); }, ms); })]); }
  async function cloudAfterAuth() {
    try {
      const cp = await withTimeout(window.P2PCloud.myProfile(), 15000);
      if (window.P2PCloud.needsProfile(cp)) {
        buildCloudOverlay();
        ["providerPane", "emailPane", "tgPane"].forEach(x => $(x) && $(x).classList.add("hidden"));
        $("completePane").classList.remove("hidden");
        if (cp && cp.full_name) $("cpName").value = cp.full_name;
        try { if (cp && cp.phone) { var _cph = $("cpPhone"); if (_cph && !_cph.value) { _cph.value = cp.phone; _cph.readOnly = true; } } } catch (e) {}
        try { var _ps = JSON.parse(localStorage.getItem("p2p_pending_signup") || "null"); if (_ps) {
          if (_ps.name && $("cpName") && !$("cpName").value) $("cpName").value = _ps.name;
          if (_ps.username && $("cpUser") && !$("cpUser").value) $("cpUser").value = _ps.username;
          if (_ps.phone && $("cpPhone") && !$("cpPhone").value) $("cpPhone").value = _ps.phone;
        } } catch (e) {}
        try { var _gu2 = await window.P2PCloud.client().auth.getUser(); var _u2 = _gu2 && _gu2.data && _gu2.data.user; var _md2 = (_u2 && _u2.user_metadata) || {};
          if (_md2.phone && $("cpPhone") && !$("cpPhone").value) $("cpPhone").value = _md2.phone;
          if (_md2.full_name && $("cpName") && !$("cpName").value) $("cpName").value = _md2.full_name;
          if (_md2.username && $("cpUser") && !$("cpUser").value) $("cpUser").value = _md2.username;
        } catch (e) {}
        try { var _cph2 = $("cpPhone"); if (_cph2 && _cph2.value) _cph2.readOnly = true; } catch (e) {}
        $("cpUser").focus();
        if (!document.getElementById("cpSkip")) {
          const sk = document.createElement("button");
          sk.id = "cpSkip"; sk.type = "button"; sk.className = "btn ghost block";
          sk.style.cssText = "margin-top:8px;opacity:.85";
          sk.textContent = "Şimdi değil — sonra tamamla";
          sk.onclick = () => { try { persistCloudProfile(cp); } catch (e) {} finishAuth("Atlandı"); };
          $("completePane").appendChild(sk);
        }
        return;
      }
      if (cp && cp.role !== "admin" && typeof window.__p2pNeedsApproval === "function" && window.__p2pNeedsApproval(cp) && cp.status && cp.status !== "approved") {
        buildCloudOverlay();
        ["providerPane", "emailPane", "tgPane", "pwdPane", "forgotPane", "completePane", "newPassPane"].forEach(x => {
          const el = $(x); if (el) el.classList.add("hidden");
        });
        if (window.p2pShowPending) { window.p2pShowPending(cp); return; } var _pe = document.getElementById("pwdErr"); if (_pe) { _pe.textContent = "Hesabınız yönetici onayı bekliyor."; _pe.classList.remove("hidden"); }
        return;
      }
      try { if (cp && cp.email) localStorage.setItem("p2p_last_email", cp.email); } catch (e) {}
      persistCloudProfile(cp);
      finishAuth("Giriş yapıldı…");
    } catch (e) {
      let _fixed = false;
      try {
        const _gu = await window.P2PCloud.client().auth.getUser();
        const _u = _gu && _gu.data && _gu.data.user;
        if (_u) {
          const _md = _u.user_metadata || {};
          persistCloudProfile({ id: _u.id, full_name: _md.full_name || _md.name || _md.nick || (_u.email ? _u.email.split("@")[0] : "Kullanıcı"), username: _md.username || (_u.email ? _u.email.split("@")[0] : ""), email: _u.email || "", phone: _md.phone || "", status: "approved", role: "user" });
          finishAuth("Giriş yapıldı…");
          _fixed = true;
        }
      } catch (e2) {}
      if (!_fixed) {
        const _msg = "Profil alınamadı: " + (e && e.message ? e.message : e);
        const el = $("cloudErr"); if (el) { el.textContent = _msg; el.classList.remove("hidden"); }
        const pe = $("pwdErr"); if (pe) { pe.textContent = _msg; pe.classList.remove("hidden"); }
        try { if (window.toast) window.toast(_msg, "err"); } catch (e3) {}
      }
    }
  }

  async function submitAuth() {
    err("regErr", "");
    const mail = normMail($("regMail").value);
    const pass = $("regPass").value || "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return err("regErr", "Geçerli bir e-posta adresi girin.");
    if (pass.length < 6) return err("regErr", "Şifre en az 6 karakter olmalı.");

    if (AUTH_MODE === "login") return doLogin(mail, pass);

    const user = normUser($("regUser").value);
    const name = ($("regName").value || "").trim();
    const phoneRaw = ($("regPhone").value || "").trim();
    const pass2 = $("regPass2").value || "";
    if (user.length < 3) return err("regErr", "Kullanıcı adı en az 3 karakter olmalı (harf, rakam, _ .).");
    if (name.length < 2) return err("regErr", "Lütfen ad soyad girin.");
    if (pass !== pass2) return err("regErr", "Şifreler eşleşmiyor.");

    // --- BULUT KAYIT (Supabase) ---
    if (window.P2PCloud && window.P2PCloud.configured()) {
      try {
        const res = await window.P2PCloud.signUp({ email: mail, password: pass, username: user, fullName: name, phone: phoneRaw });
        if (res.needsEmailConfirm) { try { localStorage.setItem("p2p_pending_signup", JSON.stringify({ email: mail, phone: phoneRaw, name: name, username: user, at: Date.now() })); } catch (e) {} return window.p2pShowConfirm(window.__lastSignupEmail || ""); }
        const cp = await window.P2PCloud.myProfile();
        const prof = cp ? cloudProfileToLocal(cp) : { id: res.userId, nick: name, email: mail, username: user };
        sessionStart({ id: prof.id, name: name, email: mail, username: user, phone: phoneRaw, at: Date.now() });
        LS.set(PROF_KEY, prof);
        finishAuth("Kayıt tamamlandı, giriş yapılıyor…");
        return;
      } catch (e) {
        const msg = String(e && (e.message || e));
        if (/PHONE_TAKEN/.test(msg)) return err("regErr", "Bu telefon numarası ile sistemde zaten kayıt mevcut, aynı numarayla ikinci kayıt açılamaz.");
        if (/already registered|duplicate key|users_email/i.test(msg)) return err("regErr", "Bu e-posta adresi ile sistemde zaten kayıt mevcut. Giriş yapmayı deneyin.");
        if (/profiles_username_key|duplicate key.*username/i.test(msg)) return err("regErr", "Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seçin.");
        if (/timeout/i.test(msg)) return err("regErr", "Sunucu yanıt vermedi. İnternetinizi kontrol edip tekrar deneyin.");
        return err("regErr", "Kayıt başarısız: " + msg);
      }
    }
    if (findAccount(mail)) return err("regErr", "Bu e-posta adresi ile sistemde zaten kayıt mevcut. Giriş yapmayı deneyin.");
    if (findUsername(user)) return err("regErr", "Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seçin.");
    const stored = await dbGet(await mailHash(mail));
    if (stored) return err("regErr", "Bu e-posta adresi ile sistemde zaten kayıt mevcut. Giriş yapmayı deneyin.");

    const id = await accountId(mail, pass);
    const rec = { hash: await mailHash(mail), id, email: mail, emailLower: mail, username: user, usernameLower: user,
      fullName: name, phone: phoneRaw, keyHash: await accountKey(mail, pass), at: Date.now() };
    await saveAccount(rec);
    sessionStart(rec);
    LS.set(PROF_KEY, makeProfile(rec));
    finishAuth("Kayıt tamamlandı, giriş yapılıyor…");
  }
  async function doLogin(mail, pass) {
    // --- BULUT GİRİŞ (Supabase) ---
    if (window.P2PCloud && window.P2PCloud.configured()) {
      try {
        const user = await withTimeout(window.P2PCloud.signIn(mail, pass), 15000);
        const cp = await withTimeout(window.P2PCloud.myProfile(), 15000);
        const prof = cp ? cloudProfileToLocal(cp) : { id: user.id, nick: user.email, email: mail };
        sessionStart({ id: prof.id, name: prof.nick, email: mail, username: prof.username || "", at: Date.now() });
        LS.set(PROF_KEY, prof);
        finishAuth("Giriş yapıldı…");
        return;
      } catch (e) {
        const msg = String(e && (e.message || e));
        if (/timeout/i.test(msg)) return err("regErr", "Sunucu yanıt vermedi. İnternetinizi kontrol edip tekrar deneyin.");
        if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg)) return err("regErr", "Sunucuya ulaşılamadı (ağ hatası). İnterneti kontrol edip tekrar deneyin.");
        if (!/bulut|network|fetch/i.test(msg)) return err("regErr", "Giriş başarısız: " + msg);
        // ağ yoksa yerel kayda düş
      }
    }
    const rec = findAccount(mail) || await dbGet(await mailHash(mail));
    if (!rec) return err("regErr", "Bu e-posta ile kayıt bulunamadı. Kayıt olmayı deneyin.");
    const key = await accountKey(mail, pass);
    if (rec.keyHash && rec.keyHash !== key) return err("regErr", "Şifre hatalı.");
    sessionStart(rec);
    const prof = LS.get(PROF_KEY, null);
    if (!prof || prof.id !== rec.id) LS.set(PROF_KEY, makeProfile(rec));
    finishAuth("Giriş yapıldı…");
  }
  function finishAuth(msg) {
    try { localStorage.removeItem("p2p_pending_signup"); } catch (e) {}
    try { if (!localStorage.getItem("p2p_lang")) localStorage.setItem("p2p_lang", "tr"); } catch (e) {}
    toastMsg(msg, "ok");
    // cift reload'u engelle: boot_once bayragini onceden koy
    try { sessionStorage.setItem("p2p_boot_once", "1"); } catch (e) {}
    setTimeout(() => { try { location.reload(); } catch (e) { try { location.href = location.pathname + location.search; } catch (e2) {} } }, 250);
  }

  /* ---------- Web QR eşleştirme ---------- */
  const WEB = { pb: null };
  function pairIdFromCode(code) {
    // deterministik, dosya/peer adında güvenli kimlik
    let h = 2166136261 >>> 0;
    const s = "p2pweb:" + String(code).toUpperCase();
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return "p2pweb-" + h.toString(16);
  }
  function makeCode() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = ""; for (let i = 0; i < 6; i++) out += A[Math.floor(Math.random() * A.length)];
    return out;
  }
  function webUrl(code) {
    const base = location.origin + location.pathname;
    return base + "?pair=" + code;
  }
  function openPairing() {
    let ov = $("pairModal");
    if (!ov) {
      ov = document.createElement("div"); ov.id = "pairModal"; ov.className = "modal";
      ov.innerHTML =
        '<div class="sheet glass wide"><header class="sheet-head"><h2>💻 Bilgisayardan Bağlan (Web QR)</h2>' +
        '<button class="icon-btn" id="pairClose">✕</button></header><div class="sheet-body">' +
          '<p class="hint">Bilgisayarınızda uygulamanın adresini açın; giriş ekranında QR kodu okutun veya eşleştirme kodunu girin.</p>' +
          '<div class="pair-box"><div id="pairQr" class="pair-qr"></div><div class="pair-code" id="pairCode">------</div>' +
          '<div class="mono small" id="pairUrl"></div></div>' +
          '<button class="btn ghost block" id="pairNew">↻ Yeni kod üret</button>' +
          '<hr class="soft">' +
          '<div class="label-mini">Telefonda okuttunuz mu? Kod ile bağlanın</div>' +
          '<label class="field"><span>Eşleştirme kodu</span><input id="pairInput" maxlength="6" style="text-transform:uppercase;letter-spacing:6px;text-align:center"></label>' +
          '<button class="btn primary block" id="pairSend">Bu kodla bilgisayara hesabımı aktar</button>' +
          '<p class="auth-err hidden" id="pairErr"></p>' +
        '</div></div>';
      document.body.appendChild(ov);
      $("pairClose").onclick = () => ov.classList.add("hidden");
      $("pairNew").onclick = renderPairing;
      $("pairSend").onclick = phoneSendToDesktop;
    }
    ov.classList.remove("hidden");
    renderPairing();
  }
  function renderPairing() {
    if (!WEB.code) WEB.code = makeCode();
    const code = WEB.code, url = webUrl(code);
    $("pairCode").textContent = code;
    $("pairUrl").textContent = url;
    const box = $("pairQr");
    box.innerHTML = "";
    try {
      if (window.QRCode) new window.QRCode(box, { text: url, width: 220, height: 220, correctLevel: window.QRCode.CorrectLevel.M });
      else box.innerHTML = '<div class="qr-empty">QR kütüphanesi yok — kodu elle girin</div>';
    } catch (e) { box.innerHTML = '<div class="qr-empty">QR üretilemedi</div>'; }
  }
  function payload() {
    return {
      profile: LS.get(PROF_KEY, null),
      contacts: LS.get("p2p_contacts", {}),
      groups: LS.get("p2p_groups", {}),
      messages: LS.get("p2p_messages", {}),
      unread: LS.get("p2p_unread", {}),
      calls: LS.get("p2p_calls", [])
    };
  }
  function phoneSendToDesktop() {
    const code = ($("pairInput").value || "").trim().toUpperCase();
    err("pairErr", "");
    if (code.length < 4) return err("pairErr", "Eşleştirme kodunu girin.");
    if (!window.Peer) return err("pairErr", "Bu tarayıcıda PeerJS yok.");
    const id = pairIdFromCode(code);
    const pb = new window.Peer();
    WEB.pb = pb;
    const done = ok => { try { pb.destroy(); } catch (e) {} if (ok) toastMsg("Hesap bilgileri bilgisayara aktarıldı", "ok"); else err("pairErr", "Bağlantı kurulamadı. Bilgisayarda QR ekranı açık mı?"); };
    pb.on("open", () => {
      const conn = pb.connect(id, { reliable: true });
      conn.on("open", () => { try { conn.send({ t: "p2p-pair", data: payload() }); } catch (e) {} setTimeout(() => done(true), 800); });
      conn.on("error", () => done(false));
    });
    pb.on("error", () => done(false));
    setTimeout(() => { if (pb && !pb.destroyed) done(false); }, 12000);
  }
  /* bilgisayar tarafı: ?pair=KOD ile açıldıysa bekle */
  function desktopListen(code) {
    if (!window.Peer) return;
    const pb = new window.Peer(pairIdFromCode(code));
    pb.on("connection", conn => {
      conn.on("data", d => {
        if (!d || d.t !== "p2p-pair" || !d.data) return;
        const p = d.data;
        if (p.profile) LS.set(PROF_KEY, p.profile);
        if (p.contacts) LS.set("p2p_contacts", p.contacts);
        if (p.groups) LS.set("p2p_groups", p.groups);
        if (p.messages) LS.set("p2p_messages", p.messages);
        if (p.unread) LS.set("p2p_unread", p.unread);
        if (p.calls) LS.set("p2p_calls", p.calls);
        try { history.replaceState({}, "", location.pathname); } catch (e) {}
        toastMsg("Oturum eşleştirildi! Yükleniyor…", "ok");
        setTimeout(() => location.reload(), 600);
      });
    });
    const ov = document.createElement("div");
    ov.id = "pairWait"; ov.className = "pair-wait";
    ov.innerHTML = '<div class="auth-card glass"><h2>💻 Oturum eşleştiriliyor</h2><p class="muted">Telefonunuzdan QR kodu okutun…</p>' +
      '<div class="pair-code">' + esc(code) + "</div></div>";
    document.body.appendChild(ov);
  }

  /* ---------- başlat ---------- */
  function profileButton() {
    /* "Bilgisayardan Bağlan (Web QR)" butonu profil menüsünden kaldırıldı (kullanıcı isteği) */
    const old = document.getElementById("webPairBtn"); if (old) old.remove();
  }
  /* ---------- OAuth geri dönüşü: bekleme ekranı + TR hata ---------- */
  function showAuthBusy(text) {
    hideAuthBusy();
    const d = document.createElement("div");
    d.id = "authBusy";
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(10,14,22,.93);display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;gap:18px;color:#e8eef7;font:600 16px/1.4 system-ui,sans-serif;text-align:center;padding:24px";
    d.innerHTML = '<div style="width:42px;height:42px;border:3px solid rgba(255,255,255,.18);border-top-color:#3aa0ff;' +
      'border-radius:50%;animation:p2pSpin .8s linear infinite"></div><div>' + (text || "Giriş tamamlanıyor…") + "</div>" +
      '<div style="font-weight:400;font-size:13px;opacity:.65">Lütfen bekleyin, sayfayı kapatmayın</div>' +
      '<style>@keyframes p2pSpin{to{transform:rotate(360deg)}}</style>';
    document.body.appendChild(d);
  }
  function hideAuthBusy() { const d = document.getElementById("authBusy"); if (d) d.remove(); }
  function oauthTr(raw) {
    const s = String(raw || "");
    if (/access_denied|user denied|iptal/i.test(s)) return "Giriş iptal edildi. Tekrar deneyebilirsiniz.";
    if (/code verifier|verifier|invalid request|bad_oauth|state/i.test(s)) return "Giriş bağlantısının süresi dolmuş veya geçersiz. Lütfen tekrar giriş yapın.";
    if (/email|not confirmed/i.test(s)) return "E-posta adresiniz doğrulanmamış. Gelen kutunuzdaki bağlantıya tıklayın.";
    return "Giriş yapılamadı: " + s;
  }
  function authWarn(msg) {
    try { if (typeof toastMsg === "function") { toastMsg(msg, "err"); return; } } catch (e) {}
    try { if (window.P2PToast) { window.P2PToast(msg); return; } } catch (e) {}
    const w = document.getElementById("authErr");
    if (w) { w.textContent = msg; w.classList.remove("hidden"); }
  }

  async function boot() {
    try { if (window.__p2pDeepLinkWait) await window.__p2pDeepLinkWait; } catch (e) {}
    // --- ŞİFRE SIFIRLAMA DÖNÜŞÜ (PASSWORD_RECOVERY / #type=recovery) ---
    if (window.P2PCloud && window.P2PCloud.isRecovery && window.P2PCloud.isRecovery()) {
      showAuthBusy("Şifre sıfırlama bağlantısı doğrulanıyor…");
      try { await window.P2PCloud.ready(); } catch (e) {}
      let rr = null;
      try { rr = await window.P2PCloud.handleRedirect(); }
      catch (e) { rr = { error: (e && e.message) || "Bağlantı doğrulanamadı" }; }
      hideAuthBusy();
      showOverlay();
      if (rr && rr.session) {
        ["providerPane","emailPane","tgPane","pwdPane","forgotPane","completePane"].forEach(x => {
          const el = document.getElementById(x); if (el) el.classList.add("hidden");
        });
        const np = document.getElementById("newPassPane");
        if (np) { np.classList.remove("hidden"); const f = document.getElementById("npwPass"); if (f) f.focus(); }
      } else {
        authWarn(oauthTr((rr && rr.error) || "Sıfırlama bağlantısının süresi dolmuş."));
      }
      return;
    }
    // --- OAUTH GERİ DÖNÜŞÜ (?code= / #access_token= / ?error_description=) ---
    // OAuth/OTP dönüşü: supabase-js CDN'i hazır olana kadar bekle
    if (window.P2PCloud && window.P2PCloud.ready && window.P2PCloud.hasAuthRedirect && window.P2PCloud.hasAuthRedirect()) {
      showAuthBusy("Giriş tamamlanıyor…");
      try { await window.P2PCloud.ready(); } catch (e) {}
    }
    if (window.P2PCloud && window.P2PCloud.configured() && window.P2PCloud.hasAuthRedirect && window.P2PCloud.hasAuthRedirect()) {
      showAuthBusy("Giriş tamamlanıyor…");
      let r = null;
      try { r = await window.P2PCloud.handleRedirect(); }
      catch (e) { r = { handled: true, error: (e && e.message) || "Giriş tamamlanamadı" }; }
      if (r && r.error) { hideAuthBusy(); showOverlay(); if (window.p2pAuthFail) { window.p2pAuthFail(r.error); return; }
      authWarn(oauthTr(r.error)); return; }
      if (r && r.session) {
        try {
          const cp0 = await window.P2PCloud.myProfile();
          if (window.P2PCloud.needsProfile(cp0)) {
            hideAuthBusy(); buildCloudOverlay();
            $("providerPane").classList.add("hidden"); $("completePane").classList.remove("hidden");
            return;
          }
          persistCloudProfile(cp0);
        } catch (e) {}
        hideAuthBusy(); finishAuth("Giriş başarılı");
        return;
      }
      hideAuthBusy(); showOverlay();
      authWarn("Oturum alınamadı. Lütfen tekrar giriş yapın.");
      return;
    }

    // --- BULUT: kalıcı oturum varsa otomatik giriş ---
    if (window.P2PCloud && window.P2PCloud.configured()) {
      try {
        const u = await window.P2PCloud.currentUser();
        if (!u) { showOverlay(); return; }
        const cp = await window.P2PCloud.myProfile();
        if (!cp && window.P2PCloud.lastNetError && window.P2PCloud.lastNetError()) {
          /* Ağ yok: yerel oturumla devam et; kullanıcı kendiliğinden çıkmasın. */
          try { profileButton(); privacyInstall(); } catch (e) {}
          return;
        }
        if (window.P2PCloud.needsProfile(cp)) { buildCloudOverlay(); $("providerPane").classList.add("hidden"); $("completePane").classList.remove("hidden"); return; }
        if (cp && cp.role !== "admin" && typeof window.__p2pNeedsApproval === "function" && window.__p2pNeedsApproval(cp) && cp.status && cp.status !== "approved") {
          buildCloudOverlay();
          ["providerPane", "emailPane", "tgPane", "pwdPane", "forgotPane", "completePane", "newPassPane"].forEach(function (x) { var el = $(x); if (el) el.classList.add("hidden"); });
          if (window.p2pShowPending) { window.p2pShowPending(cp); return; }
        }
        const local = LS.get(PROF_KEY, null);
        if (!local || local.id !== cp.id || !local.username) {
          if (local && local.id && local.id !== cp.id) wipeOldAccountLocal();
          persistCloudProfile(cp);
          if (!sessionStorage.getItem("p2p_boot_once")) {
            sessionStorage.setItem("p2p_boot_once", "1");
            location.reload(); return;
          }
        }
        profileButton(); privacyInstall();
        const q = new URLSearchParams(location.search);
        if (q.get("pair")) desktopListen(q.get("pair").toUpperCase());
        return;
      } catch (e) {
        // ağ yoksa yerel oturuma düş
      }
    }
    // --- YEREL (eski) akış ---
    const acc = currentAccount();
    if (!acc && hasProfile()) {
      const p = LS.get(PROF_KEY, {});
      LS.set(ACC_KEY, { id: p.id, name: p.nick || "Kullanıcı", email: p.email || "", username: p.username || "",
        phone: p.phone || "", at: Date.now() });
      return;
    }
    if (!acc) showOverlay();
    profileButton(); privacyInstall();
    const q = new URLSearchParams(location.search);
    if (q.get("pair")) desktopListen(q.get("pair").toUpperCase());
  }
  /* ---------- gizlilik ayarları (profil) ---------- */
  function privacyInstall() {
    const ids = [["privSearchable", "searchable"], ["privShowEmail", "showEmail"], ["privShowPhone", "showPhone"]];
    const prof = LS.get(PROF_KEY, null) || {};
    const pr = prof.privacy || { searchable: true, showEmail: false, showPhone: false };
    ids.forEach(([id, key]) => {
      const el = $(id); if (!el || el.dataset.bound) return;
      el.dataset.bound = "1";
      el.value = pr[key] ? "1" : "0";
      el.onchange = () => {
        const p2 = LS.get(PROF_KEY, {}) || {};
        p2.privacy = p2.privacy || { searchable: true, showEmail: false, showPhone: false };
        p2.privacy[key] = el.value === "1";
        LS.set(PROF_KEY, p2);
        // buluta da yaz
        if (window.P2PCloud && window.P2PCloud.configured()) {
          const map = { searchable: "is_discoverable", showEmail: "show_email", showPhone: "show_phone" };
          try { window.P2PCloud.client().from("profiles").update({ [map[key]]: el.value === "1" }).eq("id", p2.id); } catch (e) {}
        }
      };
    });
  }


  /* ---------- TELEFON + SMS KODU GİRİŞİ ---------- */
  (function installPhoneAuth() {
    const pe = function (m) { const e = $("phoneErr"); if (e) { e.textContent = m || ""; e.classList.toggle("hidden", !m); } };
    let lastPhone = "";
    function showStep(n) {
      const s2 = $("phoneStep2"), send = $("btnPhoneSend"), num = $("phoneNumber"), other = $("phoneOther");
      if (s2) s2.classList.toggle("hidden", n !== 2);
      if (send) send.classList.toggle("hidden", n === 2);
      if (num) num.classList.toggle("hidden", n === 2);
      if (other) other.classList.toggle("hidden", n === 2);
    }
    function busy(id, on, text) {
      const b = $(id); if (!b) return;
      if (on) { if (!b.dataset.t) b.dataset.t = b.textContent; b.textContent = text || "Lütfen bekleyin…"; b.disabled = true; }
      else { if (b.dataset.t) { b.textContent = b.dataset.t; delete b.dataset.t; } b.disabled = false; }
    }
    document.addEventListener("click", async function (ev) {
      const t = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!t) return;
      if (t.id === "phoneOther") {
        const pp = $("phonePane"); if (pp) pp.classList.add("hidden");
        const pr = $("providerPane"); if (pr) pr.classList.remove("hidden");
        return;
      }
      if (t.id === "phoneChange") { pe(""); showStep(1); return; }
      if (t.id === "btnPhoneSend" || t.id === "phoneResend") {
        const inp = $("phoneNumber");
        const raw = (t.id === "phoneResend") ? (lastPhone || (inp ? inp.value.trim() : "")) : (inp ? inp.value.trim() : "");
        if (!raw || raw.replace(/\D/g, "").length < 10) return pe("Geçerli bir telefon numarası girin (ör. +90 5xx xxx xx xx).");
        pe("");
        busy("btnPhoneSend", true, "SMS gönderiliyor…");
        if (t.id === "phoneResend") busy("phoneResend", true, "Gönderiliyor…");
        try {
          if (!window.P2PCloud || typeof window.P2PCloud.sendPhoneOtp !== "function") throw new Error("Bulut bağlantısı yok");
          await window.P2PCloud.sendPhoneOtp(raw);
          lastPhone = raw;
          const st = $("phoneSentTo"); if (st) st.textContent = raw;
          showStep(2);
          const cc = $("phoneCode"); if (cc) { cc.value = ""; cc.focus(); }
        } catch (e) { pe((e && e.message) || "SMS gönderilemedi"); }
        finally { busy("btnPhoneSend", false); busy("phoneResend", false); }
        return;
      }
      if (t.id === "btnPhoneVerify") {
        const cc = $("phoneCode");
        const code = cc ? cc.value.replace(/\D/g, "") : "";
        if (!/^\d{6}$/.test(code)) return pe("6 haneli kodu girin.");
        pe("");
        busy("btnPhoneVerify", true, "Doğrulanıyor…");
        try {
          if (!window.P2PCloud || typeof window.P2PCloud.verifyPhoneOtp !== "function") throw new Error("Bulut bağlantısı yok");
          const numInp = $("phoneNumber");
          await window.P2PCloud.verifyPhoneOtp(lastPhone || (numInp ? numInp.value.trim() : ""), code);
          try { localStorage.setItem("p2p_phone_locked", lastPhone); } catch (e) {}
          await cloudAfterAuth();
        } catch (e) { pe((e && e.message) || "Kod doğrulanamadı"); }
        finally { busy("btnPhoneVerify", false); }
        return;
      }
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter") return;
      const id = ev.target && ev.target.id;
      if (id === "phoneNumber") { const b = $("btnPhoneSend"); if (b) b.click(); }
      if (id === "phoneCode") { const b = $("btnPhoneVerify"); if (b) b.click(); }
    });
  })();

  function signOutAll() {
    var once = false;
    function fin() {
      if (once) return; once = true;
      try { localStorage.removeItem(ACC_KEY); localStorage.removeItem(PROF_KEY); } catch (e) {}
      try { localStorage.removeItem("p2p_account"); localStorage.removeItem("p2p_profile_v2"); localStorage.removeItem("p2p_session"); } catch (e) {}
      try { Object.keys(localStorage).forEach(function (k) { if (/^sb-/.test(k) || /auth-token/.test(k) || /supabase\.auth/.test(k)) localStorage.removeItem(k); }); } catch (e) {}
      try { location.replace(location.origin + location.pathname); } catch (e) { location.reload(); }
    }
    try {
      if (window.P2PCloud && typeof window.P2PCloud.signOut === "function") {
        Promise.resolve(window.P2PCloud.signOut()).then(fin, fin);
        setTimeout(fin, 2500);
        return;
      }
    } catch (e) {}
    fin();
  }
  /* ---------- Derin baglanti: Chrome'dan donus (metodischat://auth?code=...) ---------- */
  function initDeepLink() {
    var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.DeepLink;
    if (!P) return;
    var busy = false;
    async function onUrl(u) {
      if (!u || busy) return;
      busy = true;
      try {
        showAuthBusy("Giriş tamamlanıyor…");
        try { await window.P2PCloud.ready(); } catch (e) {}
        var r = null;
        try { r = await window.P2PCloud.handleDeepLink(u); }
        catch (e) { r = { handled: true, error: (e && e.message) || "Giriş tamamlanamadı" }; }
        hideAuthBusy();
        if (!r || !r.handled) return;
        if (r.error) { showOverlay(); authWarn(oauthTr(r.error)); return; }
        if (r.session) {
          try {
            var cp0 = await window.P2PCloud.myProfile();
            if (window.P2PCloud.needsProfile(cp0)) {
              buildCloudOverlay();
              ["providerPane", "emailPane", "tgPane", "pwdPane"].forEach(function (x) { var el = $(x); if (el) el.classList.add("hidden"); });
              var cpp = $("completePane"); if (cpp) cpp.classList.remove("hidden");
              try { if (cp0 && cp0.phone) { var ph = $("cpPhone"); if (ph && !ph.value) { ph.value = cp0.phone; ph.readOnly = true; } } } catch (e) {}
              return;
            }
            persistCloudProfile(cp0);
          } catch (e) {}
          finishAuth("Giriş başarılı"); return;
        }
        showOverlay();
        authWarn("Oturum alınamadı. Lütfen tekrar giriş yapın.");
      } finally { busy = false; }
    }
    try { P.addListener("url", function (ev) { try { onUrl(ev && ev.url); } catch (e) {} }); } catch (e) {}
    try {
      if (P.getLaunchUrl) {
        window.__p2pDeepLinkWait = Promise.resolve(P.getLaunchUrl()).then(function (r) {
          if (r && r.url) return onUrl(r.url);
          return null;
        }).catch(function () { return null; });
      }
    } catch (e) {}
  }
  try { initDeepLink(); } catch (e) {}

  window.P2PAuth = { boot, privacyInstall, cloudProfileToLocal, currentAccount, accountKey, findAccount, signOut: signOutAll };
  window.P2PWeb = { openPairing, pairIdFromCode, makeCode, webUrl, desktopListen };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();


/* =====================================================================
   GİRİŞ YÖNTEMLERİ — admin panelindeki "Giriş Modları" ayarına göre
   ===================================================================== */
(function () {
  var D = { email: true, phone: false, google: true, linkedin: false, telegram: false, qr: true };
  var modes = null, at = 0, busy = false;

  function norm(v) {
    v = v || {};
    return {
      email: v.email !== false, phone: v.phone !== false,
      google: v.google !== false, linkedin: v.linkedin !== false,
      telegram: v.telegram !== false, qr: v.qr !== false
    };
  }
  function cachedModes() {
    try { var v = JSON.parse(localStorage.getItem("p2p_login_modes") || "null"); if (v) return norm(v); } catch (e) {}
    return null;
  }
  async function load(force) {
    if (!force && modes && Date.now() - at < 20000) return modes;
    try {
      var C = window.P2PCloud, st = null;
      if (C && typeof C.client === "function") {
        var client = C.client();
        if (client) {
          var r = await client.from("app_settings").select("key,value").eq("key", "login_modes").maybeSingle();
          if (!r || r.error) throw new Error("login_modes unavailable");
          if (r.data) st = r.data.value;
        }
      }
      if (st && typeof st === "object" && !Array.isArray(st)) {
        modes = norm(st);
        try { localStorage.setItem("p2p_login_modes", JSON.stringify(modes)); } catch (e0) {}
      } else {
        modes = modes || Object.assign({}, cachedModes() || D, { email: D.email });
      }
    } catch (e) {
      // Disk önbelleği e-posta girişini kapatmak için yetkili kaynak değildir.
      modes = modes || Object.assign({}, cachedModes() || D, { email: D.email });
    }
    at = Date.now();
    return modes;
  }
  window.__p2pLoginModes = load;

  function setBtn(id, on) {
    var b = document.getElementById(id); if (!b) return;
    b.style.display = on ? "" : "none";
    b.disabled = !on;
    if (on) b.removeAttribute("aria-hidden"); else b.setAttribute("aria-hidden", "true");
  }
  function apply(m) {
    try { ensureLoginEntry(); } catch (e) {}
    setBtn("btnGoogle", m.google);
    ["btnPhone","btnSms","phoneBtn","smsBtn","btnTelefon","btnTelefonSms"].forEach(function (id) { setBtn(id, m.phone); });
    setBtn("btnLinkedin", m.linkedin);
    setBtn("btnTelegram", m.telegram);
    setBtn("btnEmail", m.email);
    setBtn("btnPwd", m.email);
    setBtn("p2pLoginEntry", m.email);
    setBtn("btnLoginNow", m.email);
    setBtn("btnRegisterNow", m.email);
    setBtn("btnForgotNow", m.email);
    setBtn("webPairBtn", m.qr);
    setBtn("profPairBtn", m.qr);
    var pp = document.getElementById("providerPane");
    if (pp) {
      var vis = 0;
      Array.prototype.forEach.call(pp.querySelectorAll(".auth-provider"), function (b) {
        if (b.style.display !== "none" && !b.disabled) vis++;
      });
      var note = document.getElementById("lmNone");
      if (!vis) {
        if (!note) { note = document.createElement("p"); note.id = "lmNone"; note.className = "auth-err"; pp.appendChild(note); }
        note.textContent = "Yönetici tüm giriş yöntemlerini kapatmış. Lütfen daha sonra tekrar deneyin.";
      } else if (note) note.parentNode && note.parentNode.removeChild(note);
    }
    var pwdNotice = document.getElementById("lmPwdDisabled");
    var pwd = document.getElementById("pwdPane");
    if (pwd) {
      var blocked = !m.email;
      if (blocked && !pwd.classList.contains("hidden")) {
        if (!pwdNotice) {
          pwdNotice = document.createElement("p");
          pwdNotice.id = "lmPwdDisabled";
          pwdNotice.className = "auth-err";
          pwdNotice.setAttribute("role", "status");
          pwd.appendChild(pwdNotice);
        }
        pwdNotice.textContent = "E-posta ile giriş şu anda kapalı. Geri dönerek başka bir yöntem seçebilirsiniz.";
      } else if (pwdNotice) pwdNotice.remove();
    }
    var map = { emailPane: m.email, tgPane: m.telegram, forgotPane: m.email, newPassPane: m.email, phonePane: m.phone, telPane: m.phone, smsPane: m.phone };
    Object.keys(map).forEach(function (id) {
      if (map[id]) return;
      var p = document.getElementById(id);
      if (p && !p.classList.contains("hidden")) {
        p.classList.add("hidden");
        if (pp) {
          pp.classList.remove("hidden");

        }
      }
    });
  }
  async function tick() {
    if (busy) return;
    if (!document.getElementById("authOverlay")) return;
    busy = true;
    try { apply(await load(false)); } catch (e) {} finally { busy = false; }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick);
  tick();
  setInterval(tick, 1500);
})();

/* =====================================================================
   E-POSTA ONAY BEKLEME EKRANI  (Confirm email akisi)
   Kayit olduktan sonra oturum verilmez; kullanici ya e-postasindaki
   baglantiya tiklar ya da "onayladim" der. Baglanti suresi dolarsa
   ayni ekrandan yeni baglanti isteyebilir.
   ===================================================================== */
(function () {
  var mail = "", timer = null, left = 0;

  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (ch) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]; }); }

  function build() {
    var o = el("confirmOverlay");
    if (o) return o;
    o = document.createElement("section");
    o.id = "confirmOverlay";
    o.className = "auth-overlay";
    o.innerHTML =
      '<div class="auth-card glass auth-box">' +
        '<div style="font-size:40px;line-height:1">📧</div>' +
        '<h1 style="margin:10px 0 6px;font-size:20px">E-postanızı onaylayın</h1>' +
        '<p class="auth-sub" id="cfMail" style="margin:0 0 10px;font-size:13px;word-break:break-all"></p>' +
        '<div id="cfWarn" class="hidden" style="margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(255,170,60,.14);border:1px solid rgba(255,170,60,.45);color:#ffc879;font-size:13px;line-height:1.45"></div>' +
        '<p class="hint" style="margin:8px 0 14px;font-size:12.5px;line-height:1.5">' +
          'Bu adrese bir <b>onay bağlantısı</b> gönderdik. Bağlantıya tıkladığınızda e-posta adresinin size ait olduğu doğrulanır ve hesabınız açılır.' +
          '<br><br><b>Bu adım zorunlu:</b> onay olmadan hesap kullanılamaz. Böylece başkasının adresiyle kayıt açılamaz.</p>' +
        '<button class="btn primary block" id="cfCheck">✅ Onayladım, devam et</button>' +
        '<div class="auth-row" style="margin-top:8px"><button class="btn ghost xs" id="cfResend">🔁 Onay bağlantısını tekrar gönder</button></div>' +
        '<div class="auth-row" style="margin-top:6px"><button class="btn ghost xs" id="cfBack">← Farklı e-posta ile dene</button></div>' +
        '<p class="auth-err hidden" id="cfErr" style="margin-top:8px"></p>' +
      '</div>';
    document.body.appendChild(o);
    el("cfCheck").onclick = check;
    el("cfResend").onclick = resend;
    el("cfBack").onclick = back;
    return o;
  }

  function showErr(msg) {
    var e = el("cfErr"); if (!e) return;
    if (!msg) { e.classList.add("hidden"); e.textContent = ""; return; }
    e.textContent = msg; e.classList.remove("hidden");
  }
  function warn(msg) {
    var w = el("cfWarn"); if (!w) return;
    if (!msg) { w.classList.add("hidden"); w.textContent = ""; return; }
    w.innerHTML = msg; w.classList.remove("hidden");
  }

  function cooldown(sec) {
    left = sec;
    var b = el("cfResend"); if (!b) return;
    if (timer) clearInterval(timer);
    b.disabled = true;
    b.textContent = "🔁 Tekrar gönder (" + left + " sn)";
    timer = setInterval(function () {
      left--;
      if (!el("cfResend")) { clearInterval(timer); return; }
      if (left <= 0) {
        clearInterval(timer); timer = null;
        el("cfResend").disabled = false;
        el("cfResend").textContent = "🔁 Onay bağlantısını tekrar gönder";
      } else {
        el("cfResend").textContent = "🔁 Tekrar gönder (" + left + " sn)";
      }
    }, 1000);
  }

  async function check() {
    showErr("");
    var b = el("cfCheck"); if (b) { b.disabled = true; b.textContent = "Kontrol ediliyor…"; }
    try {
      var u = null;
      if (window.P2PCloud && window.P2PCloud.currentUser) u = await window.P2PCloud.currentUser();
      if (u) { location.reload(); return; }
      warn("Henüz onaylanmamış görünüyor. E-postanızdaki bağlantıya tıkladıktan sonra tekrar deneyin.");
    } catch (e) {
      warn("Kontrol edilemedi: " + esc((e && e.message) || e));
    }
    if (b) { b.disabled = false; b.textContent = "✅ Onayladım, devam et"; }
  }

  async function resend() {
    showErr("");
    var f = window.p2pCheckEmail || null;
    try {
      if (f && mail) {
        var chk = await f(mail);
        if (chk && chk.ok === false) { showErr(chk.error || "Bu e-posta adresi kullanılamıyor."); return; }
      }
      await window.P2PCloud.resendConfirm(mail);
      cooldown(60);
      warn("Yeni onay bağlantısı gönderildi. Gelen kutunuzu ve <b>spam</b> klasörünü kontrol edin.");
    } catch (e) {
      var msg = String((e && e.message) || e);
      if (/rate|limit|too many|429/i.test(msg)) {
        warn("Çok sık istek gönderildi. Birkaç dakika sonra tekrar deneyin.");
      } else {
        showErr("Gönderilemedi: " + msg);
      }
    }
  }

  function back() {
    var o = el("confirmOverlay"); if (o) o.remove();
    if (timer) { clearInterval(timer); timer = null; }
    location.reload();
  }

  window.p2pShowConfirm = function (email, opts) {
    opts = opts || {};
    mail = String(email || "").trim();
    var o = build();
    var ov = el("authOverlay"); if (ov) ov.classList.add("hidden");
    var t = el("cfMail"); if (t) t.textContent = mail || "E-posta adresiniz";
    showErr("");
    warn("");
    if (opts.expired) {
      warn("Bağlantının süresi dolmuş veya daha önce kullanılmış. Aşağıdan <b>yeni bağlantı</b> isteyin.");
    }
    cooldown(0);
    var b = el("cfResend"); if (b) { b.disabled = false; b.textContent = "🔁 Onay bağlantısını tekrar gönder"; }
    o.classList.remove("hidden");
    return o;
  };

  window.p2pAuthFail = function (err) {
    var s = String(err || "");
    if (/expired|otp_expired|invalid|token|link/i.test(s)) {
      window.p2pShowConfirm(window.__lastSignupEmail || "", { expired: true });
    } else if (typeof window.toast === "function") {
      window.toast("Giriş tamamlanamadı: " + s, "err");
    }
  };
})();

/* =====================================================================
   ONAY BEKLENIYOR  (admin onayi)
   Yeni kayitlar 'pending' durumunda baslar. Admin onaylayana kadar
   uygulama arayuzu acilmaz. Durum 15 sn'de bir kendi satirindan
   okunur (RLS kullaniciya kendi satirini gosterir).
   ===================================================================== */
(function () {
  var T = {
    tr: { h: "Onay Bekleniyor", p: "Hesabınız yönetici onayı bekliyor. Onaylandığında bu ekran otomatik olarak kapanır.", c: "Durumu kontrol et", q: "Çıkış", w: "Henüz onaylanmadı. Yönetici onayından sonra tekrar deneyin.", a: "Onaylandı, yönlendiriliyorsunuz…" },
    en: { h: "Pending Approval", p: "Your account is waiting for administrator approval. This screen closes automatically once approved.", c: "Check status", q: "Sign out", w: "Not approved yet. Try again after the administrator approves you.", a: "Approved, redirecting…" },
    de: { h: "Wartet auf Freigabe", p: "Ihr Konto wartet auf die Freigabe durch einen Administrator. Nach der Freigabe schließt sich dieser Bildschirm automatisch.", c: "Status prüfen", q: "Abmelden", w: "Noch nicht freigegeben. Versuchen Sie es nach der Freigabe erneut.", a: "Freigegeben, Weiterleitung…" },
    ru: { h: "Ожидает одобрения", p: "Ваша учётная запись ожидает одобрения администратора. После одобрения этот экран закроется автоматически.", c: "Проверить статус", q: "Выйти", w: "Пока не одобрено. Повторите после одобрения администратором.", a: "Одобрено, перенаправление…" },
    zh: { h: "等待审核", p: "您的账户正在等待管理员审核。审核通过后此页面会自动关闭。", c: "检查状态", q: "退出", w: "尚未通过审核。请等待管理员批准后重试。", a: "已通过，正在跳转…" }
  };
  function lang() {
    try {
      var l = (localStorage.getItem("p2p_lang") || navigator.language || "tr").toLowerCase();
      if (l.indexOf("zh") === 0) return "zh";
      if (l.indexOf("ru") === 0) return "ru";
      if (l.indexOf("de") === 0) return "de";
      if (l.indexOf("en") === 0) return "en";
      return "tr";
    } catch (e) { return "tr"; }
  }
  var tick = null;
  function el(id) { return document.getElementById(id); }

  function build(profile) {
    var o = el("pendingOverlay");
    if (o) o.remove();
    var t = T[lang()] || T.tr;
    o = document.createElement("section");
    o.id = "pendingOverlay";
    o.className = "auth-overlay";
    o.innerHTML =
      '<div class="auth-card glass auth-box" style="text-align:center">' +
        '<div style="font-size:44px;line-height:1">⏳</div>' +
        '<h1 style="margin:10px 0 6px;font-size:20px">' + t.h + '</h1>' +
        '<p class="auth-sub" style="margin:0 0 8px;font-size:13px;line-height:1.55">' + t.p + '</p>' +
        '<p class="hint" style="margin:0 0 14px;font-size:12px">' +
          (profile && (profile.username || profile.full_name) ? '@' + String(profile.username || profile.full_name) : '') +
        '</p>' +
        '<button class="btn primary block" id="pnCheck">' + t.c + '</button>' +
        '<div class="auth-row" style="margin-top:8px"><button class="btn ghost xs" id="pnOut">' + t.q + '</button></div>' +
        '<p class="auth-err hidden" id="pnErr" style="margin-top:10px"></p>' +
      '</div>';
    document.body.appendChild(o);
    var ov = el("authOverlay"); if (ov) ov.classList.add("hidden");
    ["langScreen", "onboardScreen", "appScreen"].forEach(function (id) {
      var e = el(id); if (e) e.classList.add("hidden");
    });
    el("pnCheck").onclick = check;
    el("pnOut").onclick = async function () {
      try { if (window.P2PCloud) await window.P2PCloud.signOut(); } catch (e) {}
      try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf("sb-") === 0) localStorage.removeItem(k); }); } catch (e) {}
      location.reload();
    };
    return o;
  }

  async function check() {
    var e = el("pnErr"); if (e) e.classList.add("hidden");
    var b = el("pnCheck"); if (b) { b.disabled = true; b.textContent = "…"; }
    try {
      var cp = window.P2PCloud ? await window.P2PCloud.myProfile() : null;
      if (cp && cp.status === "approved") {
        var t = T[lang()] || T.tr;
        if (b) b.textContent = t.a;
        clearInterval(tick); tick = null;
        if (window.__p2pShowNewPass) {
          var po = el("pendingOverlay"); if (po) po.remove();
          var ao = el("authOverlay"); if (ao) ao.classList.remove("hidden");
          ["langScreen", "onboardScreen", "appScreen"].forEach(function (id) { var e = el(id); if (e) e.classList.add("hidden"); });
          window.__p2pShowNewPass("🎉 Hesabınız onaylandı");
          return;
        }
        location.reload();
        return;
      }
      if (cp && cp.status === "rejected") {
        var t2 = T[lang()] || T.tr;
        if (e) { e.textContent = t2.w; e.classList.remove("hidden"); }
      } else {
        var t3 = T[lang()] || T.tr;
        if (e) { e.textContent = t3.w; e.classList.remove("hidden"); }
      }
    } catch (err) {
      if (e) { e.textContent = String((err && err.message) || err); e.classList.remove("hidden"); }
    }
    if (b) { b.disabled = false; b.textContent = (T[lang()] || T.tr).c; }
  }

  window.p2pShowPending = function (profile) {
    build(profile);
    if (tick) clearInterval(tick);
    tick = setInterval(check, 15000);
  };
})();

/* ---- sifre alanlarina "goz" ikonu (bagimsiz blok; mevcut kodu degistirmez) ---- */
(function () {
  "use strict";
  var SVG_ON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  var SVG_OFF = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  function css() {
    if (document.getElementById("pwEyeCss")) return;
    var s = document.createElement("style");
    s.id = "pwEyeCss";
    s.textContent =
      ".pw-field{position:relative!important}" +
      ".pw-field>input{padding-right:46px!important}" +
      ".pw-eye{position:absolute;right:6px;bottom:6px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;" +
      "background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:9px;color:#9aa9c2;cursor:pointer;" +
      "padding:0;margin:0;z-index:2;-webkit-tap-highlight-color:transparent}" +
      ".pw-eye.on{color:#25d366;border-color:rgba(37,211,102,.55);background:rgba(37,211,102,.14)}";
    document.head.appendChild(s);
  }

  function attach() {
    css();
    var list = document.querySelectorAll('input[type="password"]');
    for (var i = 0; i < list.length; i++) {
      var inp = list[i];
      if (inp.__pwEye) continue;
      var host = inp.parentElement;
      if (!host) continue;
      inp.__pwEye = 1;
      host.classList.add("pw-field");
      var b = document.createElement("button");
      b.type = "button"; b.className = "pw-eye"; b.tabIndex = -1;
      b.setAttribute("aria-label", "Sifreyi goster");
      b.innerHTML = SVG_ON;
      b.addEventListener("click", function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var el = this.parentElement ? this.parentElement.querySelector("input") : null;
        if (!el) return;
        var show = el.type === "password";
        el.type = show ? "text" : "password";
        this.classList.toggle("on", show);
        this.innerHTML = show ? SVG_OFF : SVG_ON;
        this.setAttribute("aria-label", show ? "Sifreyi gizle" : "Sifreyi goster");
      });
      host.appendChild(b);
    }
  }

  var tid = null;
  function soon() { clearTimeout(tid); tid = setTimeout(attach, 40); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", soon);
  else soon();
  try { new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
  setInterval(attach, 1500);
})();

/* ===== T5: giris katmani izolasyonu + QR baglanti sadece profilde ===== */
(function(){
  function st(){ var s=document.getElementById("t5AuthCss"); if(s) return; s=document.createElement("style"); s.id="t5AuthCss";
    s.textContent="body.auth-open #onboardScreen,body.auth-open #appScreen,body.auth-open #langScreen{pointer-events:none!important}"+
      "#profPairRow{margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.09)}"+
      "#profPairBtn{width:100%}"; document.head.appendChild(s); }
  function vis(){ var o=document.getElementById("authOverlay"); return !!(o && getComputedStyle(o).display!=="none" && !o.classList.contains("hidden")); }
  function sync(){ try{ document.body.classList.toggle("auth-open", vis()); }catch(e){} }
  document.addEventListener("click", function(ev){
    try{ var o=document.getElementById("authOverlay"); if(!o||o.classList.contains("hidden")) return;
      if(ev.target===o){ ev.preventDefault(); ev.stopPropagation(); } }catch(e){}
  }, true);
  document.addEventListener("touchend", function(ev){
    try{ var o=document.getElementById("authOverlay"); if(!o||o.classList.contains("hidden")) return;
      if(ev.target===o){ ev.preventDefault(); } }catch(e){}
  }, {capture:true, passive:false});
  function profBtn(){
    /* "QR Kod ile Bilgisayardan Bağlan" satırı profil menüsünden kaldırıldı (kullanıcı isteği) */
    try{ var old=document.getElementById("profPairRow"); if(old) old.remove(); }catch(e){}
  }
  function tick(){ st(); sync(); profBtn(); }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", tick); else tick();
  setInterval(tick, 700);
})();
