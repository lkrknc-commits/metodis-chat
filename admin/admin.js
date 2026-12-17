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
    var _ab=document.getElementById("uAddBtn"); if(_ab) _ab.remove();
    if (typeof ensureComplaintsTab === "function") ensureComplaintsTab();
    if (typeof ensureAppBtn === "function") ensureAppBtn();
    if (window.__admTimer) clearInterval(window.__admTimer);
    window.__admTimer = setInterval(function () {
      if (document.getElementById("adminView").classList.contains("hidden")) return;
      loadUsers();
      if (document.getElementById("cList") && typeof loadComplaints === "function") loadComplaints();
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
    if (!/^(?:apk[\s._-]*)?v?\d+(\.\d+)*$/i.test(ver)) { toast("Sürüm biçimi: 1.2.3 veya apk-15", true); return; }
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
  /* ==== eski sikayet/profil kodu kaldirildi -> inbox.js ==== */
  window.__admSb = sb;

  function autoRefresh() {
    var av2 = document.getElementById("adminView");
    if (!av2 || av2.classList.contains("hidden")) return;
    if (window.AdminInbox) window.AdminInbox.refreshAll();
    loadUsers();
    sb.rpc("admin_live").then(function (r) {
      if (r && !r.error && r.data) {
        var el = document.getElementById("liveBox");
        if (!el) {
          var stt = document.getElementById("stats");
          if (stt && stt.parentNode) {
            el = document.createElement("div");
            el.id = "liveBox";
            el.style.cssText = "margin:8px 0;font-size:12.5px;color:#93a4bd";
            stt.parentNode.insertBefore(el, stt.nextSibling);
          }
        }
        if (el) el.innerHTML = "\uD83D\uDFE2 Çevrimiçi: <b>" + (r.data.online || 0) + "</b> · \uD83D\uDCF9 Görüşmede: <b>" + (r.data.calls || 0) + "</b>";
      }
    }).catch(function () {});
  }

  document.addEventListener("click", function (e) {
    var c = e.target && e.target.closest ? e.target.closest("td[data-prof]") : null;
    if (!c) return;
    var id = c.getAttribute("data-prof");
    if (id && window.AdminProfile) window.AdminProfile.open(id);
  });

  setTimeout(function () {
    try {
      if (window.AdminInbox) window.AdminInbox.init();
      autoRefresh(); setInterval(autoRefresh, 10000);
    } catch (e) {}
  }, 800);

})();
