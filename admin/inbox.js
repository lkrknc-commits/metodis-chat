/* Metodis B2B Chat - Yonetim gelen kutusu v2 */
(function () {
  "use strict";
  function sbx() { return window.__admSb; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function dt(v) { try { return new Date(v).toLocaleString("tr-TR"); } catch (e) { return ""; } }
  function sd(v) { try { return new Date(v).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } }
  function dayOf(v) { try { return new Date(v).toISOString().slice(0, 10); } catch (e) { return ""; } }

  var KIND = {
    general: { tab: "Kullanıcı Şikayetleri", pane: "pane-inbox-general", badge: "ibBadgeGeneral", title: "Kullanıcı Şikayetleri" },
    member: { tab: "Üyeyi Şikayet", pane: "pane-inbox-member", badge: "ibBadgeMember", title: "Üyeyi Şikayet" }
  };
  var S = {};
  function st(k) { if (!S[k]) S[k] = { rows: [], convs: [], sel: null, sub: "open", q: "", fstat: "", fdate: "", prof: {}, err: "", pending: null, rec: null, chunks: [], thread: {}, reacts: {}, draft: { note: "", reply: "", stat: "" }, dirty: false, ver: 0 }; return S[k]; }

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
      .select("id,reporter_id,reporter_name,reporter_avatar,target_id,target_name,target_email,target_phone,body,status,admin_reply,admin_note,read_at,created_at,answered_at,file_url,file_name,file_kind")
      .order("created_at", { ascending: true }).limit(800);
    if (r.error) {
      s.err = String((r.error && (r.error.message || r.error.code)) || r.error); s.rows = []; s.convs = []; return;
    }
    s.err = "";
    s.rows = (r.data || []).filter(function (x) { return kind === "member" ? isMember(x) : !isMember(x); });
    var ids = [];
    s.rows.forEach(function (x) { if (x.reporter_id && ids.indexOf(x.reporter_id) < 0) ids.push(x.reporter_id); });
    if (ids.length) {
      var pr = await sb.from("profiles").select("id,username,full_name,avatar_url,phone_masked,status,role,is_online,last_seen,created_at").in("id", ids);
      var map = {};
      (pr.data || []).forEach(function (p) { map[p.id] = p; });
      s.prof = map;
    }
    await loadThread(kind);
    build(kind);
  }

  async function loadThread(kind) {
    var s = st(kind), sb = sbx(); if (!sb) return;
    var ids = s.rows.map(function (r) { return r.id; });
    s.thread = {}; s.reacts = {};
    if (ids.length) {
      try {
        var tr = await sb.from("complaint_messages")
          .select("id,complaint_id,author_role,body,file_url,file_name,file_kind,created_at")
          .in("complaint_id", ids).order("created_at", { ascending: true }).limit(3000);
        if (!tr.error) (tr.data || []).forEach(function (t) {
          var rid = null;
          s.rows.forEach(function (r) { if (r.id === t.complaint_id) rid = r.reporter_id; });
          if (!rid) return;
          if (!s.thread[rid]) s.thread[rid] = [];
          s.thread[rid].push(t);
        });
      } catch (e) {}
      try {
        var rc = await sb.from("complaint_reactions").select("msg_key,emoji,reactor").limit(4000);
        if (!rc.error) (rc.data || []).forEach(function (x) {
          if (!s.reacts[x.msg_key]) s.reacts[x.msg_key] = {};
          if (!s.reacts[x.msg_key][x.emoji]) s.reacts[x.msg_key][x.emoji] = [];
          s.reacts[x.msg_key][x.emoji].push(x.reactor || "x");
        });
      } catch (e) {}
    }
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
    if (!s.sel) { var f = filtered(kind); if (f.length) s.sel = f[0].rid; }
    renderList(kind); renderThread(kind); badge(kind);
  }

  function filtered(kind) {
    var s = st(kind), q = (s.q || "").toLowerCase().trim();
    return s.convs.filter(function (c) {
      var bucket = c.status === "solved" ? "solved" : "open";
      if (bucket !== s.sub) return false;
      if (s.sub !== "solved" && s.fstat && c.status !== s.fstat) return false;
      if (s.fdate && dayOf(c.last) !== s.fdate) return false;
      if (!q) return true;
      var hay = (c.name + " " + (c.target || "") + " " + c.msgs.map(function (m) { return (m.body || "") + " " + (m.admin_note || ""); }).join(" ")).toLowerCase();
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
    if (!$("tabInbox-" + kind)) {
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
        '<div class="ib-wrap">' +
          '<div class="ib-left" id="ibLeft-' + kind + '"><div class="ib-empty">Sağdaki listeden bir kayıt seçin.</div></div>' +
          '<aside class="ib-right">' +
            '<div class="ib-filters">' +
              '<select id="ibStat-' + kind + '"><option value="">Tüm durumlar</option><option value="open">Çözüm bekliyor</option><option value="waiting">Cevap bekleniyor</option><option value="solved">Çözüldü</option></select>' +
              '<input id="ibDate-' + kind + '" type="date" title="Tarih">' +
              '<input id="ibQ-' + kind + '" type="text" placeholder="Ara…">' +
              '<button type="button" class="ib-clr" id="ibClr-' + kind + '" title="Filtreleri temizle">✕</button>' +
            '</div>' +
            '<div class="ib-list" id="ibList-' + kind + '"></div>' +
          '</aside>' +
        '</div>';
      var main = document.querySelector("main");
      if (main) main.appendChild(pane);

      $("ibQ-" + kind).oninput = function () { st(kind).q = this.value; render(kind); };
      $("ibStat-" + kind).onchange = function () { st(kind).fstat = this.value; render(kind); };
      $("ibDate-" + kind).onchange = function () { st(kind).fdate = this.value; render(kind); };
      $("ibClr-" + kind).onclick = function () {
        var s = st(kind); s.q = ""; s.fstat = ""; s.fdate = "";
        $("ibQ-" + kind).value = ""; $("ibStat-" + kind).value = ""; $("ibDate-" + kind).value = "";
        render(kind);
      };
      pane.querySelectorAll(".ibt").forEach(function (tb) {
        tb.onclick = function () { var s = st(kind); s.sub = tb.dataset.sub; s.sel = null; render(kind); };
      });
    }
    return pane;
  }

  function selectTab(kind) {
    document.querySelectorAll(".tab").forEach(function (x) { x.classList.remove("active"); });
    var b = $("tabInbox-" + kind); if (b) b.classList.add("active");
    document.querySelectorAll(".pane").forEach(function (x) { x.classList.add("hidden"); });
    var p = ensurePane(kind); if (p) p.classList.remove("hidden");
    load(kind).then(function () { render(kind); });
  }

  /* ---------------- cizim ---------------- */  /* ---------------- cizim ---------------- */
  function convOf(kind, rid) { return st(kind).convs.filter(function (c) { return c.rid === rid; })[0] || null; }
  function render(kind) { renderList(kind); renderThread(kind); }

  function renderList(kind) {
    var s = st(kind);
    ensurePane(kind);
    var list = $("ibList-" + kind);
    if (!list) return;
    var _st0 = list.scrollTop;
    document.querySelectorAll('.ibt[data-k="' + kind + '"]').forEach(function (b) {
      b.classList.toggle("active", b.dataset.sub === s.sub);
    });
    var co = $("ibCnt-" + kind + "-open"), cs = $("ibCnt-" + kind + "-solved");
    if (co) co.textContent = s.convs.filter(function (c) { return c.status !== "solved"; }).length;
    if (cs) cs.textContent = s.convs.filter(function (c) { return c.status === "solved"; }).length;
    var fsel = $("ibStat-" + kind);
    if (fsel) fsel.style.display = (s.sub === "solved") ? "none" : "";
    if (s.err) { list.innerHTML = '<p class="tiny" style="padding:10px">Okunamadı: ' + esc(s.err) + '</p>'; return; }
    var rows = filtered(kind);
    list.innerHTML = rows.length ? rows.map(function (c) {
      return '<div class="ib-item' + (c.rid === s.sel ? " sel" : "") + '" data-rid="' + esc(c.rid) + '">' +
        '<div class="ib-i-top">' + av(c.avatar, c.name, 32) +
        '<div class="ib-i-mid"><div class="ib-name">' + esc(c.name) + (c.unread ? '<span class="ib-dot"></span>' : "") + '</div>' +
        '<div class="ib-meta">' + esc(sd(c.last)) + '</div></div>' +
        '<select class="ib-stat" data-rid="' + esc(c.rid) + '">' +
        '<option value="open"' + (c.status === "open" ? " selected" : "") + '>Çözüm bekliyor</option>' +
        '<option value="waiting"' + (c.status === "waiting" ? " selected" : "") + '>Cevap bekleniyor</option>' +
        '<option value="solved"' + (c.status === "solved" ? " selected" : "") + '>Çözüldü</option>' +
        '</select></div>' +
        (c.note ? '<div class="ib-note">Not: ' + esc(c.note) + '</div>' : "") +
        '<div class="ib-prev">' + esc(c.msgs[c.msgs.length - 1].body || "") + '</div></div>';
    }).join("") : '<p class="tiny" style="padding:12px">Kayıt yok.</p>';
    list.querySelectorAll(".ib-item").forEach(function (it) {
      it.onclick = function (e) {
        if (e.target.closest(".ib-stat")) return;
        st(kind).sel = it.dataset.rid; st(kind).draft = { note: "", reply: "", stat: "" };
        st(kind).dirty = false; renderList(kind); renderThread(kind, true); markRead(kind, it.dataset.rid);
      };
    });
    list.querySelectorAll(".ib-stat").forEach(function (sel) {
      sel.onchange = function () { setStatus(kind, sel.dataset.rid, sel.value); };
    });
    list.scrollTop = _st0;
  }

  function threadOf(kind, conv) {
    var s = st(kind), out = [], extra = s.thread[conv.rid] || [], hasCm = {};
    extra.forEach(function (t) { if (t.complaint_id) hasCm[t.complaint_id] = 1; });
    conv.msgs.forEach(function (m) {
      out.push({ key: "c:" + m.id, role: "user", body: m.body, ts: m.created_at, file_url: m.file_url, file_name: m.file_name, file_kind: m.file_kind });
      if ((m.admin_reply || m.file_url) && !hasCm[m.id] && String(m.admin_reply || "") !== String(m.body || "")) {
        out.push({ key: "r:" + m.id, role: "admin", body: m.admin_reply || "", ts: m.answered_at || m.created_at });
      }
    });
    extra.forEach(function (t) {
      out.push({ key: "cm:" + t.id, role: (t.author_role === "admin" ? "admin" : "user"), body: t.body || "", ts: t.created_at, file_url: t.file_url, file_name: t.file_name, file_kind: t.file_kind });
    });
    out.sort(function (a, b) { return String(a.ts).localeCompare(String(b.ts)); });
    return out;
  }

  function saveDraft(kind) {
    var s = st(kind);
    var n = $("ibNote-" + kind), r = $("ibReply-" + kind), sl = $("ibSet-" + kind);
    s.draft = { note: n ? n.value : (s.draft.note || ""), reply: r ? r.value : (s.draft.reply || ""), stat: sl ? sl.value : (s.draft.stat || "") };
  }

  function renderThread(kind, force) {
    var s = st(kind), left = $("ibLeft-" + kind); if (!left) return;
    var conv = convOf(kind, s.sel);
    if (!conv) { left.innerHTML = '<div class="ib-empty">Sağdaki listeden bir kayıt seçin.</div>'; left.dataset.key = ""; return; }
    var ts = threadOf(kind, conv);
    var key = [conv.rid, conv.status, conv.note, ts.length, (ts.length ? ts[ts.length - 1].key : ""), s.ver].join("|");
    var ae = document.activeElement;
    var typing = !!(ae && left.contains(ae) && /TEXTAREA|INPUT|SELECT/.test(ae.tagName));
    if (!force && left.dataset.key === key) { renderPending(kind); return; }
    if (!force && (typing || s.dirty)) { renderPending(kind); return; }
    var __ae = document.activeElement;
    var __fid = (__ae && left.contains(__ae) && __ae.id) ? __ae.id : "";
    var __ss = 0, __se = 0;
    try { if (__ae && __ae.selectionStart != null) { __ss = __ae.selectionStart; __se = __ae.selectionEnd; } } catch (e) {}
    saveDraft(kind);
    var scrollOld = left.querySelector(".ib-thread");
    var atBottom = !scrollOld || (scrollOld.scrollHeight - scrollOld.scrollTop - scrollOld.clientHeight < 40);

    var head = '<div class="ib-head">' + av(conv.avatar, conv.name, 46) +
      '<div class="ib-h-main"><b class="ib-h-name" data-prof="' + esc(conv.rid) + '">' + esc(conv.name) + '</b>' +
      '<div class="tiny">' + (conv.target ? "Şikayet edilen: " + esc(conv.target) : "Genel şikayet / mesaj") + '</div></div>' +
      statusPill(conv.status) +
      '<button type="button" class="btn ghost xs" data-prof="' + esc(conv.rid) + '">Profili düzenle</button></div>';

    var th = '<div class="ib-thread" id="ibThread-' + kind + '">';
    ts.forEach(function (m) {
      var rc = s.reacts[m.key] || {};
      var chips = Object.keys(rc).filter(function (e) { return rc[e] && rc[e].length; })
        .map(function (e) { return '<button type="button" class="rx" data-rx="' + esc(e) + '" data-k="' + esc(m.key) + '">' + esc(e) + '<b>' + rc[e].length + '</b></button>'; }).join("");
      var att = "";
      if (m.file_url) {
        if (m.file_kind === "voice") att = '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="voice"><audio controls preload="none"></audio><span class="ib-att-n">🎤 Ses kaydı</span></div>';
        else if (m.file_kind === "image") att = '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="image"><img alt="" style="max-width:220px;border-radius:9px"><span class="ib-att-n">🖼 ' + esc(m.file_name || "görsel") + '</span></div>';
        else att = '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="file"><span class="ib-att-n">📎 ' + esc(m.file_name || "dosya") + '</span></div>';
      }
      th += '<div class="ib-msg ' + m.role + '">' +
        (m.role === "admin" ? '<div class="ib-t2">🛡 Admin · ' + esc(dt(m.ts)) + '</div>' : '') +
        (m.body ? '<div class="ib-b">' + esc(m.body) + '</div>' : '') + att +
        (m.role === "user" ? '<div class="ib-t">' + esc(dt(m.ts)) + '</div>' : '') +
        '<div class="ib-rx">' + chips + '<button type="button" class="rx add" data-rxp="' + esc(m.key) + '" title="Tepki ekle">＋</button></div>' +
        '</div>';
    });
    th += '</div>';

    var act =
      '<div class="ib-comp">' +
        '<div class="ib-rcol">' +
          '<div class="ib-pend" id="ibPend-' + kind + '"></div>' +
          '<textarea class="ib-reply" id="ibReply-' + kind + '" rows="2" placeholder="Cevabınızı yazın…">' + esc(s.draft.reply || "") + '</textarea>' +
          '<div class="ib-actions">' +
            '<span class="ib-hint">Enter = yeni satır · göndermek için Cevapla</span>' +
            '<button type="button" class="ib-ico" id="ibEmo-' + kind + '" title="Emoji">😊</button>' +
            '<button type="button" class="ib-ico" id="ibFil-' + kind + '" title="Dosya ekle">📎</button>' +
            '<button type="button" class="ib-ico" id="ibVoc-' + kind + '" title="Ses kaydı">🎤</button>' +
            '<button type="button" class="btn primary" id="ibSend-' + kind + '">Cevapla</button>' +
          '</div>' +
          '<input type="file" id="ibFile-' + kind + '" hidden>' +
        '</div>' +
        '<div class="ib-ncol">' +
          '<div class="ib-lbl">Admin notu <span class="ib-auto">● otomatik kaydedilir</span></div>' +
          '<textarea class="ib-note" id="ibNote-' + kind + '" placeholder="Admin notu…" rows="2">' + esc(s.draft.note || conv.note || "") + '</textarea>' +
          '<div class="ib-lbl">Durum <span class="ib-auto">● otomatik</span></div>' +
          '<select class="ib-sel" id="ibSet-' + kind + '">' +
            '<option value="open"' + ((s.draft.stat || conv.status) === "open" ? " selected" : "") + '>Çözüm bekliyor</option>' +
            '<option value="waiting"' + ((s.draft.stat || conv.status) === "waiting" ? " selected" : "") + '>Cevap bekleniyor</option>' +
            '<option value="solved"' + ((s.draft.stat || conv.status) === "solved" ? " selected" : "") + '>Çözüldü</option>' +
          '</select>' +
        '</div>' +
      '</div>';

    left.innerHTML = head + th + act;
    left.dataset.key = key; s.dirty = false;
    if (__fid) { var __f = document.getElementById(__fid); if (__f) { try { __f.focus(); if (__ss != null && __f.setSelectionRange) __f.setSelectionRange(__ss, __se); } catch (e) {} } }

    left.querySelectorAll("[data-prof]").forEach(function (b) {
      b.onclick = function () { if (window.AdminProfile) window.AdminProfile.open(b.dataset.prof); };
    });
    var thEl = $("ibThread-" + kind);
    if (thEl && atBottom) thEl.scrollTop = thEl.scrollHeight;

    var n = $("ibNote-" + kind), r = $("ibReply-" + kind), sl = $("ibSet-" + kind);
    function grow(el) {
      if (!el) return;
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight + 2, 180) + "px";
    }
    if (n) {
      grow(n);
      n.addEventListener("input", function () { st(kind).draft.note = n.value; grow(n); autoNote(kind); });
      n.addEventListener("blur", function () { flushNote(kind); });
    }
    if (r) {
      grow(r);
      r.addEventListener("input", function () { st(kind).draft.reply = r.value; grow(r); });
    }
    if (sl) sl.addEventListener("change", function () { st(kind).draft.stat = sl.value; autoStatus(kind, sl.value); });

    $("ibSend-" + kind).onclick = function () { send(kind, conv); };
    $("ibEmo-" + kind).onclick = function (e) { e.stopPropagation(); toggleEmoji(kind); };
    $("ibFil-" + kind).onclick = function () { $("ibFile-" + kind).click(); };
    $("ibFile-" + kind).onchange = function () { uploadFile(kind, this); };
    $("ibVoc-" + kind).onclick = function () { toggleRec(kind); };
    left.querySelectorAll("[data-rxp]").forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); reactPicker(kind, b.dataset.rxp, b); };
    });
    left.querySelectorAll(".rx[data-rx]").forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); toggleReact(kind, b.dataset.k, b.dataset.rx); };
    });
    renderPending(kind);
    signAttachments(left);
  }

  /* ---------------- otomatik kayıt ---------------- */
  var _autoT = {};
  function autoNote(kind) {
    clearTimeout(_autoT["n" + kind]);
    _autoT["n" + kind] = setTimeout(function () { flushNote(kind); }, 800);
  }
  function autoStatus(kind, val) {
    clearTimeout(_autoT["s" + kind]);
    _autoT["s" + kind] = setTimeout(function () { flushStatus(kind, val); }, 250);
  }
  async function flushNote(kind) {
    var sb = sbx(); if (!sb) return;
    var s = st(kind), conv = convOf(kind, s.sel); if (!conv) return;
    var el = $("ibNote-" + kind); if (!el) return;
    var note = el.value;
    if (note === (conv.note || "")) return;
    var ids = convRows(kind, conv.rid).map(function (x) { return x.id; });
    if (!ids.length) return;
    var r = await sb.from("complaints").update({ admin_note: note }).in("id", ids);
    if (r.error) { toast("Not kaydedilemedi: " + (r.error.message || r.error.code), true); return; }
    convRows(kind, conv.rid).forEach(function (x) { x.admin_note = note; });
    conv.note = note; s.draft.note = note;
    var card = document.querySelector('.ib-item[data-rid="' + conv.rid + '"] .ib-note');
    if (card) { card.textContent = "Not: " + note; card.style.display = ""; }
    else renderList(kind);
    toast("Not kaydedildi");
  }
  async function flushStatus(kind, val) {
    var sb = sbx(); if (!sb) return;
    var s = st(kind), conv = convOf(kind, s.sel); if (!conv) return;
    if (val === conv.status) return;
    var ids = convRows(kind, conv.rid).map(function (x) { return x.id; });
    if (!ids.length) return;
    var patch = { status: val };
    if (val === "solved") patch.solved_at = new Date().toISOString();
    var r = await sb.from("complaints").update(patch).in("id", ids);
    if (r.error) { toast("Durum yazılamadı: " + (r.error.message || r.error.code), true); return; }
    convRows(kind, conv.rid).forEach(function (x) { x.status = val; });
    conv.status = val;
    toast("Durum: " + statusLabel(val));
    renderList(kind); badge(kind); renderThread(kind, true);
  }
  function appendBubble(kind, m) {
    var th = $("ibThread-" + kind); if (!th) return;
    var d = document.createElement("div");
    d.className = "ib-msg " + (m.role === "admin" ? "admin" : "user");
    d.innerHTML = (m.role === "admin" ? '<div class="ib-t2">🛡 Admin · ' + esc(dt(m.ts)) + '</div>' : '') +
      (m.body ? '<div class="ib-b">' + esc(m.body) + '</div>' : '') +
      (m.file_url ? attachHtml(m) : '') +
      (m.role === "user" ? '<div class="ib-t">' + esc(dt(m.ts)) + '</div>' : '') +
      '<div class="ib-rx"><button type="button" class="rx add" data-rxp="' + esc(m.rxkey || m.id) + '" title="Tepki ekle">＋</button></div>';
    th.appendChild(d);
    th.scrollTop = th.scrollHeight;
    var b = d.querySelector("[data-rxp]");
    if (b) b.onclick = function (e) { e.stopPropagation(); reactPicker(kind, b.dataset.rxp, b); };
  }

  /* ---------------- tepkiler ---------------- */
  var RXN = ["👍","❤️","😂","😮","😢","😡","🔥","🎉","🙏","👏","✅","❌","⚠️","👀","💯","🤝","😍","🤔","😅","🙌","💪","⭐","📌","🛡️","😀","😊","😉","🙂","😐","😔","😭","🥳","🤯","😴","🤗","🍀","☕","🚀","💬","🔗","📎","⏰","📞","📹","🎤","🧾","📊","💡"];
  function reactPicker(kind, key, anchor) {
    var oldPop = document.getElementById("ibRxPop"); if (oldPop) oldPop.remove();
    var pop = document.createElement("div");
    pop.id = "ibRxPop"; pop.className = "ib-emopop";
    pop.innerHTML = RXN.map(function (e) { return '<button type="button" data-e="' + e + '">' + e + "</button>"; }).join("");
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left - 150, window.innerWidth - 300)) + "px";
    pop.style.top = (r.bottom + 6) + "px";
    pop.querySelectorAll("button").forEach(function (b) {
      b.onclick = function () { pop.remove(); toggleReact(kind, key, b.dataset.e); };
    });
    setTimeout(function () {
      document.addEventListener("click", function h(ev) {
        if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", h); }
      });
    }, 0);
  }
  async function toggleReact(kind, key, emoji) {
    var sb = sbx(), s = st(kind), my = (window.__admUser && window.__admUser.id) || "admin";
    if (!s.reacts[key]) s.reacts[key] = {};
    var arr = s.reacts[key][emoji] || [];
    var has = arr.indexOf(my) >= 0;
    if (has) { arr = arr.filter(function (x) { return x !== my; }); } else { arr.push(my); }
    if (arr.length) s.reacts[key][emoji] = arr; else delete s.reacts[key][emoji];
    s.ver++; renderThread(kind, true);
    if (!sb) return;
    try {
      if (has) await sb.from("complaint_reactions").delete().eq("msg_key", key).eq("emoji", emoji).eq("reactor", my);
      else await sb.from("complaint_reactions").insert({ msg_key: key, emoji: emoji, reactor: my });
    } catch (e) { toast("Tepki kaydedilemedi", true); }
  }

  /* ---------------- ekler ---------------- */
  function attachHtml(m) {
    if (!m.file_url) return "";
    var k = m.file_kind || "file";
    if (k === "voice") return '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="voice"><audio controls preload="none"></audio><span class="ib-att-n">🎤 Ses kaydı</span></div>';
    if (k === "image") return '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="image"><img alt="" style="max-width:220px;border-radius:9px"><span class="ib-att-n">🖼 ' + esc(m.file_name || "görsel") + '</span></div>';
    return '<div class="ib-att" data-path="' + esc(m.file_url) + '" data-kind="file"><span class="ib-att-n">📎 ' + esc(m.file_name || "dosya") + '</span></div>';
  }

  async function signAttachments(root) {
    var sb = sbx(); if (!sb || !sb.storage) return;
    var nodes = root.querySelectorAll(".ib-att[data-path]");
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], path = n.getAttribute("data-path");
      if (!path || n.getAttribute("data-signed") === "1") continue;
      try {
        var s = await sb.storage.from("chat-files").createSignedUrl(path, 3600);
        if (s.error || !s.data) continue;
        var url = s.data.signedUrl || s.data.signedURL;
        n.setAttribute("data-signed", "1");
        var a = n.querySelector("audio"); if (a) { a.src = url; continue; }
        var im = n.querySelector("img"); if (im) { im.src = url; continue; }
        var lab = n.querySelector(".ib-att-n");
        if (lab) { lab.style.cursor = "pointer"; lab.onclick = function (u) { return function () { window.open(u, "_blank"); }; }(url); }
      } catch (e) {}
    }
  }

  function renderPending(kind) {
    var s = st(kind), box = $("ibPend-" + kind);
    if (!box) return;
    if (s.rec) { box.innerHTML = '<span class="ib-rec">● Kayıt sürüyor… <button type="button" class="ib-mini" id="ibStop-' + kind + '">Durdur ve ekle</button></span>';
      var b = $("ibStop-" + kind); if (b) b.onclick = function () { stopRec(kind); }; return; }
    var p = s.pending;
    if (!p) { box.innerHTML = ""; return; }
    box.innerHTML = '<span class="ib-chip">' + (p.kind === "voice" ? "🎤 " : p.kind === "image" ? "🖼 " : "📎 ") + esc(p.name) +
      ' <button type="button" class="ib-x" id="ibPendX-' + kind + '">✕</button></span>';
    $("ibPendX-" + kind).onclick = function () { st(kind).pending = null; renderPending(kind); };
  }

  async function uploadBlob(kind, blob, fkind, name) {
    var sb = sbx(), s = st(kind);
    if (!sb || !sb.storage) { toast("Depolama bağlantısı yok", true); return null; }
    var ext = fkind === "voice" ? "webm" : (String(name || "").split(".").pop() || "bin").toLowerCase().slice(0, 8);
    var path = "complaints/" + (s.sel || "anon") + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + ext;
    var up = await sb.storage.from("chat-files").upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: false });
    if (up.error) { toast("Yükleme başarısız: " + (up.error.message || up.error), true); return null; }
    return { url: path, name: name || ("ses." + ext), kind: fkind };
  }

  async function uploadFile(kind, inp) {
    var f = inp && inp.files && inp.files[0]; if (!f) return;
    toast("Yükleniyor…");
    var k = /^image\//.test(f.type) ? "image" : "file";
    var res = await uploadBlob(kind, f, k, f.name);
    inp.value = "";
    if (!res) return;
    st(kind).pending = res; renderPending(kind); toast("Dosya hazır — Cevapla'ya basın");
  }

  async function toggleRec(kind) {
    var s = st(kind);
    if (s.rec) { stopRec(kind); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Tarayıcı ses kaydını desteklemiyor", true); return; }
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.chunks = [];
      var mr = new MediaRecorder(s.stream);
      mr.ondataavailable = function (e) { if (e.data && e.data.size) s.chunks.push(e.data); };
      mr.onstop = async function () {
        var blob = new Blob(s.chunks, { type: mr.mimeType || "audio/webm" });
        if (s.stream) { s.stream.getTracks().forEach(function (t) { t.stop(); }); }
        s.stream = null; s.rec = null;
        renderPending(kind);
        if (!blob.size) { toast("Kayıt boş", true); return; }
        toast("Ses yükleniyor…");
        var res = await uploadBlob(kind, blob, "voice", "ses.webm");
        if (!res) return;
        st(kind).pending = res; renderPending(kind); toast("Ses hazır — Cevapla'ya basın");
      };
      mr.start(); s.rec = mr; renderPending(kind); toast("Kayıt başladı — bitirmek için 🎤");
    } catch (e) { toast("Mikrofon açılamadı: " + ((e && e.message) || e), true); }
  }

  function stopRec(kind) { var s = st(kind); if (s.rec && s.rec.state !== "inactive") s.rec.stop(); }

  var EMO = ["😀","😊","😉","🙂","😐","😔","😢","😡","👍","👎","🙏","👏","✅","❌","⚠️","📌","📎","🔗","⏰","📞","📹","🎤","🛡️","❤️"];
  function toggleEmoji(kind) {
    var old = document.getElementById("ibEmoPop"); if (old) old.remove();
    var pop = document.createElement("div");
    pop.id = "ibEmoPop"; pop.className = "ib-emopop";
    pop.innerHTML = EMO.map(function (e) { return '<button type="button" data-e="' + e + '">' + e + "</button>"; }).join("");
    document.body.appendChild(pop);
    var btn = $("ibEmo-" + kind).getBoundingClientRect();
    pop.style.left = Math.max(8, btn.left - 120) + "px";
    pop.style.top = (btn.top - 8) + "px";
    pop.style.transform = "translateY(-100%)";
    pop.querySelectorAll("button").forEach(function (b) {
      b.onclick = function () {
        var inp = $("ibReply-" + kind);
        if (inp) { inp.value += b.dataset.e; inp.focus(); }
        pop.remove();
      };
    });
    setTimeout(function () {
      document.addEventListener("click", function h(ev) {
        if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", h); }
      });
    }, 0);
  }

  /* ---------------- islemler ---------------- */
  function convRows(kind, rid) { return st(kind).rows.filter(function (r) { return r.reporter_id === rid; }); }
  function latestRow(kind, rid) {
    return convRows(kind, rid).slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); })[0] || null;
  }

  async function setStatus(kind, rid, val) {
    var sb = sbx(); if (!sb) return;
    var rows = convRows(kind, rid); if (!rows.length) return;
    var patch = { status: val };
    if (val === "solved") patch.solved_at = new Date().toISOString();
    var r = await sb.from("complaints").update(patch).in("id", rows.map(function (x) { return x.id; }));
    if (r.error) { toast("Durum yazılamadı: " + (r.error.message || r.error.code), true); return; }
    rows.forEach(function (x) { x.status = val; });
    st(kind).sel = rid; build(kind);
    toast(val === "solved" ? "Çözüldü olarak işaretlendi" : val === "waiting" ? "Cevap bekleniyor" : "Çözüm bekleyenlere alındı");
  }

  async function send(kind, conv) {
    var sb = sbx(); if (!sb) { toast("Bağlantı yok", true); return; }
    var s = st(kind);
    var noteEl = $("ibNote-" + kind), statEl = $("ibSet-" + kind), repEl = $("ibReply-" + kind), btn = $("ibSend-" + kind);
    var note = noteEl ? noteEl.value : "";
    var stat = statEl ? statEl.value : conv.status;
    var txt = ((repEl && repEl.value) || "").trim();
    var pend = s.pending;
    if (!txt && !pend) { toast("Cevap yazın veya dosya ekleyin (not ve durum otomatik kaydedilir)", true); return; }
    if (btn) { btn.disabled = true; btn.textContent = "…"; }
    var sent = false;
    try {
      var ids = convRows(kind, conv.rid).map(function (x) { return x.id; });
      if (ids.length) {
        var patch = { admin_note: note, status: stat };
        if (stat === "solved") patch.solved_at = new Date().toISOString();
        var e1 = await sb.from("complaints").update(patch).in("id", ids);
        if (e1.error) { toast("Kaydedilemedi: " + (e1.error.message || e1.error.code), true); return; }
        convRows(kind, conv.rid).forEach(function (x) { x.admin_note = note; x.status = stat; });
        conv.status = stat; conv.note = note;
      }
      var now = new Date().toISOString();
      if (txt || pend) {
        var last = latestRow(kind, conv.rid);
        if (last) {
          var ins = { complaint_id: last.id, reporter_id: conv.rid, author_role: "admin", body: txt || "", created_at: now };
          if (pend) { ins.file_url = pend.url; ins.file_name = pend.name; ins.file_kind = pend.kind; }
          var e3 = await sb.from("complaint_messages").insert(ins).select("id").single();
          if (e3.error) {
            toast("Mesaj kaydedilemedi: " + (e3.error.message || e3.error.code), true);
          } else {
            if (!s.thread[conv.rid]) s.thread[conv.rid] = [];
            s.thread[conv.rid].push({
              id: (e3.data && e3.data.id) || ("m" + Date.now()), complaint_id: last.id,
              author_role: "admin", body: txt || "", file_url: ins.file_url,
              file_name: ins.file_name, file_kind: ins.file_kind, created_at: now
            });
            var body = { admin_reply: txt || "", answered_at: now };
            if (pend) { body.file_url = pend.url; body.file_name = pend.name; body.file_kind = pend.kind; }
            await sb.from("complaints").update(body).eq("id", last.id);
            last.admin_reply = txt || ""; last.answered_at = now; sent = true;
          }
        }
      }
      if (sent) {
        appendBubble(kind, { id: "loc" + Date.now(), rxkey: "cm:" + (now + Math.random()), role: "admin",
          body: txt || "", ts: now, file_url: pend && pend.url, file_name: pend && pend.name, file_kind: pend && pend.kind });
        var thx = $("ibThread-" + kind); if (thx) signAttachments(thx);
      }
      var rp = $("ibReply-" + kind); if (rp) { rp.value = ""; rp.style.height = "auto"; rp.focus(); }
      s.pending = null; s.draft = { note: note, reply: "", stat: stat }; s.dirty = false; s.ver++;
      conv.note = note; conv.status = stat;
      toast(sent ? "Cevap gönderildi" : "Not ve durum kaydedildi");
      renderPending(kind);
      renderList(kind);
      badge(kind);
    } catch (err) {
      toast("Hata: " + ((err && err.message) || err), true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Cevapla"; }
    }
  }

  async function markRead(kind, rid) {
    var sb = sbx(); if (!sb) return;
    var rows = convRows(kind, rid).filter(function (r) { return !r.read_at; });
    if (!rows.length) { badge(kind); return; }
    var now = new Date().toISOString();
    try { await sb.from("complaints").update({ read_at: now }).in("id", rows.map(function (r) { return r.id; })); } catch (e) {}
    rows.forEach(function (x) { x.read_at = now; });
    st(kind).convs.forEach(function (c) { if (c.rid === rid) c.unread = 0; });
    badge(kind);
  }

  /* ---------------- profil popup ---------------- */
  var AdminProfile = {
    open: async function (id) {
      var sb = sbx(); if (!sb || !id) return;
      var old = document.getElementById("pfCard"); if (old) old.remove();
      var m = document.createElement("div");
      m.id = "pfCard"; m.className = "modal";
      m.innerHTML = '<div class="sheet" style="max-width:460px"><header class="sheet-head"><h2>Profil</h2>' +
        '<button class="icon-btn" id="pfX" type="button">✕</button></header><div class="sheet-body" id="pfBody">Yükleniyor…</div></div>';
      document.body.appendChild(m);
      $("pfX").onclick = function () { m.remove(); };
      m.addEventListener("click", function (e) { if (e.target === m) m.remove(); });
      var body = $("pfBody");
      var r = await sb.from("profiles").select("id,username,full_name,avatar_url,phone_masked,status,role,is_online,last_seen,created_at").eq("id", id).maybeSingle();
      if (r.error || !r.data) { body.textContent = "Profil bulunamadı." + (r.error ? " (" + (r.error.message || r.error.code) + ")" : ""); return; }
      var p = r.data;
      try { var _pc = await sb.rpc("admin_profile_card", { p_id: id }); if (!_pc.error && _pc.data && _pc.data.email) p.email = _pc.data.email; } catch (e) {}
      var fullPhone = "";
      try { var ph = await sb.rpc("admin_get_phone", { p_id: id }); if (!ph.error && ph.data) fullPhone = String(ph.data); } catch (e) {}
      if (!fullPhone) fullPhone = p.phone_masked || "";
      var fullIp = "";
      try { var ipr = await sb.rpc("admin_get_ip", { p_id: id }); if (!ipr.error && ipr.data) fullIp = String(ipr.data); } catch (e) {}
      body.innerHTML =
        '<div class="ib-prof-top">' + av(p.avatar_url, p.full_name || p.username, 52) +
        '<div><b style="font-size:15px">' + esc(p.full_name || p.username || "—") + '</b>' +
        '<div class="tiny mono">@' + esc(p.username || "—") + '</div></div></div>' +
        '<label class="f"><span>Adı Soyadı</span><input id="pfName" value="' + esc(p.full_name || "") + '"></label>' +
        '<label class="f"><span>Kullanıcı adı</span><input id="pfUser" value="' + esc(p.username || "") + '"></label>' +
        '<label class="f"><span>Telefon</span><input id="pfPhone" value="' + esc(fullPhone) + '"></label>' +
        '<label class="f"><span>E-posta</span><input id="pfEmail" value="' + esc(p.email || "") + '"></label>' +
        '<label class="f"><span>Profil resmi (https adresi)</span><input id="pfAv" value="' + esc(p.avatar_url || "") + '"></label>' +
        '<div class="row"><label class="f grow"><span>Durum</span><select id="pfStatus">' +
        ["pending", "approved", "rejected"].map(function (v) { return '<option value="' + v + '"' + (p.status === v ? " selected" : "") + '>' + v + '</option>'; }).join("") +
        '</select></label><label class="f grow"><span>Rol</span><select id="pfRole">' +
        ["user", "admin"].map(function (v) { return '<option value="' + v + '"' + (p.role === v ? " selected" : "") + '>' + v + '</option>'; }).join("") +
        '</select></label></div>' +
        '<div class="tiny" style="line-height:1.9;margin:8px 0">E-posta: <b>' + esc(p.email || "—") + '</b><br>IP: <b>' + esc(fullIp || "—") + '</b><br>Çevrimiçi: <b>' + (p.is_online ? "evet" : "hayır") + '</b> · Son görülme: <b>' + esc(p.last_seen ? dt(p.last_seen) : "—") + '</b><br>Kayıt: <b>' + esc(p.created_at ? dt(p.created_at) : "—") + '</b></div>' +
        '<div class="row" style="justify-content:flex-end"><button class="btn ghost" id="pfCancel" type="button">Vazgeç</button>' +
        '<button class="btn primary" id="pfSave" type="button">Kaydet</button></div>';
      $("pfCancel").onclick = function () { m.remove(); };
      $("pfSave").onclick = async function () {
        var b = $("pfSave"); b.disabled = true; b.textContent = "…";
        var vName = $("pfName").value.trim(), vUser = $("pfUser").value.trim();
        var vAv = $("pfAv").value.trim(), vSt = $("pfStatus").value, vRole = $("pfRole").value;
        var vPhone = $("pfPhone").value.trim();
        var vEmail = $("pfEmail") ? $("pfEmail").value.trim() : "";
        var u = await sb.rpc("admin_update_profile", { p_id: id, p_full_name: vName, p_username: vUser, p_avatar_url: vAv, p_status: vSt, p_role: vRole });
        if (u.error) { u = await sb.from("profiles").update({ full_name: vName, username: vUser, avatar_url: vAv, status: vSt, role: vRole }).eq("id", id); }
        if (u.error) { b.disabled = false; b.textContent = "Kaydet"; toast("Kaydedilemedi: " + (u.error.message || u.error.code), true); return; }
        var up = await sb.rpc("admin_set_phone", { p_id: id, p_phone: vPhone });
        if (up.error) { b.disabled = false; b.textContent = "Kaydet"; toast("Telefon kaydedilemedi: " + (up.error.message || up.error.code), true); return; }
        if (vEmail) { try { await sb.rpc("admin_set_email", { p_id: id, p_email: vEmail }); } catch (e) {} }
        b.disabled = false; b.textContent = "Kaydet";
        toast("Profil güncellendi"); m.remove(); refreshAll();
      };
    }
  };
  window.AdminProfile = AdminProfile;

  function init() {
    if (!sbx()) return;
    ensurePane("general"); ensurePane("member");
    load("general").then(function () { badge("general"); });
    load("member").then(function () { badge("member"); });
    startTimer();
  }
  var timer = null;
  function softRefresh() {
    ["general", "member"].forEach(function (k) {
      var p = document.getElementById(KIND[k].pane);
      if (!p) return;
      load(k).then(function () { badge(k); renderList(k); renderThread(k, false); });
    });
  }
  function refreshAll() { softRefresh(); }
  function startTimer() {
    if (timer) clearInterval(timer);
    timer = setInterval(function () {
      if (document.hidden) return;
      var ae = document.activeElement;
      if (ae && /TEXTAREA|INPUT/.test(ae.tagName)) return;
      softRefresh();
    }, 15000);
  }
  window.AdminInbox = { init: init, refreshAll: refreshAll, softRefresh: softRefresh, load: load, open: selectTab };
})();
