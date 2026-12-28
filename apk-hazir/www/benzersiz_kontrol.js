/* Metodis Chat - t45
   Ayni e-posta / ayni telefon ile ikinci hesap engeli + uyari popup'i.
   Sunucu: supabase_contact_unique.sql -> public.p2p_contact_taken(p_email, p_phone) */
(function () {
  if (window.P2PContactTaken) return;

  function popup(field) {
    try {
      var old = document.getElementById("ctPopup"); if (old) old.remove();
      var msg = field === "phone"
        ? "Bu telefon numaras\u0131 ile zaten bir kullan\u0131c\u0131 mevcut. L\u00fctfen ba\u015fka bir telefon numaras\u0131 girin veya zaten kay\u0131tl\u0131 olan hesab\u0131n\u0131za giri\u015f yap\u0131n."
        : "Bu e-posta adresi ile zaten bir kullan\u0131c\u0131 mevcut. L\u00fctfen ba\u015fka bir e-posta girin veya zaten kay\u0131tl\u0131 olan hesab\u0131n\u0131za giri\u015f yap\u0131n.";
      var w = document.createElement("div");
      w.id = "ctPopup";
      w.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:18px;font-family:system-ui,-apple-system,sans-serif";
      w.innerHTML = '<div style="max-width:360px;width:100%;background:#131c2e;color:#e6edf7;border:1px solid #2b3b57;border-radius:14px;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.55)">' +
        '<div style="font-weight:700;font-size:16px;margin-bottom:8px">Kullan\u0131c\u0131 zaten kay\u0131tl\u0131</div>' +
        '<div style="font-size:14px;line-height:1.5;margin-bottom:16px">' + msg + '</div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">' +
        '<button id="ctOk" style="padding:10px 14px;border-radius:10px;border:1px solid #2b3b57;background:transparent;color:#e6edf7;cursor:pointer">Tamam</button>' +
        '<button id="ctLogin" style="padding:10px 14px;border-radius:10px;border:0;background:#2563eb;color:#fff;font-weight:600;cursor:pointer">Kay\u0131tl\u0131 hesaba giri\u015f yap</button>' +
        '</div></div>';
      document.body.appendChild(w);
      var ok = w.querySelector("#ctOk"), lg = w.querySelector("#ctLogin");
      if (ok) ok.onclick = function () { try { w.remove(); } catch (e) {} };
      if (lg) lg.onclick = function () {
        try { w.remove(); } catch (e) {}
        try { window.__p2pPwdPinned = Date.now(); if (typeof window.__p2pShowPwd === "function") { window.__p2pShowPwd("login"); return; } } catch (e) {}
        try {
          var a = document.getElementById("authOverlay"); if (a) { a.classList.remove("hidden"); a.style.display = ""; }
          var t = document.querySelector('[data-pwd="login"], #pwdTabLogin, #pwdGo'); if (t) t.click();
        } catch (e) {}
      };
    } catch (e) {}
  }

  async function check(email, phone) {
    try {
      var C = window.P2PCloud;
      if (!C || !C.configured || !C.configured()) return null;
      var cl = C.client();
      if (!cl || !cl.rpc) return null;
      var r = await cl.rpc("p2p_contact_taken", { p_email: email || null, p_phone: phone || null });
      var d = r && r.data;
      if (d && typeof d === "string") { try { d = JSON.parse(d); } catch (e) {} }
      if (!d) return null;
      return { taken: !!d.taken, field: d.field || (email ? "email" : "phone") };
    } catch (e) { return null; }
  }

  window.P2PContactTaken = { check: check, popup: popup };

  /* Kayit (auth.signUp) cagrisini sarmala: ayni e-posta varsa kayit acilmaz, popup cikar */
  function wrapClient(c) {
    if (!c || c.__ctWrapped) return c;
    try {
      c.__ctWrapped = true;
      var au = c.auth;
      if (au && typeof au.signUp === "function" && !au.__ctSignUp) {
        var orig = au.signUp.bind(au);
        au.__ctSignUp = true;
        try {
          au.signUp = async function (cred) {
            try {
              var em = cred && cred.email ? String(cred.email).trim().toLowerCase() : "";
              if (em) {
                var r = await c.rpc("p2p_contact_taken", { p_email: em, p_phone: (cred && cred.phone) || null });
                var d = r && r.data; if (d && typeof d === "string") { try { d = JSON.parse(d); } catch (e) {} }
                if (d && d.taken) { popup(d.field || "email"); return { data: { user: null, session: null }, error: { message: "Kullanici zaten kayitli", code: "contact_taken" } }; }
              }
            } catch (e) {}
            return orig(cred);
          };
        } catch (e) {}
      }
    } catch (e) {}
    return c;
  }
  function hookCloud() {
    try {
      var C = window.P2PCloud;
      if (!C || C.__ctHooked || typeof C.client !== "function") return false;
      var oc = C.client.bind(C);
      C.client = function () { return wrapClient(oc()); };
      C.__ctHooked = true;
      try { wrapClient(oc()); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }
  if (!hookCloud()) { var n = 0; var iv = setInterval(function () { if (hookCloud() || ++n > 60) clearInterval(iv); }, 250); }
})();
