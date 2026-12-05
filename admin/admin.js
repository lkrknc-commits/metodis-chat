/* Metodis B2B Chat — Yönetim paneli (tek dosya, derleme yok) */
(function () {
  "use strict";
  var CFG = window.P2P_CONFIG || {};
  var sb = null, me = null, settings = {}, users = [];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  var tmr = null;
  function toast(msg, bad) {
    var t = $("toast"); if (!t) return;
    t.textContent = msg; t.className = "toast" + (bad ? " bad" : "");
    if (tmr) clearTimeout(tmr);
    tmr = setTimeout(function () { t.classList.add("hidden"); }, 3200);
  }
  function show(id) {
    $("loginView").classList.toggle("hidden", id !== "login");
    $("adminView").classList.toggle("hidden", id !== "admin");
  }
  function missingSchema(e) {
    var m = String((e && (e.message || e.code)) || e || "");
    return /PGRST205|42P01|does not exist|schema cache|relation/i.test(m);
  }
  function fail(e) {
    if (missingSchema(e)) {
      toast("Veritabanı hazır değil: önce supabase_admin.sql dosyasını çalıştırın.", true);
    } else {
      toast("Hata: " + String((e && (e.message || e.details)) || e), true);
    }
  }

  /* ---------------- oturum ---------------- */
  async function boot() {
    if (!window.supabase || !CFG.url) { toast("Supabase yüklenemedi", true); return; }
    sb = window.supabase.createClient(CFG.url, CFG.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    var s = await sb.auth.getSession();
    if (s && s.data && s.data.session) { await enter(s.data.session.user); }
    else show("login");
  }

  async function enter(user) {
    if (!user) { show("login"); return; }
    var r = await sb.from("profiles").select("id,username,role,status").eq("id", user.id).maybeSingle();
    if (r.error) { fail(r.error); await sb.auth.signOut(); show("login"); return; }
    if (!r.data || r.data.role !== "admin") {
      $("lgErr").textContent = "Bu panel yalnızca admin hesaplarına açıktır. (" + (user.email || "") + ")";
      $("lgErr").classList.remove("hidden");
      await sb.auth.signOut();
      show("login");
      return;
    }
    me = user;
    $("whoMail").textContent = user.email || "";
    show("admin");
    await loadAll();
    ensureReportsTab();
    ensureComplaintsTab();
    ensureAddUserBtn();
    ensureAppBtn();
    if (window.__admTimer) clearInterval(window.__admTimer);
    window.__admTimer = setInterval(function () {
      if (document.getElementById("adminView").classList.contains("hidden")) return;
      loadUsers(); loadReports(true); loadReports(false);
    }, 7000);
  }

  $("lgGo").onclick = async function () {
    $("lgErr").classList.add("hidden");
    var mail = ($("lgMail").value || "").trim();
    var pass = $("lgPass").value || "";
    if (!mail || pass.length < 6) { $("lgErr").textContent = "E-posta ve şifre gerekli."; $("lgErr").classList.remove("hidden"); return; }
    var b = $("lgGo"); b.disabled = true; b.textContent = "Giriş…";
    var r = await sb.auth.signInWithPassword({ email: mail, password: pass });
    b.disabled = false; b.textContent = "Giriş Yap";
    if (r.error) { $("lgErr").textContent = "Giriş başarısız: " + r.error.message; $("lgErr").classList.remove("hidden"); return; }
    await enter(r.data.user);
  };
  $("lgPass").addEventListener("keydown", function (e) { if (e.key === "Enter") $("lgGo").click(); });
  $("lgOut").onclick = async function () { await sb.auth.signOut(); me = null; show("login"); };

  /* ---------------- sekmeler ---------------- */
  document.querySelectorAll(".tab").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
      ["users", "notify", "version", "settings"].forEach(function (k) {
        $("pane-" + k).classList.toggle("hidden", k !== b.dataset.tab);
      });
      if (b.dataset.tab === "settings") fillSettings();
    };
  });

  /* ---------------- yükleme ---------------- */
  async function loadAll() {
    await Promise.all([loadUsers(), loadSettings(), loadVersions(), loadNotices(), loadInvites()]);
  }

  async function loadUsers() {
    var st = await sb.rpc("admin_stats");
    if (st.error) { fail(st.error); return; }
    var d = st.data || {};
    $("stats").innerHTML =
      '<div class="stat"><b>' + (d.total || 0) + '</b><span>toplam</span></div>' +
      '<div class="stat warn"><b>' + (d.pending || 0) + '</b><span>onay bekliyor</span></div>' +
      '<div class="stat ok"><b>' + (d.approved || 0) + '</b><span>onaylı</span></div>' +
      '<div class="stat"><b>' + (d.online || 0) + '</b><span>çevrimiçi</span></div>';
    var r = await sb.rpc("admin_list_users");
    var srvErr = r.error ? errText(r.error) : "";
    users = (!r.error && r.data && r.data.length) ? r.data : [];
    if (r.error || (!users.length && (d.total || 0) > 0)) {
      var fb = await sb.from("profiles")
        .select("id,username,full_name,status,role,is_online,last_seen,created_at")
        .order("created_at", { ascending: false }).limit(500);
      if (!fb.error && fb.data && fb.data.length) {
        users = fb.data;
        note("YEDEK YOL: liste profiles tablosundan okundu, e-posta bos. Sunucu hatasi -> " + (srvErr || "bos sonuc dondu"));
      } else {
        note("Kullanıcı listesi alınamadı. RPC hatasi -> " + (srvErr || "yok") + " || tablo hatasi -> " + errText(fb.error));
        users = [];
      }
    } else { note(""); }
    drawUsers();
  }

  function errText(e) {
    if (!e) return "";
    var parts = [];
    ["message", "details", "hint", "code"].forEach(function (k) {
      if (e[k]) parts.push(k + ": " + e[k]);
    });
    return parts.join(" | ") || String(e);
  }

  function note(msg) {
    var n = $("uNote");
    if (!n) {
      n = document.createElement("div");
      n.id = "uNote";
      n.style.cssText = "margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.35);color:#ffd48a;font-size:12.5px;line-height:1.5";
      var t = $("uTable");
      if (t && t.parentNode) t.parentNode.insertBefore(n, t);
    }
    if (msg) { n.textContent = msg; n.style.display = "block"; }
    else { n.textContent = ""; n.style.display = "none"; }
  }

  async function setStatus(id, st) {
    var r = await sb.rpc("admin_set_status", { p_id: id, p_status: st });
    if (!r.error) return;
    var fb = await sb.from("profiles").update({ status: st }).eq("id", id);
    if (fb.error) throw r.error;
  }
  async function setRole(id, ro) {
    var r = await sb.rpc("admin_set_role", { p_id: id, p_role: ro });
    if (!r.error) return;
    var fb = await sb.from("profiles").update({ role: ro }).eq("id", id);
    if (fb.error) throw r.error;
  }

  function hiddenIds() {
    try { return JSON.parse(localStorage.getItem("adm_hidden_users") || "[]"); } catch (e) { return []; }
  }
  function markDeleted(id) {
    var h = hiddenIds(); if (h.indexOf(String(id)) < 0) h.push(String(id));
    try { localStorage.setItem("adm_hidden_users", JSON.stringify(h)); } catch (e) {}
  }

  function drawUsers() {
    var q = ($("uSearch").value || "").toLowerCase().trim();
    var hid = hiddenIds();
    var rows = users.filter(function (u) {
      if (u.status === "deleted" || hid.indexOf(String(u.id)) >= 0) return false;
      if (!q) return true;
      return [u.username, u.email, u.full_name].some(function (v) { return String(v || "").toLowerCase().indexOf(q) >= 0; });
    });
    var tb = $("uTable").querySelector("tbody");
    if (!rows.length) { tb.innerHTML = '<tr><td colspan="5" class="empty">Kayıt yok</td></tr>'; return; }
    tb.innerHTML = rows.map(function (u) {
      var st = u.status === "approved" ? '<span class="pill ok">onaylı</span>'
        : u.status === "rejected" ? '<span class="pill bad">reddedildi</span>'
          : '<span class="pill warn">bekliyor</span>';
      var role = u.role === "admin" ? '<span class="pill admin">admin</span>' : '<span class="pill">user</span>';
      var acts = '';
      if (u.status !== "approved") acts += '<button class="btn xs ok" data-act="approve" data-id="' + u.id + '">Onayla</button>';
      if (u.status !== "rejected") acts += '<button class="btn xs bad" data-act="reject" data-id="' + u.id + '">Reddet</button>';
      if (u.email && u.status !== "deleted") acts += '<button class="btn xs" data-act="confirm" data-mail="' + esc(u.email) + '" title="E-posta onayini tamamla">✔ Mail</button>';
      if (u.email) acts += '<button class="btn xs" data-act="pw" data-id="' + u.id + '" data-mail="' + esc(u.email) + '" title="Şifre sıfırlama bağlantısı gönder">🔑 Şifre</button>';
      if (u.id !== (me && me.id)) {
        acts += u.role === "admin"
          ? '<button class="btn xs" data-act="user" data-id="' + u.id + '">Admini al</button>'
          : '<button class="btn xs" data-act="admin" data-id="' + u.id + '">Admin yap</button>';
      }
      if (u.status !== "deleted") acts += '<button class="btn xs bad" data-act="del" data-id="' + u.id + '" title="Kullanıcıyı sil">🗑 Sil</button>';
      return '<tr><td data-prof="' + esc(u.id) + '" style="cursor:pointer" title="Profili gör"><b>' + esc(u.username || "—") + '</b><div class="t2">' + esc(u.full_name || "") + '</div></td>' +
        '<td class="mono">' + esc(u.email || "—") + '</td><td>' + st + '</td><td>' + role + '</td>' +
        '<td class="acts">' + acts + '</td></tr>';
    }).join("");
  }

  $("uSearch").oninput = drawUsers;
  $("uReload").onclick = function () { loadUsers(); toast("Yenilendi"); };

  $("uTable").addEventListener("click", async function (e) {
    var b = e.target.closest("button[data-act]"); if (!b) return;
    var id = b.dataset.id, act = b.dataset.act;
    b.disabled = true;
    try {
      if (act === "approve") { await setStatus(id, "approved"); toast("Kullanıcı onaylandı"); }
      else if (act === "reject") { await setStatus(id, "rejected"); toast("Kullanıcı reddedildi"); }
      else if (act === "admin") { await setRole(id, "admin"); toast("Admin yapıldı"); }
      else if (act === "user") { await setRole(id, "user"); toast("Admin yetkisi alındı"); }
      else if (act === "del") {
        if (!confirm("Bu kullanıcıyı silmek istediğinize emin misiniz?\n\nErişimi kapanır ve listeden kalkar.")) { b.disabled = false; return; }
        var rd = await sb.rpc("admin_delete_user", { p_id: id });
        if (rd.error) {
          var soft = await sb.from("profiles").update({ status: "rejected", is_online: false, username: "silinen_" + String(id).slice(0, 8) }).eq("id", id);
          if (soft.error) throw rd.error;
          note("admin_delete_user sunucuda yok — kullanıcının erişimi kapatıldı ve listeden gizlendi. Kalıcı silme için supabase_admin_fix.sql çalıştırın.");
        }
        markDeleted(id);
        users = users.filter(function (x) { return x.id !== id; });
        drawUsers();
        toast("Kullanıcı silindi");
      }
      else if (act === "confirm") {
        var cm = b.dataset.mail || "";
        if (!cm) throw new Error("E-posta yok.");
        var cr = await sb.rpc("admin_confirm_email", { p_email: cm });
        if (cr.error) throw cr.error;
        toast(cr.data ? "E-posta onaylandı: " + cm : "Kullanıcı bulunamadı");
      }
      else if (act === "pw") {
        var mail = b.dataset.mail || "";
        if (!mail) throw new Error("Bu kullanıcının e-postası listede yok.");
        var base = location.href.replace(/admin\/[^/]*$/, "");
        var rr = await sb.auth.resetPasswordForEmail(mail, { redirectTo: base });
        if (rr.error) throw rr.error;
        toast("Şifre sıfırlama bağlantısı gönderildi: " + mail);
      }
      await loadUsers();
    } catch (err) { fail(err); b.disabled = false; }
  });


  /* ---------------- uygulamaya gec ---------------- */
  function ensureAppBtn() {
    if (document.getElementById("goAppBtn")) return;
    var out = document.getElementById("lgOut");
    if (!out || !out.parentNode) return;
    var a2 = document.createElement("a");
    a2.id = "goAppBtn"; a2.href = "../"; a2.textContent = "↩ Uygulamaya Geç";
    a2.style.cssText = "margin-right:8px;font-size:12.5px;color:#9ec1ff;text-decoration:none;" +
      "border:1px solid #2b3a55;border-radius:8px;padding:6px 10px;display:inline-block";
    out.parentNode.insertBefore(a2, out);
  }

  /* ---------------- kullanici ekle ---------------- */
  function ensureAddUserBtn() {
    if (document.getElementById("uAddBtn")) return;
    var rel = document.getElementById("uReload");
    if (!rel || !rel.parentNode) return;
    var b = document.createElement("button");
    b.id = "uAddBtn"; b.className = "btn primary xs"; b.type = "button";
    b.textContent = "+ Kullanıcı Ekle"; b.style.marginRight = "8px";
    rel.parentNode.insertBefore(b, rel);
    b.onclick = openAddUser;
  }

  function openAddUser() {
    var old = document.getElementById("nuModal"); if (old) old.remove();
    var m = document.createElement("div");
    m.id = "nuModal"; m.className = "modal";
    m.innerHTML = '<div class="sheet glass" style="max-width:440px">' +
      '<header class="sheet-head"><h2>Kullanıcı Ekle</h2>' +
      '<button class="icon-btn" id="nuX" type="button">✕</button></header>' +
      '<div class="sheet-body" style="display:flex;flex-direction:column;gap:10px">' +
      '<label class="tiny">Adı Soyadı</label><input id="nuName" placeholder="Adı Soyadı">' +
      '<label class="tiny">Telefon Numarası</label><input id="nuPhone" inputmode="tel" placeholder="+90 5xx xxx xx xx">' +
      '<label class="tiny">E-posta</label><input id="nuMail" type="email" placeholder="kisi@ornek.com">' +
      '<label class="tiny">Şifre</label><input id="nuPass" type="text" placeholder="En az 6 karakter">' +
      '<div id="nuMsg" class="tiny" style="color:#ff9b9b;display:none"></div>' +
      '<div style="display:flex;gap:8px;margin-top:6px">' +
      '<button class="btn primary" id="nuOk" type="button">Ekle</button>' +
      '<button class="btn" id="nuNo" type="button">Vazgeç</button></div></div></div>';
    document.body.appendChild(m);
    function close() { m.remove(); }
    m.querySelector("#nuX").onclick = close;
    m.querySelector("#nuNo").onclick = close;
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    m.querySelector("#nuOk").onclick = async function () {
      var btn = m.querySelector("#nuOk"), err = m.querySelector("#nuMsg");
      err.style.display = "none";
      var name = (m.querySelector("#nuName").value || "").trim();
      var phone = (m.querySelector("#nuPhone").value || "").trim();
      var mail = (m.querySelector("#nuMail").value || "").trim().toLowerCase();
      if (name.length < 3) { err.textContent = "Adı Soyadı girin."; err.style.display = "block"; return; }
      if (phone.replace(/\D/g, "").length < 10) { err.textContent = "Geçerli telefon numarası girin."; err.style.display = "block"; return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { err.textContent = "Geçerli e-posta girin."; err.style.display = "block"; return; }
      var pw0 = (m.querySelector("#nuPass").value || "").trim();
      if (pw0.length < 6) { err.textContent = "Şifre en az 6 karakter olmalı."; err.style.display = "block"; return; }
      btn.disabled = true; btn.textContent = "Ekleniyor…";
      try {
        var res = await createUserByAdmin(mail, name, phone, pw0);
        close();
        toast(res.note || "Kullanıcı eklendi");
        await loadUsers();
      } catch (e2) {
        btn.disabled = false; btn.textContent = "Ekle";
        err.textContent = String((e2 && (e2.message || e2.error_description)) || e2);
        err.style.display = "block";
      }
    };
  }

  var createClientTmp = null;
  async function createUserByAdmin(mail, name, phone, pwdIn) {
    var tmpKey = "adm-create-" + Date.now();
    createClientTmp = window.supabase.createClient(CFG.url, CFG.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: tmpKey }
    });
    var pwd = (pwdIn && pwdIn.length >= 6) ? pwdIn : ("Ms" + Math.random().toString(36).slice(2, 9) + "#7aK");
    var su = await createClientTmp.auth.signUp({ email: mail, password: pwd });
    if (su.error) throw su.error;
    var uid = su.data && su.data.user && su.data.user.id;
    if (!uid) throw new Error("Kullanıcı oluşturulamadı (e-posta zaten kayıtlı olabilir).");
    var masked = "";
    var d = phone.replace(/\D/g, "");
    masked = d.length > 4 ? "…" + d.slice(-4) : d;
    var tries = 0, upd = null;
    while (tries < 8) {
      upd = await sb.from("profiles").update({ full_name: name, phone_masked: masked }).eq("id", uid);
      if (!upd.error) break;
      await new Promise(function (r) { setTimeout(r, 400); });
      tries++;
    }
    if (upd && upd.error) note("Kullanıcı açıldı ama profil alanları yazılamadı: " + errText(upd.error));
    await setStatus(uid, "approved");
    try { await sb.rpc("admin_confirm_email", { p_email: mail }); } catch (e3) {}
    if (createClientTmp) { try { await createClientTmp.auth.signOut(); } catch (e) {} createClientTmp = null; }
    return {
      note: "Kullanıcı eklendi: " + mail +
        " · Belirlenen şifre: " + pwd +
        " — e-posta onayı otomatik yapıldı, kullanıcı hemen giriş yapabilir."
    };
  }

  /* ---------------- davetler ---------------- */
  async function loadInvites() {
    if (!$("invList")) return;
    var r = await sb.from("invites").select("email,note,created_at,used_by").order("created_at", { ascending: false }).limit(30);
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    var list = r.data || [];
    $("invList").innerHTML = list.length ? list.map(function (i) {
      return '<div class="line"><span class="mono">' + esc(i.email) + '</span>' +
        (i.used_by ? '<span class="pill ok">kullanıldı</span>' : '<span class="pill warn">bekliyor</span>') + '</div>';
    }).join("") : '<div class="empty">Davet yok</div>';
  }
  if ($("invAdd")) $("invAdd").onclick = async function () {
    var mail = ($("invMail").value || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { toast("Geçerli e-posta girin", true); return; }
    var r = await sb.from("invites").insert({ email: mail, note: ($("invNote").value || "").trim() || null, created_by: me.id });
    if (r.error) { fail(r.error); return; }
    $("invMail").value = ""; $("invNote").value = "";
    toast("Davet eklendi"); loadInvites();
  };

  /* ---------------- bildirim ---------------- */
  async function loadNotices() {
    var r = await sb.from("notifications").select("title,body,created_at").order("created_at", { ascending: false }).limit(20);
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    var l = r.data || [];
    $("nList").innerHTML = l.length ? l.map(function (n) {
      return '<div class="line"><b>' + esc(n.title) + '</b><span class="t2">' + esc(n.body || "") + '</span></div>';
    }).join("") : '<div class="empty">Kayıt yok</div>';
  }
  $("nSend").onclick = async function () {
    var t = ($("nTitle").value || "").trim();
    if (t.length < 2) { toast("Başlık gerekli", true); return; }
    var r = await sb.from("notifications").insert({ title: t, body: ($("nBody").value || "").trim() || null, audience: "all", kind: "info", created_by: me.id });
    if (r.error) { fail(r.error); return; }
    $("nTitle").value = ""; $("nBody").value = "";
    toast("Bildirim gönderildi"); loadNotices();
  };

  /* ---------------- sürüm ---------------- */
  async function loadVersions() {
    var r = await sb.from("app_versions").select("id,version,url,notes,force_update,is_current,created_at").order("created_at", { ascending: false }).limit(20);
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    var l = r.data || [];
    $("vList").innerHTML = l.length ? l.map(function (v) {
      return '<div class="line"><b class="mono">' + esc(v.version) + '</b>' +
        (v.is_current ? '<span class="pill ok">güncel</span>' : '') +
        (v.force_update ? '<span class="pill warn">zorunlu</span>' : '') +
        (v.url ? '<a class="mono" href="' + esc(v.url) + '" target="_blank" rel="noopener">indir</a>' : '') +
        '</div>';
    }).join("") : '<div class="empty">Sürüm kaydı yok</div>';
  }
  $("vAdd").onclick = async function () {
    var ver = ($("vVer").value || "").trim();
    if (!/^\d+(\.\d+)*$/.test(ver)) { toast("Sürüm biçimi: 1.2.3", true); return; }
    await sb.from("app_versions").update({ is_current: false }).eq("is_current", true);
    var r = await sb.from("app_versions").insert({
      version: ver, url: ($("vUrl").value || "").trim() || null,
      notes: ($("vNotes").value || "").trim() || null,
      force_update: !!$("vForce").checked, is_current: true, created_by: me.id
    });
    if (r.error) { fail(r.error); return; }
    $("vVer").value = ""; $("vUrl").value = ""; $("vNotes").value = ""; $("vForce").checked = false;
    toast("Sürüm yayınlandı"); loadVersions();
  };

  /* ---------------- ayarlar ---------------- */
  async function loadSettings() {
    var r = await sb.from("app_settings").select("key,value");
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    settings = {};
    (r.data || []).forEach(function (row) { settings[row.key] = row.value || {}; });
  }
  function fillSettings() {
    var c = settings.calls || {}, f = settings.features || {}, t = settings.texts || {}, th = settings.theme || {};
    $("sCallMax").value = c.max_minutes || 60;
    $("sParts").value = c.max_participants || 8;
    $("fVideo").checked = f.video_call !== false;
    $("fVoice").checked = f.voice_call !== false;
    $("fRecord").checked = c.allow_record !== false;
    $("fStatus").checked = f.statuses !== false;
    $("fTr").checked = f.live_translate !== false;
    $("fFiles").checked = f.file_share !== false;
    $("fQr").checked = f.qr_pairing !== false;
    $("tWelcome").value = t.welcome || "";
    $("tMaint").value = t.maintenance || "";
    $("tCss").value = th.custom_css || "";
  }
  $("sSave").onclick = async function () {
    var now = new Date().toISOString();
    var rows = [
      { key: "calls", value: { enabled: $("fVideo").checked || $("fVoice").checked, max_minutes: parseInt($("sCallMax").value, 10) || 60, max_participants: parseInt($("sParts").value, 10) || 8, allow_record: $("fRecord").checked }, updated_at: now, updated_by: me.id },
      { key: "features", value: { statuses: $("fStatus").checked, live_translate: $("fTr").checked, file_share: $("fFiles").checked, voice_call: $("fVoice").checked, video_call: $("fVideo").checked, qr_pairing: $("fQr").checked }, updated_at: now, updated_by: me.id },
      { key: "texts", value: { welcome: $("tWelcome").value || "", maintenance: $("tMaint").value || "", footer: (settings.texts || {}).footer || "" }, updated_at: now, updated_by: me.id },
      { key: "theme", value: { accent: (settings.theme || {}).accent || "", custom_css: $("tCss").value || "", hide_onboarding: !!(settings.theme || {}).hide_onboarding }, updated_at: now, updated_by: me.id }
    ];
    var r = await sb.from("app_settings").upsert(rows, { onConflict: "key" });
    if (r.error) { fail(r.error); return; }
    toast("Ayarlar kaydedildi"); await loadSettings();
  };

  boot();

  /* ---------------- sikayetler ---------------- */
  var repCache = [];
  function ensureReportsTab() {
    var tabs = document.querySelector(".tabs");
    if (!tabs) return;
    if (!document.getElementById("tabReports")) {
      var b = document.createElement("button");
      b.className = "tab"; b.id = "tabReports"; b.type = "button";
      b.innerHTML = "Kullanıcı Şikayetleri <span id=\"repBadge\" style=\"display:none;background:#e5484d;color:#fff;border-radius:999px;padding:1px 7px;font-size:11px;margin-left:6px\"></span>";
      b.onclick = function () {
        document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
        document.querySelectorAll(".pane").forEach(function (pn) { pn.classList.toggle("hidden", pn.id !== "pane-reports"); });
        loadReports();
      };
      tabs.appendChild(b);
    }
    if (!document.getElementById("pane-reports")) {
      var sec = document.createElement("section");
      sec.className = "pane hidden"; sec.id = "pane-reports";
      sec.innerHTML = '<h3>Kullanıcı Şikayetleri</h3><div id="repList" style="display:flex;flex-direction:column;gap:10px"></div>';
      var main = document.querySelector("main");
      if (main) main.appendChild(sec);
    }
    loadReports(true);
  }

  async function loadReports(quiet) {
    if (!sb) return;
    var r = await sb.rpc("admin_list_reports");
    var rows = (!r.error && r.data) ? r.data : [];
    if (r.error && !quiet) note("Şikayetler okunamadı: " + String((r.error && (r.error.message || r.error.code)) || r.error));
    repCache = rows;
    var unread = rows.filter(function (x) { return x.status === "new"; }).length;
    var bd = document.getElementById("repBadge");
    if (bd) { bd.textContent = unread; bd.style.display = unread ? "inline-block" : "none"; }
    drawReports();
  }

  function drawReports() {
    var box = document.getElementById("repList");
    if (!box) return;
    if (!repCache.length) { box.innerHTML = '<div class="tiny">Şikayet yok.</div>'; return; }
    box.innerHTML = repCache.map(function (r) {
      var dt = "";
      try { dt = new Date(r.created_at).toLocaleString("tr-TR"); } catch (e) {}
      return '<div style="border:1px solid #26334a;border-radius:12px;padding:12px">' +
        '<div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;opacity:.75"><span>' +
        esc(r.reporter_email || r.reporter_name || "kullanıcı") + '</span><span>' + esc(dt) + '</span></div>' +
        '<div style="margin:8px 0;white-space:pre-wrap;font-size:13.5px">' + esc(r.body || "") + '</div>' +
        (r.admin_reply ? '<div style="margin:8px 0;padding:8px 10px;background:rgba(90,176,255,.1);border-radius:8px;font-size:12.5px"><b>Yanıt:</b> ' + esc(r.admin_reply) + '</div>' : '') +
        '<div style="display:flex;gap:6px"><input id="rp_' + r.id + '" placeholder="Yanıt yaz…" style="flex:1"><button class="btn primary xs" data-rep="' + r.id + '">Gönder</button></div>' +
        '</div>';
    }).join("");
    box.querySelectorAll("button[data-rep]").forEach(function (btn) {
      btn.onclick = async function () {
        var id = btn.dataset.rep;
        var inp = document.getElementById("rp_" + id);
        var txt = ((inp && inp.value) || "").trim();
        if (txt.length < 2) return;
        btn.disabled = true;
        var rr = await sb.rpc("admin_reply_report", { p_id: id, p_reply: txt });
        btn.disabled = false;
        if (rr.error) { toast("Yanıt gönderilemedi: " + String((rr.error && rr.error.message) || rr.error), true); return; }
        toast("Yanıt gönderildi");
        loadReports();
      };
    });
  }

  /* ================= SIKAYETLER + PROFIL KARTLARI + OTO YENILEME ================= */
  var cPane = null, cBadge = null;

  function av(url, name) {
    var ini = String(name || "?").trim().charAt(0).toUpperCase() || "?";
    if (url) {
      return '<img src="' + esc(url) + '" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex:none;background:#22324a" onerror="this.style.visibility=\'hidden\'">';
    }
    return '<span style="width:34px;height:34px;border-radius:50%;background:#22324a;display:grid;place-items:center;font-weight:700;font-size:13px;flex:none;color:#cfe0f7">' + esc(ini) + "</span>";
  }

  function ensureComplaintsTab() {
    if (document.getElementById("tabComplaints")) return;
    var last = document.querySelector('.tab[data-tab="settings"]');
    if (!last) return;
    var btn = document.createElement("button");
    btn.className = "tab"; btn.id = "tabComplaints"; btn.type = "button";
    btn.innerHTML = 'Üyeyi Şikayet <span id="cmpBadge" style="display:none;background:#ef4444;color:#fff;border-radius:999px;padding:1px 7px;font-size:11px;margin-left:6px">0</span>';
    last.parentNode.insertBefore(btn, last.nextSibling);
    cBadge = document.getElementById("cmpBadge");

    cPane = document.createElement("section");
    cPane.className = "pane hidden"; cPane.id = "pane-complaints";
    cPane.innerHTML = '<h3>Üyeyi Şikayet</h3><div id="cList" class="mini">Yükleniyor…</div>';
    var main = document.querySelector("main");
    if (main) main.appendChild(cPane);

    btn.onclick = function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.remove("active"); });
      btn.classList.add("active");
      document.querySelectorAll(".pane").forEach(function (x) { x.classList.add("hidden"); });
      cPane.classList.remove("hidden");
      loadComplaints();
    };
  }

  /* ---- profil karti (yalnizca herkese acik alanlar) ---- */
  async function openProfileCard(id) {
    var old = document.getElementById("pfCard"); if (old) old.remove();
    var m = document.createElement("div");
    m.id = "pfCard"; m.className = "modal";
    m.innerHTML = '<div class="sheet glass" style="max-width:420px"><header class="sheet-head">' +
      '<h2>Profil</h2><button class="icon-btn" id="pfX">✕</button></header>' +
      '<div class="sheet-body" id="pfBody">Yükleniyor…</div></div>';
    document.body.appendChild(m);
    m.classList.remove("hidden");
    document.getElementById("pfX").onclick = function () { m.remove(); };
    m.addEventListener("click", function (e) { if (e.target === m) m.remove(); });

    var body = document.getElementById("pfBody");
    var card = null;
    var r = await sb.rpc("admin_profile_card", { p_id: id });
    if (!r.error && r.data) card = r.data;
    if (!card) {
      var f = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
      if (f.data) card = f.data;
    }
    if (!card) { body.textContent = "Profil bulunamadı."; return; }
    var av0 = card.avatar_url || card.avatar || card.photo_url || card.photo || "";
    body.innerHTML =
      '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' + av(av0, card.full_name || card.username) +
      '<div><b style="font-size:15px">' + esc(card.full_name || card.username || "—") + '</b>' +
      '<div class="tiny mono">@' + esc(card.username || "—") + "</div></div></div>" +
      '<div class="tiny" style="line-height:1.9">' +
      'Durum: <b>' + esc(card.status || "—") + "</b><br>" +
      'Rol: <b>' + esc(card.role || "user") + "</b><br>" +
      'Telefon: <b>' + esc(card.phone_masked || "—") + "</b><br>" +
      'Çevrimiçi: <b>' + (card.is_online ? "evet" : "hayır") + "</b><br>" +
      'Son görülme: <b>' + esc(card.last_seen ? new Date(card.last_seen).toLocaleString("tr-TR") : "—") + "</b><br>" +
      'Kayıt: <b>' + esc(card.created_at ? new Date(card.created_at).toLocaleString("tr-TR") : "—") + "</b>" +
      "</div>";
  }

  async function loadComplaints() {
    if (!cPane) return;
    var box = document.getElementById("cList");
    var r = await sb.from("complaints")
      .select("id,reporter_id,reporter_name,reporter_avatar,target_id,target_name,target_avatar,target_email,target_phone,body,status,admin_reply,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (r.error) { box.textContent = "Hata: " + (r.error.message || r.error.code); return; }
    var rows = r.data || [];
    var open = rows.filter(function (x) { return x.status !== "answered"; }).length;
    if (cBadge) { cBadge.textContent = String(open); cBadge.style.display = open ? "inline" : "none"; }
    if (!rows.length) { box.innerHTML = '<p class="tiny">Şikayet yok.</p>'; return; }

    box.innerHTML = rows.map(function (x) {
      var st = x.status === "answered" ? '<span class="pill ok">cevaplandı</span>' : '<span class="pill warn">yeni</span>';
      var rep = x.reporter_name || "@" + String(x.reporter_id || "").slice(0, 8);
      var tgt = x.target_name || "—";
      return '<div class="card" style="background:#131c2b;border:1px solid rgba(120,150,200,.22);border-radius:12px;padding:12px;margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">' +
          '<span class="tiny">' + esc(x.created_at ? new Date(x.created_at).toLocaleString("tr-TR") : "") + "</span>" + st + "</div>" +
        '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' +
          '<span class="tiny" style="width:74px;color:#93a4bd">Şikayet eden</span>' +
          '<button type="button" data-prof="' + esc(x.reporter_id) + '" style="display:flex;align-items:center;gap:8px;background:transparent;border:0;color:#e9eef7;cursor:pointer;padding:0;font:inherit">' +
            av(x.reporter_avatar, rep) + "<b>" + esc(rep) + "</b></button>" +
        "</div>" +
        '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">' +
          '<span class="tiny" style="width:74px;color:#93a4bd">Şikayet edilen</span>' +
          '<button type="button" data-prof="' + esc(x.target_id || "") + '" style="display:flex;align-items:center;gap:8px;background:transparent;border:0;color:#e9eef7;cursor:pointer;padding:0;font:inherit">' +
            av(x.target_avatar, tgt) + "<b>" + esc(tgt) + "</b></button>" +
        "</div>" +
        '<div class="tiny mono" style="margin-bottom:8px">' + esc(x.target_email || "") + " · " + esc(x.target_phone || "") + "</div>" +
        '<div style="white-space:pre-wrap;font-size:13px;margin:8px 0;color:#dce8f8">' + esc(x.body) + "</div>" +
        (x.admin_reply ? '<div style="background:rgba(90,176,255,.1);border:1px solid rgba(90,176,255,.3);border-radius:9px;padding:8px;font-size:12.5px;margin-bottom:8px"><b>Yanıtınız:</b> ' + esc(x.admin_reply) + "</div>" : "") +
        '<textarea id="cr_' + x.id + '" rows="2" style="width:100%;border-radius:9px;background:#0f1724;border:1px solid rgba(120,150,200,.28);color:#e9eef7;padding:8px;font-size:13px" placeholder="Cevabınız…"></textarea>' +
        '<div style="text-align:right;margin-top:6px"><button class="btn primary xs" data-reply="' + x.id + '" data-reporter="' + esc(x.reporter_id) + '">Cevapla</button></div>' +
        "</div>";
    }).join("");

    box.querySelectorAll("button[data-prof]").forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-prof");
        if (!id) return toast("Bu kişinin profili yok (davetli / kayıtsız).", true);
        openProfileCard(id);
      };
    });

    box.querySelectorAll("button[data-reply]").forEach(function (b) {
      b.onclick = async function () {
        var id = b.dataset.reply, rep = b.dataset.reporter;
        var ta = document.getElementById("cr_" + id);
        var txt = (ta && ta.value || "").trim();
        if (!txt) return toast("Cevap yazın", true);
        b.disabled = true;
        try {
          var rr = await sb.rpc("admin_reply_complaint", { p_id: id, p_reply: txt });
          if (rr.error) {
            var fu = await sb.from("complaints").update({ admin_reply: txt, status: "answered" }).eq("id", id);
            if (fu.error) throw rr.error;
          }
          try { await sb.from("messages").insert({ sender_id: me.id, recipient_id: rep, body: "🛡️ [Admin] " + txt, kind: "text" }); } catch (e) {}
          toast("Cevap gönderildi");
          await loadComplaints();
        } catch (e) { toast("Hata: " + ((e && e.message) || e), true); b.disabled = false; }
      };
    });
  }

  function autoRefresh() {
    var av2 = document.getElementById("adminView");
    if (!av2 || av2.classList.contains("hidden")) return;
    if (cPane && !cPane.classList.contains("hidden")) loadComplaints();
    loadUsers();
    sb.rpc("admin_live").then(function (r) {
      if (r && !r.error && r.data) {
        var el = document.getElementById("liveBox");
        if (!el) {
          var st = document.getElementById("stats");
          if (st && st.parentNode) {
            el = document.createElement("div");
            el.id = "liveBox";
            el.style.cssText = "margin:8px 0;font-size:12.5px;color:#93a4bd";
            st.parentNode.insertBefore(el, st.nextSibling);
          }
        }
        if (el) el.innerHTML = "🟢 Çevrimiçi: <b>" + (r.data.online || 0) + "</b> · 📹 Görüşmede: <b>" + (r.data.calls || 0) + "</b>";
      }
    }).catch(function () {});
  }

  document.addEventListener("click", function (e) {
    var c = e.target && e.target.closest ? e.target.closest("td[data-prof]") : null;
    if (!c) return;
    var id = c.getAttribute("data-prof");
    if (id) openProfileCard(id);
  });

  setTimeout(function () { try { ensureComplaintsTab(); autoRefresh(); setInterval(autoRefresh, 10000); } catch (e) {} }, 800);

})();
