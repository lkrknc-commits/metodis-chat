/* Metodis B2B Chat - Yonetim gelen kutusu (sikayet yonetimi) */
(function () {
  "use strict";
  function sbx() { return window.__admSb; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function dt(v) { try { return new Date(v).toLocaleString("tr-TR"); } catch (e) { return ""; } }
  function sd(v) { try { return new Date(v).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } }
  function iso(v) { try { return new Date(v).toISOString().slice(0, 10); } catch (e) { return ""; } }

  var KIND = {
    general: { tab: "Kullanıcı Şikayetleri", pane: "pane-inbox-general", badge: "ibBadgeGeneral", title: "Kullanıcı Şikayetleri" },
    member: { tab: "Üyeyi Şikayet", pane: "pane-inbox-member", badge: "ibBadgeMember", title: "Üyeyi Şikayet" }
  };
  var S = {};
  function st(k) { if (!S[k]) S[k] = { rows: [], convs: [], sel: null, sub: "open", q: "", fstat: "", ffrom: "", fto: "", loaded: false, err: "", prof: {} }; return S[k]; }

  function isMember(r) { return !!(r && r.target_id && String(r.target_id) !== ""); }
  function normStatus(s) { s = String(s || "open"); if (s === "solved") return "solved"; if (s === "waiting" || s === "answered") return "waiting"; return "open"; }
  function statusLabel(s) { return s === "solved" ? "Çözüldü" : s === "waiting" ? "Cevap bekleniyor" : "Çözüm bekliyor"; }
  function statusPill(s) { return '<span class="pill ' + (s === "solved" ? "ok" : s === "waiting" ? "info" : "warn") + '">' + statusLabel(s) + "</span>"; }

  function av(url, name, sz) {
    var s = sz || 34;
    var ini = String(name || "?").trim().charAt(0).toUpperCase() || "?";
    if (url && /^https?:\/\//i.test(String(url))) {
      return '<img src="' + esc(url) + '" alt="" class="ib-av" style="width:' + s + "px;height:" + s + 'px" onerror="this.style.visibility=\'hidden\'">';
    }
    return '<span class="ib-av" style="width:' + s + "px;height:" + s + 'px;display:grid;place-items:center;font-weight:700">' + esc(ini) + "</span>";
  }

  /* ---------------- veri ---------------- */
  async function load(kind) {
    var s = st(kind), sb = sbx();
    if (!sb) return;
    var r = await sb.from("complaints")
      .select("id,reporter_id,reporter_name,reporter_avatar,target_id,target_name,target_email,target_phone,body,status,admin_reply,admin_note,read_at,created_at,answered_at")
      .order("created_at", { ascending: true }).limit(600);
    if (r.error) { s.err = String((r.error && (r.error.message || r.error.code)) || r.error); s.rows = []; s.convs = []; return; }
    s.err = "";
    var all = (r.data || []).filter(function (x) { return kind === "member" ? isMember(x) : !isMember(x); });
    s.rows = all;
    var ids = [];
    all.forEach(function (x) { if (x.reporter_id && ids.indexOf(x.reporter_id) < 0) ids.push(x.reporter_id); });
    if (ids.length) {
      var pr = await sb.from("profiles").select("id,username,full_name,avatar_url,phone_masked,status,role,is_online,last_seen,created_at").in("id", ids);
      var map = {};
      (pr.data || []).forEach(function (p) { map[p.id] = p; });
      s.prof = map;
    }
    build(kind);
  }

  function build(kind) {
    var s = st(kind), g = {};
    s.rows.forEach(function (r) {
      var id = r.reporter_id || ("anon-" + r.id);
      if (!g[id]) g[id] = { rid: id, msgs: [], name: "", avatar: "", last: "", status: "open", note: "", unread: 0, target: "" };
      var c = g[id];
      c.msgs.push(r);
      if (r.created_at && String(r.created_at) >= String(c.last)) { c.last = r.created_at; c.status = normStatus(r.status); c.note = r.admin_note || c.note; }
      if (r.target_name) c.target = r.target_name;
      if (!r.read_at) c.unread++;
    });
    Object.keys(g).forEach(function (id) {
      var c = g[id], p = s.prof[id];
      c.name = (p && (p.full_name || p.username)) || c.msgs[0].reporter_name || ("@" + String(id).slice(0, 8));
      c.avatar = (p && p.avatar_url) || c.msgs[0].reporter_avatar || "";
      c.msgs.sort(function (a, b) { return String(a.created_at).localeCompare(String(b.created_at)); });
    });
    s.convs = Object.keys(g).map(function (k) { return g[k]; })
      .sort(function (a, b) { return String(b.last).localeCompare(String(a.last)); });
    if (s.sel && !s.convs.some(function (c) { return c.rid === s.sel; })) s.sel = null;
    if (!s.sel && s.convs.length) { var f = filtered(kind); if (f.length) s.sel = f[0].rid; }
    render(kind);
    badge(kind);
  }

  function filtered(kind) {
    var s = st(kind), q = (s.q || "").toLowerCase().trim();
    return s.convs.filter(function (c) {
      var bucket = c.status === "solved" ? "solved" : "open";
      if (bucket !== s.sub) return false;
      if (s.fstat && c.status !== s.fstat) return false;
      if (s.ffrom && iso(c.last) < s.ffrom) return false;
      if (s.fto && iso(c.last) > s.fto) return false;
      if (!q) return true;
      var hay = (c.name + " " + (c.target || "") + " " + c.msgs.map(function (m) { return m.body || ""; }).join(" ")).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function badge(kind) {
    var s = st(kind), b = $(KIND[kind].badge);
    var n = s.convs.filter(function (c) { return c.unread > 0 && c.status !== "solved"; }).length;
    if (b) { b.textContent = n ? String(n) : ""; b.style.display = n ? "inline-block" : "none"; }
  }

  /* ---------------- iskelet ---------------- */
  function ensurePane(kind) {
    var K = KIND[kind];
    var tabs = document.querySelector(".tabs");
    if (!tabs) return null;
    if (!$( "tabInbox-" + kind)) {
      var b = document.createElement("button");
      b.className = "tab"; b.id = "tabInbox-" + kind; b.type = "button";
      b.innerHTML = esc(K.tab) + ' <span id="' + K.badge + '" class="ib-badge" style="display:none">0</span>';
      b.onclick = function () { selectTab(kind); };
      tabs.appendChild(b);
    }
    var pane = $(K.pane);
    if (!pane) {
      pane = document.createElement("section");
      pane.className = "pane hidden"; pane.id = K.pane;
      pane.innerHTML =
        '<h3>' + esc(K.title) + '</h3>' +
        '<div class="ib-subtabs">' +
          '<button type="button" class="ibt" data-sub="open" data-k="' + kind + '">Çözüm Bekleyenler <span class="cnt" id="ibCnt-' + kind + '-open"></span></button>' +
          '<button type="button" class="ibt" data-sub="solved" data-k="' + kind + '">Çözülenler <span class="cnt" id="ibCnt-' + kind + '-solved"></span></button>' +
        '</div>' +
        '<div class="ib-filters">' +
          '<input id="ibQ-' + kind + '" class="grow" placeholder="İsim veya mesaj içinde ara…">' +
          '<select id="ibStat-' + kind + '"><option value="">Tüm durumlar</option><option value="open">Çözüm bekliyor</option><option value="waiting">Cevap bekleniyor</option><option value="solved">Çözüldü</option></select>' +
          '<input id="ibFrom-' + kind + '" type="date" title="Başlangıç">' +
          '<input id="ibTo-' + kind + '" type="date" title="Bitiş">' +
          '<button type="button" class="btn ghost xs" id="ibClr-' + kind + '">Temizle</button>' +
        '</div>' +
        '<div class="ib-wrap">' +
          '<div class="ib-left" id="ibLeft-' + kind + '"><div class="ib-empty">Soldaki listeden bir kayıt seçin.</div></div>' +
          '<aside class="ib-right"><div class="ib-list" id="ibList-' + kind + '"></div></aside>' +
        '</div>';
      var main = document.querySelector("main");
      if (main) main.appendChild(pane);

      var qq = $("ibQ-" + kind); if (qq) qq.oninput = function () { st(kind).q = qq.value; render(kind); };
      var fs = $("ibStat-" + kind); if (fs) fs.onchange = function () { st(kind).fstat = fs.value; render(kind); };
      var ff = $("ibFrom-" + kind); if (ff) ff.onchange = function () { st(kind).ffrom = ff.value; render(kind); };
      var ft = $("ibTo-" + kind); if (ft) ft.onchange = function () { st(kind).fto = ft.value; render(kind); };
      var cl = $("ibClr-" + kind); if (cl) cl.onclick = function () { var s = st(kind); s.q = ""; s.fstat = ""; s.ffrom = ""; s.fto = ""; if (qq) qq.value = ""; if (fs) fs.value = ""; if (ff) ff.value = ""; if (ft) ft.value = ""; render(kind); };
      pane.querySelectorAll(".ibt").forEach(function (tb) {
        tb.onclick = function () { st(kind).sub = tb.dataset.sub; st(kind).sel = null; render(kind); };
      });
    }
    return pane;
  }

  function selectTab(kind) {
    var K = KIND[kind];
    document.querySelectorAll(".tab").forEach(function (x) { x.classList.remove("active"); });
    var b = $("tabInbox-" + kind); if (b) b.classList.add("active");
    document.querySelectorAll(".pane").forEach(function (x) { x.classList.add("hidden"); });
    var p = ensurePane(kind); if (p) p.classList.remove("hidden");
    st(kind).loaded = true;
    load(kind).then(function () { render(kind); });
  }

  /* ---------------- cizim ---------------- */
  function render(kind) {
    var s = st(kind);
    ensurePane(kind);
    var list = $("ibList-" + kind);
    var left = $("ibLeft-" + kind);
    if (!list || !left) return;

    document.querySelectorAll('.ibt[data-k="' + kind + '"]').forEach(function (b) {
      b.classList.toggle("active", b.dataset.sub === s.sub);
    });
    var co = document.getElementById("ibCnt-" + kind + "-open");
    var cs = document.getElementById("ibCnt-" + kind + "-solved");
    if (co) co.textContent = s.convs.filter(function (c) { return c.status !== "solved"; }).length;
    if (cs) cs.textContent = s.convs.filter(function (c) { return c.status === "solved"; }).length;

    if (s.err) {
      list.innerHTML = '<p class="tiny">Şikayetler okunamadı: ' + esc(s.err) + '<br>Supabase\'de supabase_inbox.sql ve supabase_complaints.sql çalıştırıldı mı?</p>';
      left.innerHTML = '<div class="ib-empty">Veri yok.</div>';
      return;
    }

    var rows = filtered(kind);
    if (!rows.length) {
      list.innerHTML = '<p class="tiny" style="padding:12px">Kayıt yok.</p>';
    } else {
      list.innerHTML = rows.map(function (c) {
        return '<div class="ib-item' + (c.rid === s.sel ? " sel" : "") + '" data-rid="' + esc(c.rid) + '">' +
          av(c.avatar, c.name, 36) +
          '<div class="ib-it-main"><div class="ib-it-top"><b>' + esc(c.name) + '</b>' +
          (c.unread ? '<span class="ib-dot"></span>' : "") + '</div>' +
          '<div class="tiny">' + esc(sd(c.last)) + (c.target ? " · " + esc(c.target) : "") + '</div>' +
          (c.note ? '<div class="ib-note">' + esc(c.note) + '</div>' : "") +
          '</div>' +
          '<select class="ib-stat" data-rid="' + esc(c.rid) + '" title="Durum">' +
          '<option value="open"' + (c.status === "open" ? " selected" : "") + '>Çözüm bekliyor</option>' +
          '<option value="waiting"' + (c.status === "waiting" ? " selected" : "") + '>Cevap bekleniyor</option>' +
          '<option value="solved"' + (c.status === "solved" ? " selected" : "") + '>Çözüldü</option>' +
          '</select></div>';
      }).join("");
    }

    list.querySelectorAll(".ib-item").forEach(function (it) {
      it.onclick = function (e) {
        if (e.target.closest(".ib-stat")) return;
        st(kind).sel = it.dataset.rid;
        render(kind); markRead(kind, it.dataset.rid);
      };
    });
    list.querySelectorAll(".ib-stat").forEach(function (sel) {
      sel.onchange = function () { setStatus(kind, sel.dataset.rid, sel.value); };
    });

    var conv = s.convs.filter(function (c) { return c.rid === s.sel; })[0];
    if (!conv) { left.innerHTML = '<div class="ib-empty">Soldaki listeden bir kayıt seçin.</div>'; return; }

    var head =
      '<div class="ib-head">' + av(conv.avatar, conv.name, 44) +
      '<div class="ib-h-main"><b class="ib-h-name" data-prof="' + esc(conv.rid) + '">' + esc(conv.name) + '</b>' +
      '<div class="tiny">' + (conv.target ? "Şikayet edilen: " + esc(conv.target) : "Genel şikayet / mesaj") + '</div></div>' +
      statusPill(conv.status) +
      '<button type="button" class="btn ghost xs" data-prof="' + esc(conv.rid) + '">Profili düzenle</button>' +
      '</div>';

    var thread = '<div class="ib-thread">';
    conv.msgs.forEach(function (m) {
      thread += '<div class="ib-msg user"><div class="ib-b">' + esc(m.body) + '</div><div class="ib-t">' + esc(dt(m.created_at)) + '</div></div>';
      if (m.admin_reply) {
        thread += '<div class="ib-msg admin"><div class="ib-t2">🛡 Admin · ' + esc(dt(m.answered_at || m.created_at)) + '</div><div class="ib-b">' + esc(m.admin_reply) + '</div></div>';
      }
    });
    thread += '</div>';

    var foot =
      '<div class="ib-actions">' +
      '<div class="ib-row"><select id="ibSet-' + kind + '">' +
      '<option value="open"' + (conv.status === "open" ? " selected" : "") + '>Çözüm bekliyor</option>' +
      '<option value="waiting"' + (conv.status === "waiting" ? " selected" : "") + '>Cevap bekleniyor</option>' +
      '<option value="solved"' + (conv.status === "solved" ? " selected" : "") + '>Çözüldü</option>' +
      '</select><button type="button" class="btn primary xs" id="ibSaveStat-' + kind + '">Durumu Kaydet</button>' +
      '<input id="ibNote-' + kind + '" class="grow" placeholder="Kısa not (sadece admin görür)…" value="' + esc(conv.note || "") + '">' +
      '<button type="button" class="btn ghost xs" id="ibSaveNote-' + kind + '">Notu Kaydet</button></div>' +
      '<div class="ib-row"><textarea id="ibReply-' + kind + '" rows="2" placeholder="Cevabınız…"></textarea>' +
      '<button type="button" class="btn primary" id="ibSend-' + kind + '">Gönder</button></div>' +
      '</div>';

    left.innerHTML = head + thread + foot;
    var th = left.querySelector(".ib-thread"); if (th) th.scrollTop = th.scrollHeight;

    left.querySelectorAll("[data-prof]").forEach(function (b) {
      b.onclick = function () { if (window.AdminProfile) window.AdminProfile.open(b.dataset.prof); };
    });
    var bs = $("ibSaveStat-" + kind); if (bs) bs.onclick = function () { setStatus(kind, conv.rid, $("ibSet-" + kind).value); };
    var bn = $("ibSaveNote-" + kind); if (bn) bn.onclick = function () { saveNote(kind, conv.rid, $("ibNote-" + kind).value); };
    var bg = $("ibSend-" + kind); if (bg) bg.onclick = function () { reply(kind, conv); };
    var ta = $("ibReply-" + kind);
    if (ta) ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); reply(kind, conv); } });
  }

  /* ---------------- islemler ---------------- */
  function convRows(kind, rid) {
    return st(kind).rows.filter(function (r) { return r.reporter_id === rid; });
  }
  function latestRow(kind, rid) {
    var rows = convRows(kind, rid).slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
    return rows[0] || null;
  }

  async function setStatus(kind, rid, val) {
    var sb = sbx(); if (!sb) return;
    var rows = convRows(kind, rid); if (!rows.length) return;
    var ids = rows.map(function (r) { return r.id; });
    var patch = { status: val };
    if (val === "solved") patch.solved_at = new Date().toISOString();
    var r = await sb.from("complaints").update(patch).in("id", ids);
    if (r.error) { toast("Durum yazılamadı: " + (r.error.message || r.error.code), true); return; }
    rows.forEach(function (x) { x.status = val; });
    st(kind).sel = rid;
    build(kind);
    if (val === "solved") toast("Çözüldü olarak işaretlendi");
    else if (val === "waiting") toast("Cevap bekleniyor olarak işaretlendi");
    else toast("Çözüm bekleyenlere alındı");
  }

  async function saveNote(kind, rid, txt) {
    var sb = sbx(); if (!sb) return;
    var rows = convRows(kind, rid); if (!rows.length) return;
    var ids = rows.map(function (r) { return r.id; });
    var r = await sb.from("complaints").update({ admin_note: String(txt || "").slice(0, 500) }).in("id", ids);
    if (r.error) { toast("Not yazılamadı: " + (r.error.message || r.error.code), true); return; }
    rows.forEach(function (x) { x.admin_note = txt; });
    build(kind);
    toast("Not kaydedildi");
  }

  async function reply(kind, conv) {
    var sb = sbx(); if (!sb) return;
    var ta = $("ibReply-" + kind), btn = $("ibSend-" + kind);
    var txt = ((ta && ta.value) || "").trim();
    if (txt.length < 1) { toast("Cevap yazın", true); return; }
    var last = latestRow(kind, conv.rid);
    if (!last) { toast("Kayıt bulunamadı", true); return; }
    if (btn) { btn.disabled = true; btn.textContent = "…"; }
    var now = new Date().toISOString();
    var r = await sb.rpc("admin_reply_complaint", { p_id: last.id, p_reply: txt });
    var upd = await sb.from("complaints").update({ admin_reply: txt, status: "waiting", answered_at: now }).eq("id", last.id);
    var ids = convRows(kind, conv.rid).map(function (x) { return x.id; });
    try { await sb.from("complaints").update({ status: "waiting" }).in("id", ids); } catch (e) {}
    if (upd.error && r.error) { r = upd; } else { r = { error: null }; }
    if (r.error) { toast("Cevap gönderilemedi: " + (r.error.message || r.error.code), true); return; }
    if (ta) ta.value = "";
    toast("Cevap gönderildi");
    await load(kind);
    st(kind).sel = conv.rid;
    render(kind);
  }

  async function markRead(kind, rid) {
    var sb = sbx(); if (!sb) return;
    var rows = convRows(kind, rid).filter(function (r) { return !r.read_at; });
    if (!rows.length) { badge(kind); return; }
    var now = new Date().toISOString();
    var ids = rows.map(function (r) { return r.id; });
    try { await sb.from("complaints").update({ read_at: now }).in("id", ids); } catch (e) {}
    rows.forEach(function (x) { x.read_at = now; });
    st(kind).convs.forEach(function (c) { if (c.rid === rid) c.unread = 0; });
    badge(kind);
  }

  /* ---------------- profil popup (duzenlenebilir) ---------------- */
  var AdminProfile = {
    open: async function (id) {
      var sb = sbx(); if (!sb || !id) return;
      var old = document.getElementById("pfCard"); if (old) old.remove();
      var m = document.createElement("div");
      m.id = "pfCard"; m.className = "modal";
      m.innerHTML = '<div class="sheet" style="max-width:460px"><header class="sheet-head"><h2>Profil</h2>' +
        '<button class="icon-btn" id="pfX" type="button">✕</button></header>' +
        '<div class="sheet-body" id="pfBody">Yükleniyor…</div></div>';
      document.body.appendChild(m);
      document.getElementById("pfX").onclick = function () { m.remove(); };
      m.addEventListener("click", function (e) { if (e.target === m) m.remove(); });
      var body = document.getElementById("pfBody");
      var r = await sb.from("profiles").select("id,username,full_name,email,avatar_url,phone_masked,status,role,is_online,last_seen,created_at").eq("id", id).maybeSingle();
      if (r.error || !r.data) { body.textContent = "Profil bulunamadı." + (r.error ? " (" + (r.error.message || r.error.code) + ")" : ""); return; }
      var p = r.data;
      body.innerHTML =
        '<div class="ib-prof-top">' + av(p.avatar_url, p.full_name || p.username, 52) +
        '<div><b style="font-size:15px">' + esc(p.full_name || p.username || "—") + '</b>' +
        '<div class="tiny mono">@' + esc(p.username || "—") + '</div></div></div>' +
        '<label class="f"><span>Adı Soyadı</span><input id="pfName" value="' + esc(p.full_name || "") + '"></label>' +
        '<label class="f"><span>Kullanıcı adı</span><input id="pfUser" value="' + esc(p.username || "") + '"></label>' +
        '<label class="f"><span>Telefon (maskeli)</span><input id="pfPhone" value="' + esc(p.phone_masked || "") + '"></label>' +
        '<label class="f"><span>Profil resmi (https adresi)</span><input id="pfAv" value="' + esc(p.avatar_url || "") + '"></label>' +
        '<div class="row"><label class="f grow"><span>Durum</span><select id="pfStatus">' +
        ["pending", "approved", "rejected"].map(function (v) { return '<option value="' + v + '"' + (p.status === v ? " selected" : "") + '>' + v + '</option>'; }).join("") +
        '</select></label><label class="f grow"><span>Rol</span><select id="pfRole">' +
        ["user", "admin"].map(function (v) { return '<option value="' + v + '"' + (p.role === v ? " selected" : "") + '>' + v + '</option>'; }).join("") +
        '</select></label></div>' +
        '<div class="tiny" style="line-height:1.9;margin:8px 0">E-posta: <b>' + esc(p.email || "—") + '</b><br>' +
        'Çevrimiçi: <b>' + (p.is_online ? "evet" : "hayır") + '</b> · Son görülme: <b>' + esc(p.last_seen ? dt(p.last_seen) : "—") + '</b><br>' +
        'Kayıt: <b>' + esc(p.created_at ? dt(p.created_at) : "—") + '</b></div>' +
        '<div class="row" style="justify-content:flex-end"><button class="btn ghost" id="pfCancel" type="button">Vazgeç</button>' +
        '<button class="btn primary" id="pfSave" type="button">Kaydet</button></div>';
      document.getElementById("pfCancel").onclick = function () { m.remove(); };
      document.getElementById("pfSave").onclick = async function () {
        var b = document.getElementById("pfSave"); b.disabled = true; b.textContent = "…";
        var patch = {
          full_name: document.getElementById("pfName").value.trim(),
          username: document.getElementById("pfUser").value.trim(),
          phone_masked: document.getElementById("pfPhone").value.trim(),
          avatar_url: document.getElementById("pfAv").value.trim(),
          status: document.getElementById("pfStatus").value,
          role: document.getElementById("pfRole").value
        };
        var u = await sb.from("profiles").update(patch).eq("id", id);
        b.disabled = false; b.textContent = "Kaydet";
        if (u.error) { toast("Kaydedilemedi: " + (u.error.message || u.error.code), true); return; }
        toast("Profil güncellendi");
        m.remove();
        if (window.AdminInbox) window.AdminInbox.refreshAll();
      };
    }
  };
  window.AdminProfile = AdminProfile;

  /* ---------------- baslat ---------------- */
  function init() {
    if (!sbx()) return;
    ensurePane("general");
    ensurePane("member");
    load("general").then(function () { badge("general"); });
    load("member").then(function () { badge("member"); });
  }
  function refreshAll() {
    if (document.getElementById("pane-inbox-general") && !document.getElementById("pane-inbox-general").classList.contains("hidden")) load("general").then(function () { render("general"); });
    if (document.getElementById("pane-inbox-member") && !document.getElementById("pane-inbox-member").classList.contains("hidden")) load("member").then(function () { render("member"); });
    if (document.getElementById("pane-inbox-general") && document.getElementById("pane-inbox-general").classList.contains("hidden")) {
      load("general").then(function () { badge("general"); });
      load("member").then(function () { badge("member"); });
    }
  }
  window.AdminInbox = { init: init, refreshAll: refreshAll, load: load, open: selectTab };
})();
