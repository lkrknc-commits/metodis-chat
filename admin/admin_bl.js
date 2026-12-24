/* Metodis Admin — Kara Liste / Unblockeds + yeni kullanıcı listesi (mockup arayüz) */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function sb() {
    if (window.__admSb) return window.__admSb;
    try { var k = window.P2P_CONFIG || {}; if (k.url && k.anonKey && window.supabase) { window.__admSb = window.supabase.createClient(k.url, k.anonKey); return window.__admSb; } } catch (e) {}
    return null;
  }
  function fmt(v) { try { return new Date(v).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } }
  function miniToast(msg, bad) {
    var t = $("toast");
    if (!t) { try { console.log(msg); } catch (e) {} return; }
    t.textContent = msg; t.classList.remove("hidden");
    t.style.background = bad ? "#7f1d1d" : "#14532d";
    clearTimeout(miniToast._t); miniToast._t = setTimeout(function () { t.classList.add("hidden"); }, 3200);
  }
  function modal(html) {
    var m = document.createElement("div"); m.className = "bl-modal";
    m.innerHTML = '<div class="bl-card">' + html + "</div>";
    document.body.appendChild(m);
    m.addEventListener("click", function (e) { if (e.target === m) m.remove(); });
    return m;
  }

  var U = {};           /* id -> kullanıcı satırı */
  var BL = { list: [], unb: [] };

  /* ---------- kullanıcı satırı (Kullanıcılar sekmesi) ---------- */
  function userRow(u, me) {
    if (!u || !u.id) return "";
    U[u.id] = u;
    var name = u.full_name || u.username || u.email || "—";
    var initial = String(name).trim().charAt(0).toUpperCase() || "?";
    var phone = u.phone_masked || u.phone || "—";
    var ip = u.signup_ip || u.ip || u.last_ip || "—";
    var st = u.status === "approved" ? '<span class="u-pill">onaylı</span>'
      : u.status === "rejected" ? '<span class="u-pill bad">reddedildi</span>'
        : u.status === "deleted" ? '<span class="u-pill bad">silinmiş</span>'
          : u.status === "no_profile" ? '<span class="u-pill bad">profil yok</span>'
            : '<span class="u-pill warn">bekliyor</span>';
    if (u.role === "admin") st += '<span class="u-pill">admin</span>';
    /* onay / red dugmeleri (yeni kayit onayi) */
    var apActs = "";
    if (u.status !== "approved" && u.status !== "no_profile") apActs += '<button class="u-ok" data-act="approve" data-id="' + esc(u.id) + '">' + (u.status === "deleted" ? "Geri al" : "Onayla") + '</button>';
    if (u.status !== "rejected" && u.status !== "no_profile") apActs += '<button class="u-no" data-act="reject" data-id="' + esc(u.id) + '">Reddet</button>';
    var del = (me && u.id === me.id) ? "" : '<button class="u-x" data-act="del" data-id="' + esc(u.id) + '" title="Kişiyi sil">🗑</button>';
    return '<tr class="u-row">' +
      '<td class="u-av"><span class="u-avc">' + esc(initial) + "</span></td>" +
      '<td class="u-main" data-prof="' + esc(u.id) + '" title="Profili aç"><b>' + esc(name) + "</b>" + st +
      '<div class="u-sub">' + esc(phone) + " · IP: " + esc(ip) + " · " + esc(fmt(u.created_at)) + "</div></td>" +
      '<td class="u-act">' + apActs + '<button class="u-red" data-act="hist" data-id="' + esc(u.id) + '">Aramalar Geçmişi</button>' + del + "</td></tr>";
  }

  /* ---------- 1) Kişiyi Sil onayı ---------- */
  function confirmDelete(id, btn) {
    var u = U[id] || {};
    var name = u.full_name || u.username || "—";
    var m = modal('<button class="bl-x" data-b="no">✕</button><h3>Kişiyi Sil</h3>' +
      '<p class="bl-txt">Bu kullanıcıyı silmek istediğinize emin misiniz? Bu işlem geri alınamaz.<br><b>' + esc(name) + "</b></p>" +
      '<div class="bl-btns"><button class="bl-ghost" data-b="no">Vazgeç</button><button class="bl-red" data-b="yes">Evet, Sil</button></div>');
    m.querySelectorAll('[data-b="no"]').forEach(function (b) { b.onclick = function () { m.remove(); if (btn) btn.disabled = false; }; });
    var yes = m.querySelector('[data-b="yes"]');
    yes.onclick = async function () {
      yes.disabled = true; yes.textContent = "Siliniyor…";
      var c = sb(); if (!c) { miniToast("Bağlantı yok", true); m.remove(); return; }
      var r = await c.rpc("admin_delete_user", { p_id: id });
      if (r.error) { yes.disabled = false; yes.textContent = "Evet, Sil"; miniToast("Silinemedi: " + (r.error.message || r.error.code), true); return; }
      m.remove();
      miniToast("Kullanıcı silindi");
      var rb = $("uReload"); if (rb) rb.click();
      askBlacklist(id, u);
    };
  }

  /* ---------- 2) Kara Listeye Ekle onayı ---------- */
  function askBlacklist(id, u) {
    var name = (u && (u.full_name || u.username)) || "—";
    var m = modal('<button class="bl-x" data-b="no">✕</button><h3>Kara Listeye Ekle</h3>' +
      '<p class="bl-txt">Kullanıcı silindi. Bu kişiyi kara listeye eklemek ister misiniz? Eğer eklerseniz bu numara, e-posta ve IP ile kayıt yapılamaz.</p>' +
      '<div class="bl-btns"><button class="bl-ghost" data-b="no">Hayır</button><button class="bl-red" data-b="yes">Evet, Kara Listeye Ekle</button></div>');
    m.querySelectorAll('[data-b="no"]').forEach(function (b) { b.onclick = function () { m.remove(); }; });
    var yes = m.querySelector('[data-b="yes"]');
    yes.onclick = async function () {
      yes.disabled = true; yes.textContent = "Ekleniyor…";
      var c = sb();
      var phone = "", ip = "", email = (u && u.email) || "", nm = name;
      try {
        var dr = await c.rpc("admin_deleted_info", { p_id: id });
        var dd = (!dr.error && dr.data) ? (Array.isArray(dr.data) ? dr.data[0] : dr.data) : null;
        if (dd) { phone = dd.phone || phone; ip = dd.ip || ip; email = dd.email || email; nm = dd.name || nm; }
      } catch (e) {}
      if (!phone) { try { var pr = await c.rpc("admin_get_phone", { p_id: id }); if (!pr.error && pr.data) phone = String(pr.data); } catch (e) {} }
      if (!ip) { try { var ir = await c.rpc("admin_get_ip", { p_id: id }); if (!ir.error && ir.data) ip = String(ir.data); } catch (e) {} }
      if (!phone && u) phone = u.phone_masked || "";
      if (!ip && u) ip = u.signup_ip || u.ip || "";
      var r = await c.rpc("admin_block_user", { p_id: id, p_phone: phone, p_ip: ip, p_name: nm, p_email: email });
      if (r.error) { yes.disabled = false; yes.textContent = "Evet, Kara Listeye Ekle"; miniToast("Kara listeye eklenemedi: " + (r.error.message || r.error.code) + " (SQL çalıştı mı?)", true); return; }
      m.remove(); miniToast("Kara listeye eklendi: " + name);
      refreshBadges(); showBlacklist();
    };
  }

  /* ---------- 3) Kara Liste sekmesi ---------- */
  async function showBlacklist() {
    var box = $("blList"); if (!box) return;
    box.innerHTML = '<div class="bl-empty">Yükleniyor…</div>';
    var c = sb(); if (!c) { box.innerHTML = '<div class="bl-empty">Bağlantı yok</div>'; return; }
    var r = await c.rpc("admin_list_blacklist");
    if (r.error) { box.innerHTML = '<div class="bl-empty">Kara liste okunamadı: ' + esc(r.error.message || r.error.code) + " (supabase_admin_blacklist.sql çalıştı mı?)</div>"; return; }
    BL.list = r.data || [];
    if (!BL.list.length) { box.innerHTML = '<div class="bl-empty">Kara listede kimse yok.</div>'; return; }
    box.innerHTML = BL.list.map(function (x) {
      var name = x.name || "—"; var ini = String(name).trim().charAt(0).toUpperCase() || "?";
      return '<div class="bl-row' + (x.reblocked ? " reblock" : "") + '" data-bl="' + esc(x.id) + '">' +
        '<span class="u-avc">' + esc(ini) + "</span>" +
        '<div class="bl-info"><b>' + esc(name) + "</b>" +
        '<div class="u-sub">' + esc(x.phone || "—") + " · IP: " + esc(x.ip || "—") + (x.email ? " · " + esc(x.email) : "") + " · " + esc(fmt(x.created_at)) + "</div></div>" +
        '<button class="u-red" data-unb="' + esc(x.id) + '">Unblockeds</button></div>';
    }).join("");
    box.querySelectorAll("[data-unb]").forEach(function (b) {
      b.onclick = async function () {
        b.disabled = true; b.textContent = "…";
        var u = await c.rpc("admin_unblock", { p_id: b.dataset.unb });
        if (u.error) { b.disabled = false; b.textContent = "Unblockeds"; miniToast("Çıkarılamadı: " + (u.error.message || u.error.code), true); return; }
        miniToast("Kara listeden çıkarıldı → Unblockeds");
        await showBlacklist(); await refreshBadges(); showUnblocked();
      };
    });
  }

  /* ---------- 4) Unblockeds sekmesi ---------- */
  async function showUnblocked() {
    var box = $("unbList"); if (!box) return;
    box.innerHTML = '<div class="bl-empty">Yükleniyor…</div>';
    var c = sb(); if (!c) { box.innerHTML = '<div class="bl-empty">Bağlantı yok</div>'; return; }
    var r = await c.rpc("admin_list_unblocked");
    if (r.error) { box.innerHTML = '<div class="bl-empty">Unblockeds okunamadı: ' + esc(r.error.message || r.error.code) + "</div>"; return; }
    BL.unb = r.data || [];
    if (!BL.unb.length) { box.innerHTML = '<div class="bl-empty">Unblockeds listesi boş.</div>'; return; }
    box.innerHTML = BL.unb.map(function (x) {
      var done = !!x.approved_at;
      var cls = done ? " approved" : (x.reblocked ? " reblock" : "");
      var name = x.name || "—"; var ini = String(name).trim().charAt(0).toUpperCase() || "?";
      var ctl = done ? '<span class="bl-chk-done">✓</span>' : '<input type="checkbox" class="bl-chk" data-uid="' + esc(x.id) + '">';
      return '<div class="bl-row' + cls + '" data-uid="' + esc(x.id) + '">' + ctl +
        '<span class="u-avc">' + esc(ini) + "</span>" +
        '<div class="bl-info"><b>' + esc(name) + (x.reblocked && !done ? " · daha önce kayıtlı" : "") + "</b>" +
        '<div class="u-sub">' + esc(x.phone || "—") + " · IP: " + esc(x.ip || "—") + (x.email ? " · " + esc(x.email) : "") + " · " + esc(fmt(x.unblocked_at)) + "</div></div>" +
        (done ? "" : '<button class="u-red" data-ack1="' + esc(x.id) + '">Onayla</button>') + "</div>";
    }).join("");
    var btn = $("unbApprove");
    if (btn) btn.onclick = async function () {
      var ids = [].slice.call(document.querySelectorAll(".bl-chk:checked")).map(function (c2) { return c2.dataset.uid; });
      if (!ids.length) { miniToast("Onaylamak için en az bir kişi seçin", true); return; }
      btn.disabled = true;
      for (var i = 0; i < ids.length; i++) {
        var a = await c.rpc("admin_ack_unblocked", { p_id: ids[i] });
        if (a.error) { miniToast("Onaylanamadı: " + (a.error.message || a.error.code), true); btn.disabled = false; return; }
      }
      btn.disabled = false; miniToast("Onaylandı — bir daha aynı telefon/IP ile kullanılamaz");
      await showUnblocked(); await refreshBadges();
    };
    box.querySelectorAll("[data-ack1]").forEach(function (b) {
      b.onclick = async function () {
        b.disabled = true; var a = await c.rpc("admin_ack_unblocked", { p_id: b.dataset.ack1 });
        if (a.error) { b.disabled = false; miniToast("Onaylanamadı", true); return; }
        miniToast("Onaylandı"); await showUnblocked(); await refreshBadges();
      };
    });
  }

  /* ---------- 5) Unblockeds kırmızı uyarı rozeti ---------- */
  async function refreshBadges() {
    var c = sb(); if (!c) return;
    try {
      var r = await c.rpc("admin_list_unblocked");
      if (r.error) return;
      var n = (r.data || []).filter(function (x) { return x.reblocked && !x.approved_at; }).length;
      var b = $("blBadge");
      if (b) { b.textContent = String(n); b.classList.toggle("hidden", n === 0); }
    } catch (e) {}
  }

  /* ---------- 6) Aramalar Geçmişi ---------- */
  async function openHistory(id) {
    var u = U[id] || {};
    var name = u.full_name || u.username || "—";
    var m = modal('<button class="bl-x">✕</button><h3>Aramalar Geçmişi</h3><p class="bl-txt">' + esc(name) + "</p>" +
      '<div id="blHistBox"><div class="bl-empty">Yükleniyor…</div></div>' +
      '<div class="bl-btns" style="margin-top:16px"><button class="bl-ghost" data-b="prof">Profili Aç</button><button class="bl-red" data-b="close">Kapat</button></div>');
    m.querySelector(".bl-x").onclick = function () { m.remove(); };
    m.querySelector('[data-b="close"]').onclick = function () { m.remove(); };
    m.querySelector('[data-b="prof"]').onclick = function () { m.remove(); if (window.AdminProfile) window.AdminProfile.open(id); };
    var box = m.querySelector("#blHistBox");
    var c = sb();
    var r = await c.rpc("admin_user_calls", { p_id: id });
    if (r.error) { box.innerHTML = '<div class="bl-empty">Arama kaydı bulunamadı.</div>'; return; }
    var rows = r.data || [];
    if (!rows.length) { box.innerHTML = '<div class="bl-empty">Bu kullanıcının arama kaydı yok.</div>'; return; }
    box.innerHTML = rows.map(function (x) {
      return '<div class="bl-hist-row"><span>' + (x.kind === "video" ? "🎥" : "📞") + "</span><span>" + esc(x.kind === "video" ? "Video Görüşmesi" : "Telefon Görüşmesi") + "</span><span>" + esc(x.direction === "in" ? "Gelen" : "Giden") + "</span><span>" + esc(fmt(x.created_at)) + "</span></div>";
    }).join("");
  }

  window.AdminBL = {
    userRow: userRow, confirmDelete: confirmDelete, askBlacklist: askBlacklist,
    showBlacklist: showBlacklist, showUnblocked: showUnblocked,
    refreshBadges: refreshBadges, openHistory: openHistory
  };
  setTimeout(refreshBadges, 800);
})();
