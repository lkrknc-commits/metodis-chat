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
    var b = $("lgGo");
    $("lgErr").classList.add("hidden");
    var mail = ($("lgMail").value || "").trim();
    var pass = $("lgPass").value || "";
    if (!mail || pass.length < 6) { $("lgErr").textContent = "E-posta ve sifre gerekli."; $("lgErr").classList.remove("hidden"); return; }
    if (!sb || !window.supabase) { $("lgErr").textContent = "Baglanti kurulamadi (Supabase yuklenemedi). Sayfayi yenileyin."; $("lgErr").classList.remove("hidden"); return; }
    b.disabled = true; b.textContent = "Giris\u2026";
    try {
      var r = await sb.auth.signInWithPassword({ email: mail, password: pass });
      if (r.error) { $("lgErr").textContent = "Giris basarisiz: " + r.error.message; $("lgErr").classList.remove("hidden"); return; }
      await enter(r.data.user);
    } catch (err) {
      $("lgErr").textContent = "Giris hatasi: " + String((err && err.message) || err);
      $("lgErr").classList.remove("hidden");
    } finally {
      b.disabled = false; b.textContent = "Giris Yap";
    }
  };
  $("lgPass").addEventListener("keydown", function (e) { if (e.key === "Enter") $("lgGo").click(); });
  $("lgOut").onclick = async function () { await sb.auth.signOut(); me = null; show("login"); };

  /* ---------------- sekmeler ---------------- */
  document.querySelectorAll(".tab").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
      ["users", "notify", "settings", "login_modes", "blacklist"].forEach(function (k) {
        var pn = $("pane-" + k); if (pn) pn.classList.toggle("hidden", k !== b.dataset.tab);
      });
      if (b.dataset.tab === "settings") fillSettings();
      if (b.dataset.tab === "login_modes") fillLoginModes();
      if (b.dataset.tab === "blacklist" && window.AdminBL) window.AdminBL.showBlacklist();
    };
  });

  /* ---------------- yükleme ---------------- */
  async function loadAll() {
    await Promise.all([loadUsers(), loadSettings(), loadNotices(), loadInvites()]);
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
        note("YEDEK YOL: liste profiles tablosundan okundu, e-posta bos. RPC hatasi -> " + (srvErr || "bos sonuc dondu") + " || tablo hatasi -> " + errText(fb.error));
      } else {
        note("Kullanici listesi alinamadi. RPC hatasi -> " + (srvErr || "yok") + " || tablo hatasi -> " + errText(fb.error));
        users = [];
      }
    } else { note(""); }
    drawUsers();
    if (window.AdminBL && window.AdminBL.refreshBadges) window.AdminBL.refreshBadges();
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

  try { localStorage.removeItem("adm_hidden_users"); } catch (e) {}

  /* Eski surumde "silinen" kullanicilar localStorage'da gizleniyordu; artik GIZLEME YOK.
     Panel her zaman Supabase'deki gercek listeyi (auth.users + profiles) gosterir. */
  function hiddenIds() {
    try { localStorage.removeItem("adm_hidden_users"); } catch (e) {}
    return [];
  }
  function markDeleted(id) { /* kaldirildi: silme kalici olarak Supabase'de yapilir */ }

  function drawUsers() {
    var q = ($("uSearch").value || "").toLowerCase().trim();
    var hid = hiddenIds();
    var rows = users.filter(function (u) {
      if (!q) return true;
      return [u.username, u.email, u.full_name].some(function (v) { return String(v || "").toLowerCase().indexOf(q) >= 0; });
    });
    var tb = $("uTable").querySelector("tbody");
    if (!rows.length) { tb.innerHTML = '<tr class="u-empty"><td>Kayıt yok</td></tr>'; return; }
    tb.innerHTML = rows.map(function (u) { return (window.AdminBL && window.AdminBL.userRow) ? window.AdminBL.userRow(u, me) : ""; }).join("");
  }

  $("uSearch").oninput = drawUsers;
  $("uReload").onclick = function () { loadUsers(); toast("Yenilendi"); };

  $("uTable").addEventListener("click", async function (e) {
    var b = e.target.closest("button[data-act]"); if (!b) return;
    var id = b.dataset.id, act = b.dataset.act;
    if (act === "hist") { b.disabled = false; if (window.AdminBL) window.AdminBL.openHistory(id); return; }
    b.disabled = true;
    try {
      if (act === "approve") { await setStatus(id, "approved"); toast("Kullanıcı onaylandı"); }
      else if (act === "reject") { await setStatus(id, "rejected"); toast("Kullanıcı reddedildi"); }
      else if (act === "admin") { await setRole(id, "admin"); toast("Admin yapıldı"); }
      else if (act === "user") { await setRole(id, "user"); toast("Admin yetkisi alındı"); }
      else if (act === "del") {
        if (window.AdminBL) { window.AdminBL.confirmDelete(id, b); return; }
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
  function nPlain(html){ var d=document.createElement("div"); d.innerHTML=html||""; return (d.textContent||"").replace(/\s+/g," ").trim(); }
  function nDate(ts){ try{ return new Date(ts).toLocaleString("tr-TR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}); }catch(e){ return String(ts||""); } }
  function nStatus(n){
    var now=Date.now(), start=Date.parse(n.scheduled_at||n.created_at||"")||0;
    var cnt=parseInt(n.repeat_count||1,10)||1, iv=parseInt(n.repeat_interval_minutes||0,10)||0;
    if(start>now) return "Zamanlandı: "+nDate(start);
    if(cnt>1 && iv>0){
      var k = (n.repeat_mode==="same_time")
        ? Math.floor((now-start)/(Math.max(1,Math.round(iv/1440))*86400000))
        : Math.floor((now-start)/(iv*60000));
      if(k<0) k=0;
      if(k<cnt) return "Yayında · "+(k+1)+"/"+cnt;
      return "Tamamlandı ("+cnt+"/"+cnt+")";
    }
    return "Yayınlandı";
  }
  async function loadNotices() {
    if (!$("nList")) return;
    var r = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(30);
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    var l = r.data || [];
    $("nList").innerHTML = l.length ? l.map(function (n) {
      var html = n.html || "";
      var txt = html ? nPlain(html) : (n.body || "");
      if (txt.length > 140) txt = txt.slice(0, 140) + "…";
      var hasMedia = /<img|<video/i.test(html);
      return '<div class="line n-row"><b>' + esc(n.title) + '</b>' +
        '<span class="t2">' + esc(txt) + '</span>' +
        (hasMedia ? '<span class="pill">medya</span>' : '') +
        '<span class="pill warn">' + esc(nStatus(n)) + '</span>' +
        '<span class="grow"></span>' +
        '<button class="btn bad xs" data-nact="del" data-nid="' + esc(n.id) + '">Sil</button></div>';
    }).join("") : '<div class="empty">Kayıt yok</div>';
  }
  async function nRemoveMedia(row) {
    try {
      var html = (row && (row.html || row.body)) || "";
      var re = /\/storage\/v1\/object\/(?:public|sign)\/notices\/([^"')\s?]+)/g, m, paths = [];
      while ((m = re.exec(html))) { try { paths.push(decodeURIComponent(m[1])); } catch (e) { paths.push(m[1]); } }
      if (paths.length) { try { await sb.storage.from("notices").remove(paths); } catch (e) {} }
    } catch (e) {}
  }
  if ($("nList")) $("nList").addEventListener("click", async function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-nact]") : null;
    if (!b) return;
    if (b.getAttribute("data-nact") !== "del") return;
    var id = b.getAttribute("data-nid");
    if (!window.confirm("Bu bildirim silinsin mi? Silinen bildirim kullanıcılara artık gösterilmez.")) return;
    b.disabled = true;
    var row = null;
    try { var rr = await sb.from("notifications").select("*").eq("id", id).maybeSingle(); if (rr && !rr.error) row = rr.data; } catch (e) {}
    var ok = false, lastErr = null;
    try {
      var rp = await sb.rpc("admin_delete_notice", { p_id: id });
      if (!rp.error) { ok = (rp.data !== false); }
      else { lastErr = rp.error; }
    } catch (e2) { lastErr = e2; }
    if (!ok) {
      var r = await sb.from("notifications").delete().eq("id", id).select("id");
      if (r.error) { fail(r.error); b.disabled = false; return; }
      if (!r.data || !r.data.length) {
        toast("Silinemedi: yetkiniz yok. Supabase'de supabase_fix_notifications_delete.sql dosyasını çalıştırın.", true);
        b.disabled = false; return;
      }
      ok = true;
    }
    await nRemoveMedia(row);
    toast("Bildirim silindi"); loadNotices();
  });

  async function nUpload(file) {
    var ext = (String(file.name || "").split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
    var path = "n_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8) + "." + ext;
    var r = await sb.storage.from("notices").upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (r.error) throw r.error;
    return sb.storage.from("notices").getPublicUrl(path).data.publicUrl;
  }

  (function () {
    var box = $("nBody"); if (!box) return;
    var bar = $("nRteBar"), lastImg = null;
    var EMOJIS = ["😀","😃","😄","😁","😆","😅","😂","🙂","😉","😊","😍","😘","😎","🤩","🤔","😐","😴","😢","😭","😡","👍","👎","👏","🙏","💪","👌","✌️","❤️","💙","💚","💛","🔥","✨","🎉","🎊","🎁","⭐","✅","❌","⚠️","📢","📣","🔔","📌","📷","🎬","🎵","💬","📱","💻","🖥","🌍","🚀","⏰","📅","💰","🛒","🏷️","🧾","📦","🔧","🛠","⚙️","📈","📉","☀️","🌙","🌧️","❄️","🍀"];
    function cmd(c, v) { try { document.execCommand(c, false, v == null ? null : v); } catch (e) {} box.focus(); }
    function sel() { try { return window.getSelection(); } catch (e) { return null; } }
    function saveRange() { var s = sel(); if (s && s.rangeCount && box.contains(s.anchorNode)) return s.getRangeAt(0).cloneRange(); return null; }
    function restoreRange(r) { if (!r) return; var s = sel(); if (!s) return; try { s.removeAllRanges(); s.addRange(r); } catch (e) {} }

    box.addEventListener("focus", function () { try { document.execCommand("styleWithCSS", false, true); } catch (e) {} });
    box.addEventListener("click", function (e) {
      var im = e.target && e.target.tagName === "IMG" ? e.target : null;
      if (lastImg && lastImg.classList) lastImg.classList.remove("nd-sel");
      lastImg = im;
      if (im) im.classList.add("nd-sel");
    });

    if (bar) bar.addEventListener("mousedown", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (b) e.preventDefault();
    });

    if (bar) bar.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-cmd]") : null;
      if (!b) return;
      cmd(b.getAttribute("data-cmd"));
    });

    var fSel = $("nFont"); if (fSel) fSel.onchange = function () { if (this.value) cmd("fontName", this.value); this.value = ""; };
    var sSel = $("nSize"); if (sSel) sSel.onchange = function () {
      var px = this.value; this.value = ""; if (!px) return;
      cmd("fontSize", "7");
      var fs = box.querySelectorAll('font[size="7"]');
      for (var i = 0; i < fs.length; i++) {
        var f = fs[i], sp = document.createElement("span");
        sp.style.fontSize = px + "px";
        while (f.firstChild) sp.appendChild(f.firstChild);
        f.parentNode.replaceChild(sp, f);
      }
    };
    var col = $("nColor"); if (col) col.onchange = function () { cmd("foreColor", this.value); };
    var bg = $("nBg"); if (bg) bg.onchange = function () { cmd("hiliteColor", this.value); };
    var hr = $("nHr"); if (hr) hr.onclick = function () { cmd("insertHorizontalRule"); };
    var cl = $("nClear"); if (cl) cl.onclick = function () { if (window.confirm("Editördeki içerik temizlensin mi?")) box.innerHTML = ""; };

    var ep = $("nEmojiPanel");
    if (ep) {
      ep.innerHTML = EMOJIS.map(function (x) { return '<button type="button" data-e="' + x + '">' + x + '</button>'; }).join("");
      ep.addEventListener("mousedown", function (e) { e.preventDefault(); });
      ep.addEventListener("click", function (e) {
        var b = e.target && e.target.closest ? e.target.closest("button[data-e]") : null; if (!b) return;
        box.focus(); cmd("insertText", b.getAttribute("data-e"));
      });
    }
    var eb = $("nEmojiBtn"); if (eb && ep) eb.onclick = function () { ep.classList.toggle("hidden"); };

    var fi = $("nFileImg"), fv = $("nFileVid");
    var ib = $("nImgBtn"), vb = $("nVidBtn");
    if (ib && fi) ib.onclick = function () { fi.click(); };
    if (vb && fv) vb.onclick = function () { fv.click(); };
    if (fi) fi.onchange = async function () {
      var f = fi.files && fi.files[0]; fi.value = ""; if (!f) return;
      toast("Resim yükleniyor…");
      try { var u = await nUpload(f); box.focus(); cmd("insertHTML", '<img src="' + u.replace(/"/g, "&quot;") + '" class="nd-img-center" alt="">'); toast("Resim eklendi"); }
      catch (err) { fail(err); }
    };
    if (fv) fv.onchange = async function () {
      var f = fv.files && fv.files[0]; fv.value = ""; if (!f) return;
      toast("Video yükleniyor…");
      try { var u = await nUpload(f); box.focus(); cmd("insertHTML", '<video src="' + u.replace(/"/g, "&quot;") + '" controls playsinline></video>'); toast("Video eklendi"); }
      catch (err) { fail(err); }
    };
    function setPos(cls) {
      if (!lastImg) { toast("Önce editördeki bir resme tıklayın", true); return; }
      ["nd-img-left","nd-img-right","nd-img-center","nd-img-full"].forEach(function (c) { lastImg.classList.remove(c); });
      lastImg.classList.add(cls);
    }
    var il = $("nImgLeft"), ir = $("nImgRight"), ic = $("nImgCenter"), ifu = $("nImgFull");
    if (il) il.onclick = function () { setPos("nd-img-left"); };
    if (ir) ir.onclick = function () { setPos("nd-img-right"); };
    if (ic) ic.onclick = function () { setPos("nd-img-center"); };
    if (ifu) ifu.onclick = function () { setPos("nd-img-full"); };

    var md = $("nRepeatMode"), un = $("nUnit"), wc = $("nWhen"), sa = $("nSchedAt");
    if (md && un) md.onchange = function () { if (this.value === "same_time") un.value = "1440"; };
    if (wc && sa) wc.onchange = function () { sa.disabled = this.value !== "sched"; };
    if (sa) sa.disabled = true;

    window.__nReset = function () {
      $("nTitle").value = ""; box.innerHTML = ""; lastImg = null;
      if (ep) ep.classList.add("hidden");
      if (wc) wc.value = "now"; if (sa) { sa.value = ""; sa.disabled = true; }
      if ($("nRepeatCount")) $("nRepeatCount").value = "1";
      if ($("nInterval")) $("nInterval").value = "1";
      if (un) un.value = "1"; if (md) md.value = "interval";
    };
  })();

  $("nSend").onclick = async function () {
    var t = ($("nTitle").value || "").trim();
    if (t.length < 2) { toast("Başlık gerekli", true); return; }
    var box = $("nBody");
    var html = (box.innerHTML || "").trim();
    var plain = nPlain(html);
    if (!plain && !/<img|<video/i.test(html)) { toast("Mesaj gerekli", true); return; }
    var body = plain.slice(0, 400) || null;

    var when = $("nWhen") ? $("nWhen").value : "now";
    var sched = null;
    if (when === "sched") {
      var v = ($("nSchedAt").value || ""); if (!v) { toast("Tarih ve saat seçin", true); return; }
      var d = new Date(v); if (isNaN(d.getTime())) { toast("Tarih geçersiz", true); return; }
      sched = d.toISOString();
    }
    var cnt = Math.max(1, Math.min(50, parseInt($("nRepeatCount") ? $("nRepeatCount").value : "1", 10) || 1));
    var iv = Math.max(1, parseInt($("nInterval") ? $("nInterval").value : "1", 10) || 1);
    var unit = parseInt($("nUnit") ? $("nUnit").value : "1", 10) || 1;
    var mode = ($("nRepeatMode") && $("nRepeatMode").value) || "interval";
    var ivMin = iv * unit;
    if (mode === "same_time") ivMin = Math.max(1, Math.round(ivMin / 1440)) * 1440;

    var payload = {
      title: t, body: body, audience: "all", kind: "info", created_by: me.id,
      html: html, scheduled_at: sched, repeat_count: cnt,
      repeat_interval_minutes: cnt > 1 ? ivMin : null, repeat_mode: mode
    };
    var r = await sb.from("notifications").insert(payload);
    if (r.error && /42703|PGRST204|column|schema/i.test(String(r.error.code || "") + " " + String(r.error.message || ""))) {
      r = await sb.from("notifications").insert({ title: t, body: body, audience: "all", kind: "info", created_by: me.id });
      if (!r.error) toast("Gönderildi — zamanlama ve HTML için supabase_notifications_v2.sql dosyasını çalıştırın", true);
    }
    if (r.error) { fail(r.error); return; }
    if (window.__nReset) window.__nReset();
    toast("Bildirim gönderildi"); loadNotices();
  };

  /* ---------------- sürüm ---------------- */
  var vRows = [], vEditId = null;
  var APK_FIXED = "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/app-release.apk";
  function vFmt(ver) { return String(ver || "").trim(); }
  function vValid(ver) { return /^(?:apk[\s._-]*)?v?\d+(\.\d+)*$/i.test(ver); }

  function vEditHTML(v) {
    return '<div class="line" style="flex-direction:column;align-items:stretch">' +
      '<div class="row" style="margin-bottom:0">' +
        '<label class="f grow" style="margin:0"><span>Sürüm adı</span>' +
          '<input id="veVer" value="' + esc(v.version) + '" placeholder="apk-17"></label>' +
        '<label class="f grow" style="margin:0"><span>APK bağlantısı</span>' +
          '<input id="veUrl" value="' + esc(v.url || APK_FIXED) + '" placeholder="https://…"></label>' +
      '</div>' +
      '<label class="f" style="margin:10px 0 0"><span>Notlar</span>' +
        '<input id="veNotes" value="' + esc(v.notes || "") + '"></label>' +
      '<div class="row" style="margin-bottom:0">' +
        '<label class="chk"><input type="checkbox" id="veForce"' + (v.force_update ? " checked" : "") + '> <span>Zorunlu güncelleme</span></label>' +
        '<label class="chk"><input type="checkbox" id="veCur"' + (v.is_current ? " checked" : "") + '> <span>Güncel sürüm</span></label>' +
      '</div>' +
      '<div class="row" style="margin:10px 0 0">' +
        '<button class="btn ok xs" data-vact="save" data-vid="' + esc(v.id) + '">Kaydet</button>' +
        '<button class="btn ghost xs" data-vact="cancel">Vazgeç</button>' +
      '</div>' +
    '</div>';
  }
  function vRowHTML(v) {
    if (v.id === vEditId) return vEditHTML(v);
    return '<div class="line"><b class="mono">' + esc(v.version) + '</b>' +
      (v.is_current ? '<span class="pill ok">güncel</span>' : '') +
      (v.force_update ? '<span class="pill warn">zorunlu</span>' : '') +
      (v.notes ? '<span class="t2">' + esc(v.notes) + '</span>' : '') +
      (v.url ? '<a class="mono" href="' + esc(v.url) + '" target="_blank" rel="noopener">indir</a>' : '') +
      '<span class="grow"></span>' +
      (v.is_current ? '' : '<button class="btn ghost xs" data-vact="cur" data-vid="' + esc(v.id) + '">Güncel yap</button>') +
      '<button class="btn ghost xs" data-vact="edit" data-vid="' + esc(v.id) + '">Düzenle</button>' +
      '<button class="btn bad xs" data-vact="del" data-vid="' + esc(v.id) + '">Sil</button>' +
      '</div>';
  }
  function vPaint() {
    if (!$("vList")) return;
    $("vList").innerHTML = vRows.length ? vRows.map(vRowHTML).join("") : '<div class="empty">Sürüm kaydı yok</div>';
  }
  async function loadVersions() {
    if (!$("vList")) return;
    var r = await sb.from("app_versions").select("id,version,url,notes,force_update,is_current,created_at").order("created_at", { ascending: false }).limit(50);
    if (r.error) { if (!missingSchema(r.error)) fail(r.error); return; }
    vRows = r.data || [];
    if (vEditId && !vRows.some(function (x) { return x.id === vEditId; })) vEditId = null;
    vPaint();
    try { var vu = $("vUrl"); if (vu && !vu.value.trim()) vu.value = APK_FIXED; } catch (e) {}
  }
  async function vMakeCurrent(id) {
    var r1 = await sb.from("app_versions").update({ is_current: false }).eq("is_current", true);
    if (r1.error) { fail(r1.error); return; }
    var r2 = await sb.from("app_versions").update({ is_current: true }).eq("id", id);
    if (r2.error) { fail(r2.error); return; }
    toast("Güncel sürüm değiştirildi"); await loadVersions();
  }
  async function vDelete(id) {
    var v = vRows.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    if (!window.confirm("«" + v.version + "» sürüm kaydı silinsin mi? Bu işlem geri alınamaz.")) return;
    var r = await sb.from("app_versions").delete().eq("id", id);
    if (r.error) { fail(r.error); return; }
    if (v.is_current) {
      var rest = vRows.filter(function (x) { return x.id !== id; });
      if (rest.length) {
        var r2 = await sb.from("app_versions").update({ is_current: true }).eq("id", rest[0].id);
        if (r2.error) { fail(r2.error); }
      }
    }
    vEditId = null;
    toast("Sürüm silindi"); await loadVersions();
  }
  async function vSave(id) {
    var ver = vFmt($("veVer").value);
    if (!vValid(ver)) { toast("Sürüm biçimi: 1.2.3 veya apk-15", true); return; }
    var cur = !!$("veCur").checked;
    if (cur) {
      var r0 = await sb.from("app_versions").update({ is_current: false }).eq("is_current", true);
      if (r0.error) { fail(r0.error); return; }
    }
    var r = await sb.from("app_versions").update({
      version: ver,
      url: ($("veUrl").value || "").trim() || APK_FIXED,
      notes: ($("veNotes").value || "").trim() || null,
      force_update: !!$("veForce").checked,
      is_current: cur
    }).eq("id", id);
    if (r.error) {
      if (/duplicate|unique|23505/i.test(String(r.error.code || "") + " " + String(r.error.message || ""))) {
        toast("Bu sürüm adı zaten var: " + ver, true);
      } else { fail(r.error); }
      return;
    }
    vEditId = null;
    toast("Sürüm güncellendi"); await loadVersions();
  }
  if ($("vList")) {
    $("vList").addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("[data-vact]") : null;
      if (!b) return;
      var act = b.getAttribute("data-vact"), id = b.getAttribute("data-vid") || "";
      if (act === "edit") { vEditId = id; vPaint(); }
      else if (act === "cancel") { vEditId = null; vPaint(); }
      else if (act === "save") { vSave(id); }
      else if (act === "del") { vDelete(id); }
      else if (act === "cur") { vMakeCurrent(id); }
    });
  }
  if ($("vAdd")) {
  $("vAdd").onclick = async function () {
    var ver = vFmt($("vVer").value);
    if (!vValid(ver)) { toast("Sürüm biçimi: 1.2.3 veya apk-15", true); return; }
    await sb.from("app_versions").update({ is_current: false }).eq("is_current", true);
    var r = await sb.from("app_versions").insert({
      version: ver, url: ($("vUrl").value || "").trim() || APK_FIXED,
      notes: ($("vNotes").value || "").trim() || null,
      force_update: !!$("vForce").checked, is_current: true, created_by: me.id
    });
    if (r.error) {
      if (/duplicate|unique|23505/i.test(String(r.error.code || "") + " " + String(r.error.message || ""))) {
        toast("Bu sürüm adı zaten var: " + ver, true);
      } else { fail(r.error); }
      return;
    }
    $("vVer").value = ""; $("vUrl").value = APK_FIXED; $("vNotes").value = ""; $("vForce").checked = false;
    toast("Sürüm yayınlandı"); loadVersions();
  };
  }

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

  /* ---------------- giris modlari ---------------- */
  function lmVal(k) { var lm = (settings && settings.login_modes) || {}; return lm[k] !== false; }
  function fillLoginModes() {
    var m = { lmEmail: "email", lmPhone: "phone", lmGoogle: "google", lmLinkedin: "linkedin", lmTelegram: "telegram", lmQr: "qr" };
    Object.keys(m).forEach(function (id) { var e = $(id); if (e) e.checked = lmVal(m[id]); });
  }
  (function () {
    var sv = $("lmSave"); if (!sv) return;
    sv.onclick = async function () {
      var now = new Date().toISOString();
      function ck(id, def) { var e = $(id); return e ? !!e.checked : def; }
      var val = { email: ck("lmEmail", true), phone: ck("lmPhone", true), google: ck("lmGoogle", true), linkedin: ck("lmLinkedin", true), telegram: ck("lmTelegram", true), qr: ck("lmQr", true) };
      sv.disabled = true;
      try {
        var r = await sb.from("app_settings").upsert([{ key: "login_modes", value: val, updated_at: now, updated_by: me ? me.id : null }], { onConflict: "key" });
        if (r.error) { fail(r.error); return; }
        settings.login_modes = val;
        toast("Giris modlari kaydedildi");
        await loadSettings();
      } catch (e) { fail(e); } finally { sv.disabled = false; }
    };
  })();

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

/* onay ayari + kirmizi sayac */
(function(){try{if(document.getElementById("approvalUiJs"))return;var s=document.createElement("script");s.id="approvalUiJs";s.src="approval_ui.js?v=1";document.body.appendChild(s);}catch(e){}})();
