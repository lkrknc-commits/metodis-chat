/* ==========================================================
   Metodis — WhatsApp tarzı ilk açılış: Karşılama + Telefon + SMS OTP
   1) Hoş geldiniz ekranı (dil seçimi + koşullar) + yeşil buton
   2) Telefon numarası ekranı (ülke kodu + numara) → İleri
   3) Firebase Phone Auth ile 6 haneli SMS kodu (60 sn süre, 3 SMS hakkı)
   4) Doğrulanamazsa eski kayıt formuna (e-posta/şifre) telefon dolu geçer
   ========================================================== */
(function () {
  "use strict";
  if (window.__p2pOnb) return;
  window.__p2pOnb = true;

  var K = { done: "p2p_onb_v1", phone: "p2p_onb_phone", tries: "p2p_onb_sms_attempts",
            verified: "p2p_phone_verified", fallback: "p2p_onb_fallback" };
  var OTP_TTL = 60000, MAX_SMS = 3, GRACE = 10000, FB_VER = "10.12.2";

  function g(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function s(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* QR eşleştirme / OAuth dönüşü / şifre sıfırlama akışlarını bölmeyelim */
  try {
    var q = location.search || "", hs = location.hash || "";
    if (/[?&](pair|code|token_hash|error_description|type=recovery)/.test(q + hs) || /access_token=/.test(hs)) return;
  } catch (e) {}

  function loggedIn() {
    try {
      if (localStorage.getItem("p2p_account")) return true;
      if (localStorage.getItem("p2p_profile_v2")) return true;
      for (var k in localStorage) {
        if (/^sb-.*-auth-token/.test(k)) {
          var v = localStorage.getItem(k);
          if (!v || v.length < 10) continue;
          try {
            var pv = JSON.parse(v);
            if (pv && pv.expires_at && (pv.expires_at * 1000) < (Date.now() + 5000)) continue; // suresi dolmus oturum kalintisi
          } catch (e1) {}
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  var L = {
    tr: {
      welcome: "Metodis Smart Chat'e Hoş Geldiniz",
      terms: "Gizlilik İlkelerimizi okuyun. Hizmet Koşullarımızı kabul etmek için \u201cKabul et ve devam et\u201d seçeneğine dokunun.",
      accept: "Kabul et ve devam et", phoneTitle: "Telefon numaranızı girin",
      phoneSub: "Metodis Smart Chat numaranızı doğrulamak için SMS gönderecek. Operatörünüz tarafından ücret uygulanabilir.",
      numPh: "Telefon numarası", next: "İleri", back: "Geri",
      badPhone: "Geçerli bir telefon numarası girin (ülke kodu + numara).", sending: "Kod gönderiliyor…",
      checking: "Kontrol ediliyor…", otpTitle: "Doğrulama kodunu girin",
      otpSub: "6 haneli kodu {phone} numarasına gönderdik.", otpPh: "______", verify: "Doğrula",
      resend: "Yeni kod gönder", left: "Kalan süre", expired: "Kodun süresi doldu.",
      tries: "3 SMS hakkı doldu. Kayıt formuna geçiliyor…", nofb: "SMS servisi şu an kullanılamıyor. Kayıt formuna geçiliyor…",
      sendFail: "Kod gönderilemedi.", waitSwitch: "Kod gelmediyse kayıt formuna geçiliyor…",
      fallbackToast: "Telefon doğrulanamadı. Kaydınızı kayıt formundan tamamlayabilirsiniz.",
      invalidCode: "Kod hatalı veya süresi dolmuş.", verified: "Telefon doğrulandı.",
      verifiedForm: "Telefon doğrulandı. Hesabınızı tamamlamak için kayıt formuna yönlendirildiniz.",
      ccTitle: "Ülke kodu", otpHint: "SMS ile gelen 6 haneli kod"
    },
    en: {
      welcome: "Welcome to Metodis Smart Chat",
      terms: "Read our Privacy Policy. Tap \u201cAccept and continue\u201d to accept our Terms of Service.",
      accept: "Accept and continue", phoneTitle: "Enter your phone number",
      phoneSub: "Metodis Smart Chat will send an SMS to verify your number. Your operator may charge you.",
      numPh: "Phone number", next: "Next", back: "Back",
      badPhone: "Enter a valid phone number (country code + number).", sending: "Sending code…",
      checking: "Checking…", otpTitle: "Enter verification code",
      otpSub: "We sent a 6-digit code to {phone}.", otpPh: "______", verify: "Verify",
      resend: "Send new code", left: "Time left", expired: "Code expired.",
      tries: "3 SMS attempts used. Opening registration form…", nofb: "SMS service is unavailable. Opening registration form…",
      sendFail: "Could not send code.", waitSwitch: "If the code did not arrive, opening registration form…",
      fallbackToast: "Phone could not be verified. You can finish registration below.",
      invalidCode: "Wrong or expired code.", verified: "Phone verified.",
      verifiedForm: "Phone verified. Complete your account in the registration form.",
      ccTitle: "Country code", otpHint: "6-digit code from SMS"
    },
    ru: {
      welcome: "Добро пожаловать в Metodis Smart Chat",
      terms: "Ознакомьтесь с Политикой конфиденциальности. Нажмите «Принять и продолжить», чтобы принять Условия использования.",
      accept: "Принять и продолжить", phoneTitle: "Введите номер телефона",
      phoneSub: "Metodis Smart Chat отправит SMS для подтверждения номера. Оператор может взимать плату.",
      numPh: "Номер телефона", next: "Далее", back: "Назад",
      badPhone: "Введите корректный номер (код страны + номер).", sending: "Отправка кода…",
      checking: "Проверка…", otpTitle: "Введите код подтверждения",
      otpSub: "Мы отправили 6-значный код на {phone}.", otpPh: "______", verify: "Проверить",
      resend: "Отправить код ещё раз", left: "Осталось", expired: "Срок действия кода истёк.",
      tries: "3 попытки SMS использованы. Переход к форме регистрации…", nofb: "SMS-сервис недоступен. Переход к форме регистрации…",
      sendFail: "Не удалось отправить код.", waitSwitch: "Код не пришёл — переход к форме регистрации…",
      fallbackToast: "Не удалось подтвердить телефон. Завершите регистрацию ниже.",
      invalidCode: "Неверный или просроченный код.", verified: "Телефон подтверждён.",
      verifiedForm: "Телефон подтверждён. Завершите регистрацию в форме.",
      ccTitle: "Код страны", otpHint: "6-значный код из SMS"
    },
    zh: {
      welcome: "欢迎使用 Metodis Smart Chat",
      terms: "请阅读隐私政策。点击“接受并继续”即表示接受服务条款。",
      accept: "接受并继续", phoneTitle: "输入您的电话号码",
      phoneSub: "Metodis Smart Chat 将发送短信验证您的号码。运营商可能会收取费用。",
      numPh: "电话号码", next: "下一步", back: "返回",
      badPhone: "请输入有效的电话号码（国家代码 + 号码）。", sending: "正在发送验证码…",
      checking: "正在检查…", otpTitle: "输入验证码",
      otpSub: "我们已向 {phone} 发送 6 位验证码。", otpPh: "______", verify: "验证",
      resend: "重新发送验证码", left: "剩余时间", expired: "验证码已过期。",
      tries: "3 次短信机会已用完，正在进入注册表单…", nofb: "短信服务不可用，正在进入注册表单…",
      sendFail: "无法发送验证码。", waitSwitch: "如未收到验证码，正在进入注册表单…",
      fallbackToast: "电话号码未验证。请在下方完成注册。",
      invalidCode: "验证码错误或已过期。", verified: "电话号码已验证。",
      verifiedForm: "电话号码已验证。请在注册表单中完成账户。",
      ccTitle: "国家代码", otpHint: "短信中的 6 位验证码"
    }
  };
  var LANG = String(g("p2p_lang", "tr") || "tr").slice(0, 2);
  if (!L[LANG]) LANG = "tr";
  function t(k) { return (L[LANG] && L[LANG][k]) || L.tr[k] || k; }

  var CSS = [
    "#waOnb{position:fixed;inset:0;z-index:99995;background:#0b1220;color:#e6edf7;display:flex;align-items:center;justify-content:center;padding:22px 18px;box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;overflow:auto}",
    "#waOnb .wa-scr{width:100%;max-width:420px;display:flex;flex-direction:column;align-items:center;text-align:center}",
    "#waOnb .hidden{display:none!important}",
    "#waOnb h1{font-size:23px;font-weight:700;margin:16px 0 10px;line-height:1.25}",
    "#waOnb p.sub{font-size:14px;line-height:1.55;color:#9fb2cc;margin:0 0 16px}",
    "#waOnb .wa-btn{width:100%;max-width:340px;padding:15px;border:0;border-radius:999px;background:#22c55e;color:#04130a;font-weight:700;font-size:16px;cursor:pointer;margin-top:6px}",
    "#waOnb .wa-btn:disabled{background:#1b2a3f;color:#5b6d86;cursor:default}",
    "#waOnb .wa-ghost{background:transparent;border:1px solid #2b3b57;color:#cfe0f5;border-radius:999px;padding:11px;width:100%;max-width:340px;font-size:14px;cursor:pointer;margin-top:8px}",
    "#waOnb .wa-select,#waOnb .wa-input{width:100%;box-sizing:border-box;padding:13px 12px;border-radius:12px;border:1px solid #2b3b57;background:#0e1626;color:#e6edf7;font-size:16px;outline:none}",
    "#waOnb .wa-select:focus,#waOnb .wa-input:focus{border-color:#22c55e}",
    "#waOnb .wa-row{display:flex;gap:8px;width:100%;max-width:340px}",
    "#waOnb .wa-cc{width:96px;flex:0 0 96px;text-align:center}",
    "#waOnb .wa-err{color:#f87171;font-size:13px;min-height:18px;margin:8px 0 0}",
    "#waOnb .wa-hint{color:#8fa3bf;font-size:12px;margin:8px 0 0}",
    "#waOnb .wa-otp{letter-spacing:10px;text-align:center;font-size:24px;font-weight:700}",
    "#waOnb .wa-timer{font-size:13px;color:#9fb2cc;margin:10px 0 0;min-height:18px}",
    "#waOnb .wa-art{width:200px;height:180px;display:flex;align-items:center;justify-content:center}",
    "#waOnb .wa-lang-row{display:flex;align-items:center;justify-content:center;gap:8px;margin:4px 0 14px;width:100%;max-width:340px}",
    "#waOnb .wa-lang-lbl{position:absolute;left:-9999px}",
    "#waOnb .wa-selwrap{position:relative;width:100%;max-width:340px}",
    "#waOnb select.wa-select{cursor:pointer;padding-right:34px}",
    "#waOnb .wa-fld{width:100%;max-width:340px;margin:0 0 10px}",
    "#waOnb .wa-fld span{display:block;text-align:left;font-size:12px;color:#8fa3bf;margin:0 0 5px 4px}",
    "#waOnb .wa-brand{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#22c55e;margin:14px 0 0;font-weight:700}"
  ].join("");

  var ART =
    '<svg viewBox="0 0 200 180" width="200" height="180" aria-hidden="true">' +
      '<rect x="30" y="34" width="96" height="70" rx="18" fill="#131c2e" stroke="#22c55e" stroke-width="3"/>' +
      '<path d="M52 104 l6 20 l20 -20" fill="#131c2e" stroke="#22c55e" stroke-width="3" stroke-linejoin="round"/>' +
      '<rect x="48" y="54" width="60" height="6" rx="3" fill="#3b5d86"/><rect x="48" y="70" width="42" height="6" rx="3" fill="#3b5d86"/>' +
      '<circle cx="146" cy="58" r="30" fill="#22c55e" opacity=".16" stroke="#22c55e" stroke-width="3"/>' +
      '<path d="M132 58 q0 -14 14 -14 q14 0 14 14 q0 10 -10 16 l1 -10 q-9 2 -12 -6 z" fill="#22c55e"/>' +
      '<rect x="112" y="112" width="54" height="44" rx="10" fill="#131c2e" stroke="#22c55e" stroke-width="3"/>' +
      '<path d="M126 124 v-6 a13 13 0 0 1 26 0 v6" fill="none" stroke="#22c55e" stroke-width="3"/>' +
      '<circle cx="139" cy="136" r="5" fill="#22c55e"/><rect x="137" y="139" width="4" height="10" rx="2" fill="#22c55e"/>' +
      '<path d="M40 150 q16 14 34 4" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  var COUNTRIES = [
    ["Türkiye","+90"],["United States","+1"],["United Kingdom","+44"],["Deutschland","+49"],["France","+33"],
    ["Nederland","+31"],["Österreich","+43"],["Россия","+7"],["Azərbaycan","+994"],["Україна","+380"],
    ["България","+359"],["Ελλάδα","+30"],["Italia","+39"],["España","+34"],["السعودية","+966"],
    ["الإمارات","+971"],["العراق","+964"],["ایران","+98"],["Gürcistan","+995"],["Özbekistan","+998"],
    ["Pakistan","+92"],["Hindistan","+91"],["Indonesia","+62"]
  ];

  function html() {
    var opts = "";
    for (var i = 0; i < COUNTRIES.length; i++) {
      opts += '<option value="' + COUNTRIES[i][1] + '"' + (COUNTRIES[i][1] === "+90" ? " selected" : "") + '>' + COUNTRIES[i][0] + " (" + COUNTRIES[i][1] + ")</option>";
    }
    var langs = [["tr","Türkçe"],["en","English"],["ru","Русский"],["zh","中文"]];
    var lopt = "";
    for (var j = 0; j < langs.length; j++) lopt += '<option value="' + langs[j][0] + '"' + (langs[j][0] === LANG ? " selected" : "") + '>' + langs[j][1] + "</option>";
    return (
      '<div class="wa-scr" id="waS1">' +
        '<div class="wa-art">' + ART + '</div>' +
        '<div class="wa-brand">Metodis Smart Chat</div>' +
        '<h1 data-t="welcome"></h1>' +
        '<p class="sub" data-t="terms"></p>' +
        '<div class="wa-selwrap"><select class="wa-select" id="waLang" aria-label="Language">' + lopt + '</select></div>' +
        '<button class="wa-btn" id="waAccept" data-t="accept" type="button"></button>' +
      '</div>' +
      '<div class="wa-scr hidden" id="waS2">' +
        '<h1 data-t="phoneTitle"></h1>' +
        '<p class="sub" data-t="phoneSub"></p>' +
        '<div class="wa-fld"><span data-t="ccTitle"></span><select class="wa-select" id="waCountry" aria-label="Country">' + opts + '</select></div>' +
        '<div class="wa-row">' +
          '<input class="wa-input wa-cc" id="waCC" value="+90" readonly inputmode="tel" aria-label="Country code">' +
          '<input class="wa-input" id="waPhone" maxlength="18" inputmode="tel" autocomplete="tel-national" data-tp="numPh">' +
        '</div>' +
        '<p class="wa-err" id="waErr2"></p>' +
        '<button class="wa-btn" id="waNext" type="button" data-t="next"></button>' +
        '<div id="waRecaptcha"></div>' +
        '<button class="wa-ghost" id="waBack1" type="button" data-t="back"></button>' +
      '</div>' +
      '<div class="wa-scr hidden" id="waS3">' +
        '<h1 data-t="otpTitle"></h1>' +
        '<p class="sub" id="waOtpSub"></p>' +
        '<div class="wa-fld"><span data-t="otpHint"></span><input class="wa-input wa-otp" id="waCode" maxlength="6" inputmode="numeric" autocomplete="one-time-code" data-tp="otpPh"></div>' +
        '<p class="wa-err" id="waErr3"></p>' +
        '<p class="wa-timer" id="waTimer"></p>' +
        '<button class="wa-btn" id="waVerify" type="button" data-t="verify"></button>' +
        '<button class="wa-ghost hidden" id="waResend" type="button" data-t="resend"></button>' +
        '<p class="wa-hint hidden" id="waGraceHint"></p>' +
        '<button class="wa-ghost" id="waBack2" type="button" data-t="back"></button>' +
      '</div>'
    );
  }

  var CUR = "", CR = null, timers = [], fbCache = null, built = false;

  function clearTimers() { timers.forEach(function (x) { clearTimeout(x); clearInterval(x); }); timers = []; }
  function $(id) { return document.getElementById(id); }
  function show(n) {
    ["waS1", "waS2", "waS3"].forEach(function (id, i) { var e = $(id); if (e) e.classList.toggle("hidden", i + 1 !== n); });
  }
  function applyTexts() {
    var els = document.querySelectorAll("#waOnb [data-t]");
    for (var i = 0; i < els.length; i++) els[i].textContent = t(els[i].getAttribute("data-t"));
    var phs = document.querySelectorAll("#waOnb [data-tp]");
    for (var j = 0; j < phs.length; j++) phs[j].setAttribute("placeholder", t(phs[j].getAttribute("data-tp")));
    var sel = $("waLang"); if (sel) sel.value = LANG;
  }
  function setErr(id, msg) { var e = $(id); if (e) e.textContent = msg || ""; }

  function close() { var d = $("waOnb"); if (d) d.parentNode && d.parentNode.removeChild(d); built = false; }
  function open() { if (!$("waOnb")) document.body.appendChild(builtEl); }

  var builtEl = null;
  function build() {
    if (built) return;
    if (!$("waOnbCss")) { var c = document.createElement("style"); c.id = "waOnbCss"; c.textContent = CSS; document.head.appendChild(c); }
    builtEl = document.createElement("div"); builtEl.id = "waOnb"; builtEl.innerHTML = html();
    document.body.appendChild(builtEl);
    built = true;

    $("waAccept").onclick = function () { s("p2p_onb_terms", "1"); show(2); try { $("waPhone").focus(); } catch (e) {} };
    $("waBack1").onclick = function () { show(1); };
    $("waCountry").onchange = function () { var v = this.value; $("waCC").value = v; setErr("waErr2", ""); };
    $("waPhone").addEventListener("input", function () {
      var clean = String(this.value || "").replace(/[^\d\s]/g, "");
      if (clean !== this.value) this.value = clean;
      setErr("waErr2", "");
    });
    $("waPhone").addEventListener("keydown", function (e) { if (e.key === "Enter") next(); });
    $("waNext").onclick = next;
    $("waLang").onchange = function () {
      LANG = this.value; if (!L[LANG]) LANG = "tr";
      try { localStorage.setItem("p2p_lang", LANG); } catch (e) {}
      s("p2p_onb_lang", LANG);
      applyTexts();
      var sub = $("waOtpSub"); if (sub && CUR) sub.textContent = t("otpSub").replace("{phone}", CUR);
    };
    $("waBack2").onclick = function () {
      clearTimers();
      var b = $("waNext"); if (b) { b.disabled = false; b.textContent = t("next"); }
      show(2);
    };
    $("waCode").addEventListener("input", function () {
      var c = String(this.value || "").replace(/\D/g, "").slice(0, 6);
      if (c !== this.value) this.value = c;
      setErr("waErr3", "");
      if (c.length === 6) verify();
    });
    $("waVerify").onclick = verify;
    applyTexts();
  }

  function e164() {
    var cc = String(($("waCC") || {}).value || "+90").replace(/[^\d]/g, "");
    var n = String(($("waPhone") || {}).value || "").replace(/\D/g, "").replace(/^0+/, "");
    return "+" + cc + n;
  }
  function validFull(p) {
    try { if (window.P2PPhone && window.P2PPhone.validPhone) return window.P2PPhone.validPhone(p); } catch (e) {}
    return /^\+[1-9]\d{7,14}$/.test(p);
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error("script_yuklenemedi")); };
      document.head.appendChild(s);
    });
  }

  async function fbLoad() {
    if (fbCache) return fbCache;
    var cfg = (window.P2P_CONFIG || {}).firebase;
    if (!cfg || !cfg.apiKey || !cfg.authDomain) throw new Error("firebase_yok");
    var baseUrl = "https://www.gstatic.com/firebasejs/" + FB_VER + "/";
    try {
      var appMod = await import(baseUrl + "firebase-app.js");
      var authMod = await import(baseUrl + "firebase-auth.js");
      var app = (appMod.getApps && appMod.getApps().length) ? appMod.getApp() : appMod.initializeApp(cfg);
      var auth = authMod.getAuth(app);
      try { auth.useDeviceLanguage(); } catch (e) {}
      fbCache = { mode: "mod", app: app, auth: auth, mod: authMod };
      return fbCache;
    } catch (e1) {
      try {
        if (!window.firebase || !window.firebase.auth) {
          if (!window.firebase) await loadScript(baseUrl + "firebase-app-compat.js");
          if (!window.firebase.auth) await loadScript(baseUrl + "firebase-auth-compat.js");
        }
        var fapp = (window.firebase.apps && window.firebase.apps.length) ? window.firebase.app() : window.firebase.initializeApp(cfg);
        var fauth = window.firebase.auth(fapp);
        try { fauth.useDeviceLanguage(); } catch (e2) {}
        fbCache = { mode: "compat", app: fapp, auth: fauth, fb: window.firebase };
        return fbCache;
      } catch (e3) {
        throw new Error("firebase_yuklenemedi: " + ((e3 && e3.message) || e3));
      }
    }
  }

  function next() {
    var p = e164();
    if (!validFull(p)) { setErr("waErr2", t("badPhone")); return; }
    setErr("waErr2", "");
    if (g(K.phone, "") !== p) s(K.tries, "0");
    CUR = p;
    s(K.phone, p);
    saveProfilePhone(p);
    var b = $("waNext"); if (b) { b.disabled = true; b.textContent = t("sending"); }
    sendOtp(p);
  }

  async function sendOtp(phone) {
    var tries = parseInt(g(K.tries, "0"), 10) || 0;
    if (tries >= MAX_SMS) { fallback(t("tries")); return; }
    s(K.tries, String(tries + 1));
    var fb;
    try { fb = await fbLoad(); }
    catch (e) {
      var msg0 = ((e && e.message) || String(e));
      setErr("waErr2", t("nofb") + " (" + msg0 + ")");
      if (tries + 1 >= MAX_SMS) { fallback(t("nofb")); return; }
      var b0 = $("waNext"); if (b0) { b0.disabled = false; b0.textContent = t("next") + " (" + (MAX_SMS - tries - 1) + ")"; }
      return;
    }
    try {
      if (window.__recap) { try { window.__recap.clear(); } catch (e0) {} window.__recap = null; }
      var box = $("waRecaptcha");
      var conf;
      if (fb.mode === "compat") {
        window.__recap = new fb.fb.auth.RecaptchaVerifier(box, { size: "invisible" });
        conf = await fb.auth.signInWithPhoneNumber(phone, window.__recap);
      } else {
        window.__recap = new fb.mod.RecaptchaVerifier(fb.auth, box, { size: "invisible" });
        conf = await fb.mod.signInWithPhoneNumber(fb.auth, phone, window.__recap);
      }
      CR = conf;
      showOtp(phone);
    } catch (e) {
      var code = (e && e.code) || "";
      var detail = ((e && e.message) || code || String(e));
      setErr("waErr2", t("sendFail") + " (" + (code || detail) + ")");
      if (tries + 1 >= MAX_SMS) { fallback(t("tries")); return; }
      var b = $("waNext"); if (b) { b.disabled = false; b.textContent = t("next") + " (" + (MAX_SMS - tries - 1) + ")"; }
    }
  }

  function showOtp(phone) {
    clearTimers();
    show(3);
    $("waOtpSub").textContent = t("otpSub").replace("{phone}", phone);
    var ce = $("waCode"); ce.value = ""; setTimeout(function () { try { ce.focus(); } catch (e) {} }, 150);
    setErr("waErr3", "");
    var r = $("waResend"); r.classList.add("hidden"); r.disabled = false; r.textContent = t("resend");
    var h = $("waGraceHint"); h.classList.add("hidden"); h.textContent = "";
    var v = $("waVerify"); v.disabled = false; v.textContent = t("verify");
    startTtl(phone);
  }

  function startTtl(phone) {
    var end = Date.now() + OTP_TTL, tm = $("waTimer");
    function paint() {
      var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      tm.textContent = t("left") + ": " + left + " sn";
      if (left <= 0) { clearInterval(iv); onExpire(phone); }
    }
    var iv = setInterval(paint, 250); timers.push(iv); paint();
  }

  function onExpire(phone) {
    $("waTimer").textContent = t("expired");
    var tries = parseInt(g(K.tries, "0"), 10) || 0;
    if (tries >= MAX_SMS) { fallback(t("tries")); return; }
    var r = $("waResend");
    r.classList.remove("hidden");
    r.textContent = t("resend") + " (" + (MAX_SMS - tries) + ")";
    r.onclick = function () {
      r.disabled = true; r.textContent = t("sending");
      clearTimers();
      sendOtp(phone);
    };
    var h = $("waGraceHint"); h.classList.remove("hidden"); h.textContent = "Kalan SMS hakkı: " + (MAX_SMS - tries);
  }

  function verify() {
    var code = String(($("waCode") || {}).value || "").replace(/\D/g, "");
    if (code.length < 6 || !CR) { setErr("waErr3", t("invalidCode")); return; }
    var b = $("waVerify"); b.disabled = true; b.textContent = t("checking");
    CR.confirm(code).then(function (cred) {
      clearTimers();
      completeLogin(CUR, cred && cred.user);
    }).catch(function (e) {
      var c = (e && e.code) || "";
      setErr("waErr3", (c === "auth/code-expired" ? t("expired") : (t("invalidCode") + " " + ((e && e.message) || c))));
      b.disabled = false; b.textContent = t("verify");
    });
  }

  async function completeLogin(phone, user) {
    s(K.verified, JSON.stringify({ phone: phone, at: Date.now() }));
    s(K.done, "1");
    saveProfilePhone(phone);
    try {
      var idToken = (user && user.getIdToken) ? await user.getIdToken() : "";
      var cfg = window.P2P_CONFIG || {};
      if (idToken && cfg.url && window.P2PCloud && window.P2PCloud.client) {
        var url = String(cfg.url).replace(/\/+$/, "") + "/functions/v1/phone-auth";
        var r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "apikey": cfg.anonKey || "", "Authorization": "Bearer " + (cfg.anonKey || "") },
          body: JSON.stringify({ idToken: idToken, phone: phone })
        });
        var d = null; try { d = await r.json(); } catch (e1) {}
        if (r.ok && d && d.token_hash) {
          var sb = window.P2PCloud.client();
          var res = await sb.auth.verifyOtp({ token_hash: d.token_hash, type: "magiclink" });
          if (res && !res.error) {
            close();
            try { if (window.toast) window.toast(t("verified"), "ok"); } catch (e2) {}
            setTimeout(function () { location.reload(); }, 500);
            return;
          }
        }
      }
    } catch (e3) {}
    fallback(t("verifiedForm"));
  }

  function saveProfilePhone(phone) {
    try { if (window.__p2pNormPhone && phone) phone = window.__p2pNormPhone(phone); } catch (e0) {}
    try {
      var raw = localStorage.getItem("p2p_profile_v2");
      if (!raw) return;
      var p = JSON.parse(raw);
      if (p && typeof p === "object") {
        if (!p.phone) p.phone = phone;
        if (!p.lang) p.lang = LANG;
        localStorage.setItem("p2p_profile_v2", JSON.stringify(p));
      }
    } catch (e) {}
    try { localStorage.setItem("p2p_onb_lang", LANG); } catch (e) {}
  }

  function fallback(reason) {
    clearTimers();
    try {
      s(K.done, "1");
      s(K.fallback, "1");
      s("p2p_lang", LANG);
    } catch (e) {}
    close();
    try { if (window.toast && reason) window.toast(reason, "warn"); } catch (e) {}
    // SMS basarisiz: eski/suresi dolmus Supabase oturum kalintisini temizle (completePane'e dusmeyi onler)
    try { Object.keys(localStorage).forEach(function (k) { if (/^sb-.*-auth-token/.test(k)) { try { var _tv = JSON.parse(localStorage.getItem(k) || "null"); if (!_tv || !_tv.expires_at || (_tv.expires_at * 1000) < (Date.now() + 5000)) localStorage.removeItem(k); } catch (e1) { localStorage.removeItem(k); } } }); } catch (e1) {}
    var _smsP = CUR || g(K.phone, ""); var _devP = ""; try { var _vv = JSON.parse(g(K.verified, "null")); if (_vv && _vv.phone) _devP = _vv.phone; } catch (e) {} openOldAuth(_devP || _smsP);
  }

  function openOldAuth(phone) {
    var n = 0, done = false;
    function fill() {
      try {
        var _emL = ""; try { _emL = localStorage.getItem("p2p_last_email") || ""; } catch (e) {}
        if (typeof window.__p2pShowPwd === "function") window.__p2pShowPwd(!!_emL);
        try { ["providerPane","emailPane","tgPane","forgotPane","newPassPane","completePane","phonePane","telPane","smsPane","regConfirmPane"].forEach(function (id) { var el = $(id); if (el) el.classList.add("hidden"); }); var _pw = $("pwdPane"); if (_pw) _pw.classList.remove("hidden"); } catch (e0) {}
        ["pwdPhone", "cpPhone", "regPhone", "onboardPhone"].forEach(function (id) {
          var el = $(id);
          if (el) { if (phone && id !== "onboardPhone") { el.value = phone; el.readOnly = true; } if (id === "cpPhone") el.readOnly = true; }
        });
        var em = $("pwdEmail"); if (em) { try { em.focus(); } catch (e) {} }
      } catch (e) {}
    }
    var iv = setInterval(function () {
      if (done) return;
      var ov = $("authOverlay");
      if (ov && !ov.classList.contains("hidden")) { done = true; clearInterval(iv); fill(); return; }
      if (ov && ov.classList.contains("hidden")) { done = true; clearInterval(iv); ov.classList.remove("hidden"); fill(); return; }
      if (++n > 60) {
        done = true; clearInterval(iv);
        if (loggedIn()) return;
        if (g("p2p_onb_reloaded", "") !== "1") { s("p2p_onb_reloaded", "1"); location.reload(); }
      }
    }, 250);
  }

  function watchStoredPhone() {
    var v = null; try { v = JSON.parse(g(K.verified, "null")); } catch (e) {}
    if (!v || !v.phone) return;
    try { if (CUR || g(K.phone, "")) return; } catch (e0) {}
    saveProfilePhone(v.phone);
    var n = 0;
    var iv = setInterval(function () {
      var el = $("cpPhone"); if (el && !el.value) { el.value = v.phone; el.readOnly = true; }
      var pe = $("pwdPhone"); if (pe && !pe.value) { pe.value = v.phone; }
      if (++n > 40) clearInterval(iv);
    }, 400);
  }

  /* Kaydi olan kisi (once e-posta ile giris yapmis): SMS/profil ekrani yerine
     dogrudan e-posta + sifre giris paneline gelir. */
  function openLoginEmail() {
    s(K.done, "1");
    var n = 0;
    var iv = setInterval(function () {
      var ov = $("authOverlay");
      var fn = window.__p2pShowPwd;
      if (ov && typeof fn === "function") {
        clearInterval(iv);
        try { ov.classList.remove("hidden"); fn(true); } catch (e0) {}
        var em = ""; try { em = localStorage.getItem("p2p_last_email") || ""; } catch (e1) {}
        var pe = $("pwdEmail"); if (pe && em && !pe.value) pe.value = em;
        var pw = $("pwdPass"); if (pw) { try { pw.focus(); } catch (e2) {} }
        return;
      }
      if (++n > 60) { clearInterval(iv); if (typeof fallback === "function") fallback(""); }
    }, 250);
  }

  function init() {
    /* Giriş Modları: SMS (telefon) kapalıysa doğrudan e-posta/şifre formuna geç */
    setTimeout(function () {
      try {
        if (!document.getElementById("waOnb")) return;
        if (typeof window.__p2pLoginModes !== "function") return;
        window.__p2pLoginModes(true).then(function (m) {
          if (m && m.phone === false && typeof fallback === "function") fallback("sms_kapali");
        }).catch(function () {});
      } catch (e) {}
    }, 500);
    if (loggedIn()) { watchStoredPhone(); return; }
    var _em0 = ""; try { _em0 = localStorage.getItem("p2p_last_email") || ""; } catch (e) {}
    if (_em0 && g(K.done, "") === "1") { openLoginEmail(); return; }
    if (g(K.done, "") === "1") { watchStoredPhone(); return; }
    build();
    show(1);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.P2POnboard = {
    lang: function () { return LANG; },
    setLang: function (l) { if (L[l]) { LANG = l; try { localStorage.setItem("p2p_lang", l); } catch (e) {} if (built) applyTexts(); } },
    open: function () { build(); open(); show(1); },
    close: close,
    verifiedPhone: function () { try { return (JSON.parse(g(K.verified, "null")) || {}).phone || ""; } catch (e) { return ""; } }
  };
})();
