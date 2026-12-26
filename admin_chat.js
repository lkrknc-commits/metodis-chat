/* Metodis B2B Chat - Adminle Chat (kullanici tarafi) v2
   - tum gecmis (complaint_messages)  - emoji tepkileri  - dosya + ses gonderme */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function fmt(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }
  function sb() { try { return window.P2PCloud && window.P2PCloud.client ? window.P2PCloud.client() : null; } catch (e) { return null; } }
  async function myId() { var c = sb(); if (!c) return null; try { var r = await c.auth.getUser(); return (r && r.data && r.data.user && r.data.user.id) || null; } catch (e) { return null; } }

  var RXN = ["👍","❤️","😂","😮","😢","😡","🔥","🎉","🙏","👏","✅","❌","⚠️","👀","💯","🤝","😍","🤔","😅","🙌","💪","⭐","📌","🛡️","😀","😊","😉","🙂","😐","😔","😭","🥳","🤯","😴","🤗","🍀","☕","🚀","💬","🔗","📎","⏰","📞","📹","🎤","🧾","📊","💡"];

  var S = { hasThread: false, lastCheck: 0, msgs: [], reacts: {}, sel: null, pending: null, rec: null, stream: null, chunks: [],
            signed: {}, timer: null, tid: null, busy: false };
  var EMO = RXN.slice(0, 24);

  /* ---------------- kabuk ---------------- */
  function build() {
    if ($("admChatModal")) return;
    var m = document.createElement("div");
    m.id = "admChatModal";
    m.className = "modal hidden";
    m.style.zIndex = "9600";
    m.innerHTML =
      '<div class="sheet" style="max-width:540px;display:flex;flex-direction:column;max-height:92vh">' +
        '<header class="sheet-head"><h2>\uD83D\uDEE1 Adminle Chat</h2>' +
          '<button class="icon-btn" id="admChatX" type="button">\u2715</button></header>' +
        '<div class="sheet-body" style="display:flex;flex-direction:column;gap:9px;min-height:0;flex:1 1 auto">' +
          '<div id="admChatList" style="flex:1 1 auto;min-height:180px;max-height:46vh;overflow-y:auto;' +
            'display:flex;flex-direction:column;gap:9px;padding:6px 4px"></div>' +
          '<div id="admChatMsg" class="tiny" style="display:none;color:#ff9b9b"></div>' +
          '<div id="admChatPend" style="display:flex;flex-wrap:wrap;gap:6px"></div>' +
          '<textarea id="admChatBody" rows="2" placeholder="Mesajınızı yazın…" ' +
            'style="width:100%;height:66px;min-height:66px;max-height:150px;resize:none;overflow:auto;' +
            'background:#0e1725;color:#e9f0fb;border:1px solid #2b3a55;border-radius:10px;padding:9px 11px;' +
            'font:inherit;font-size:13px;line-height:1.5;box-sizing:border-box"></textarea>' +
          '<div style="display:flex;align-items:center;gap:7px;justify-content:flex-end">' +
            '<span class="tiny" style="margin-right:auto;color:#6f839c">Enter = yeni satır</span>' +
            '<button class="icon-btn" id="admChatEmo" type="button" title="Emoji">\uD83D\uDE0A</button>' +
            '<button class="icon-btn" id="admChatFil" type="button" title="Dosya">\uD83D\uDCCE</button>' +
            '<button class="icon-btn" id="admChatVoc" type="button" title="Ses kaydı">\uD83C\uDFA4</button>' +
            '<button class="btn primary" id="admChatSend" type="button">Gönder</button>' +
          '</div>' +
          '<input type="file" id="admChatFile" hidden>' +
          '<p class="tiny" style="margin:0;color:#8fa5c0">Yazdığınız her mesaj yöneticiye iletilir; cevabı ve tepkileri burada görürsünüz.</p>' +
        '</div></div>';
    document.body.appendChild(m);
    $("admChatX").onclick = close;
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    $("admChatSend").onclick = send;
    $("admChatEmo").onclick = function (e) { e.stopPropagation(); emoPop($("admChatEmo"), function (em) { var t = $("admChatBody"); if (t) { t.value += em; t.focus(); grow(t); } }); };
    $("admChatFil").onclick = function () { $("admChatFile").click(); };
    $("admChatFile").onchange = function () { upload(this); };
    $("admChatVoc").onclick = function () { recToggle(); };
    $("admChatBody").addEventListener("input", function () { grow($("admChatBody")); });
    $("admChatBody").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  }
  function grow(el) { if (!el) return; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight + 2, 150) + "px"; }

  function open() {
    build();
    $("admChatModal").classList.remove("hidden");
    refresh();
    if (S.timer) clearInterval(S.timer);
    S.timer = setInterval(function () { if (!document.hidden) refresh(); }, 12000);
  }
  function close() {
    var m = $("admChatModal"); if (m) m.classList.add("hidden");
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
  }

  /* ---------------- emoji secici ---------------- */
  function emoPop(anchor, onPick) {
    var old = $("admEmoPop"); if (old) old.remove();
    var pop = document.createElement("div");
    pop.id = "admEmoPop";
    pop.style.cssText = "position:fixed;z-index:9700;background:#0f1a2b;border:1px solid #2b3a55;border-radius:12px;" +
      "padding:8px;display:grid;grid-template-columns:repeat(6,1fr);gap:4px;box-shadow:0 12px 30px rgba(0,0,0,.5);max-width:260px";
    pop.innerHTML = (window.__admEmoList || EMO).map(function (e) {
      return '<button type="button" data-e="' + e + '" style="background:transparent;border:0;font-size:19px;cursor:pointer;padding:2px">' + e + "</button>";
    }).join("");
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left - 100, window.innerWidth - 270)) + "px";
    pop.style.top = Math.max(8, r.top - pop.offsetHeight - 8) + "px";
    pop.querySelectorAll("button").forEach(function (b) {
      b.onclick = function () { pop.remove(); onPick(b.dataset.e); };
    });
    setTimeout(function () {
      document.addEventListener("click", function h(ev) {
        if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", h); }
      });
    }, 0);
  }

  /* ---------------- veri ---------------- */
  async function refresh() {
    var box = $("admChatList"); if (!box) return;
    var c = sb();
    if (!c) { box.innerHTML = '<p class="tiny">Bağlantı yok.</p>'; return; }
    var rows = [], msgs = [];
    try {
      var q = await c.from("complaints").select("id,body,created_at,admin_reply,answered_at,status").order("created_at", { ascending: true }).limit(100);
      if (!q.error) rows = q.data || [];
      if (rows.length && !S.hasThread) { S.hasThread = true; try { mountEntry(); } catch (e0) {} }
      var ids = rows.map(function (r) { return r.id; });
      if (ids.length) {
        var q2 = await c.from("complaint_messages")
          .select("id,complaint_id,author_role,body,file_url,file_name,file_kind,created_at")
          .in("complaint_id", ids).order("created_at", { ascending: true }).limit(500);
        if (!q2.error) msgs = q2.data || [];
        else box.setAttribute("data-err", q2.error.message || "");
      }
    } catch (e) { box.innerHTML = '<p class="tiny">Okunamadı: ' + esc(e && e.message) + '</p>'; return; }

    var out = [], seen = {};
    rows.forEach(function (r) {
      if (r.body) { out.push({ key: "c:" + r.id, role: "user", body: r.body, ts: r.created_at }); }
      if (r.admin_reply) { seen[r.id] = 1; }
    });
    msgs.forEach(function (m) {
      out.push({ key: "cm:" + m.id, role: m.author_role === "admin" ? "admin" : "user",
        body: m.body || "", ts: m.created_at, file_url: m.file_url, file_name: m.file_name, file_kind: m.file_kind });
    });
    var cmByComplaint = {};
    msgs.forEach(function (m) { if (m.complaint_id) cmByComplaint[m.complaint_id] = 1; });
    rows.forEach(function (r) {
      if (r.admin_reply && !cmByComplaint[r.id]) {
        out.push({ key: "r:" + r.id, role: "admin", body: r.admin_reply, ts: r.answered_at || r.created_at });
      }
    });
    out.sort(function (a, b) { return String(a.ts).localeCompare(String(b.ts)); });
    S.msgs = out;

    if (!out.length) { box.innerHTML = '<p class="tiny" style="text-align:center;padding:18px 0">Henüz mesaj yok. Aşağıdan yazabilirsiniz.</p>'; return; }

    var keys = out.map(function (m) { return m.key; });
    S.reacts = {};
    try {
      var q3 = await c.from("complaint_reactions").select("msg_key,emoji,reactor").in("msg_key", keys);
      if (!q3.error) (q3.data || []).forEach(function (x) {
        if (!S.reacts[x.msg_key]) S.reacts[x.msg_key] = {};
        if (!S.reacts[x.msg_key][x.emoji]) S.reacts[x.msg_key][x.emoji] = [];
        S.reacts[x.msg_key][x.emoji].push(x.reactor);
      });
    } catch (e) {}

    var me = await myId();
    var html = out.map(function (m) {
      var rc = S.reacts[m.key] || {};
      var chips = Object.keys(rc).map(function (e) {
        var mine = rc[e].indexOf(me) >= 0;
        return '<button type="button" class="rx' + (mine ? " mine" : "") + '" data-rx="' + esc(e) + '" data-k="' + esc(m.key) + '" ' +
          'style="font-size:12px;padding:2px 8px;border-radius:20px;background:' + (mine ? "#1d4a80" : "#0e1a2b") + ';border:1px solid ' + (mine ? "#3b82f6" : "#2a3d5c") + ';color:#e6edf7;cursor:pointer">' +
          esc(e) + " " + rc[e].length + "</button>";
      }).join("");
      var isMe = m.role !== "admin";
      var att = "";
      if (m.file_url) {
        var k = m.file_kind || "file";
        if (k === "voice") att = '<div class="adm-att" data-path="' + esc(m.file_url) + '" data-kind="voice"><span>🎤 Ses kaydı</span><audio controls preload="none" style="width:100%;margin-top:4px"></audio></div>';
        else if (k === "image") att = '<div class="adm-att" data-path="' + esc(m.file_url) + '" data-kind="image"><img alt="" style="max-width:200px;border-radius:8px;display:block"><span style="font-size:11px;color:#bcd4f0">🖼 ' + esc(m.file_name || "görsel") + '</span></div>';
        else att = '<div class="adm-att" data-path="' + esc(m.file_url) + '" data-kind="file"><span>📎 ' + esc(m.file_name || "dosya") + '</span></div>';
      }
      return '<div class="adm-rx-wrap" style="align-self:' + (isMe ? "flex-end" : "flex-start") + ';max-width:88%;display:flex;flex-direction:column;gap:4px">' +
        '<div style="background:' + (isMe ? "#1d3a63" : "#131d2e") + ';border:1px solid ' + (isMe ? "#2b4f80" : "#2b3a55") + ';' +
          'border-radius:12px;padding:9px 11px;font-size:13.5px;white-space:pre-wrap">' +
          (isMe ? "" : '<div style="font-size:11px;color:#8fd18f;font-weight:700;margin-bottom:3px">\uD83D\uDEE1 Admin</div>') +
          (m.body ? esc(m.body) : "") + att +
          '<div style="font-size:10.5px;color:#8fa5c0;margin-top:4px;text-align:' + (isMe ? "right" : "left") + '">' + esc(fmt(m.ts)) + "</div>" +
        '</div>' +
        '<div style="display:flex;gap:4px;flex-wrap:wrap;' + (isMe ? "justify-content:flex-end" : "") + '">' + chips +
          '<button type="button" class="rx add" data-rxp="' + esc(m.key) + '" title="Tepki ekle" ' +
          'style="font-size:12px;padding:1px 8px;border-radius:20px;background:#0e1a2b;border:1px solid #2a3d5c;color:#9db4d4;cursor:pointer">＋</button>' +
        '</div></div>';
    }).join("");
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;

    box.querySelectorAll("[data-rxp]").forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); emoPop(b, function (em) { react(b.dataset.rxp, em); }); };
    });
    box.querySelectorAll(".rx[data-rx]").forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); react(b.dataset.k, b.dataset.rx); };
    });
    signAtt(box);
  }

  async function signAtt(root) {
    var c = sb(); if (!c || !c.storage) return;
    var nodes = root.querySelectorAll(".adm-att[data-path]");
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], path = n.getAttribute("data-path");
      if (!path || n.getAttribute("data-signed") === "1") continue;
      n.setAttribute("data-signed", "1");
      try {
        var url = S.signed[path];
        if (!url) {
          var r = await c.storage.from("chat-files").createSignedUrl(path, 3600);
          url = (r && r.data && r.data.signedUrl) || "";
          if (url) S.signed[path] = url;
        }
        if (!url) { n.textContent = "Ek açılamadı"; continue; }
        var kind = n.getAttribute("data-kind");
        var media = n.querySelector("audio, img");
        if (media) media.src = url;
        n.onclick = function (u) { return function (e) { if (e.target.tagName === "AUDIO" || e.target.tagName === "IMG") return; window.open(u, "_blank"); }; }(url);
      } catch (e) { n.textContent = "Ek yüklenemedi"; }
    }
  }

  async function react(key, emoji) {
    var c = sb(); if (!c) return;
    var me = await myId(); if (!me) return;
    if (!S.reacts[key]) S.reacts[key] = {};
    var arr = S.reacts[key][emoji] || [];
    var has = arr.indexOf(me) >= 0;
    if (has) arr = arr.filter(function (x) { return x !== me; }); else arr.push(me);
    if (arr.length) S.reacts[key][emoji] = arr; else delete S.reacts[key][emoji];
    refresh();
    try {
      if (has) await c.from("complaint_reactions").delete().eq("msg_key", key).eq("emoji", emoji).eq("reactor", me);
      else await c.from("complaint_reactions").insert({ msg_key: key, emoji: emoji, reactor: me });
    } catch (e) {}
  }

  /* ---------------- ekler ---------------- */
  function pendChip() {
    var box = $("admChatPend"); if (!box) return;
    var p = S.pending;
    if (S.rec) { box.innerHTML = '<span class="tiny" style="color:#ffcf7a">● Kayıt sürüyor… <button type="button" id="admStop" class="btn ghost xs">Durdur ve ekle</button></span>'; $("admStop").onclick = recStop; return; }
    if (!p) { box.innerHTML = ""; return; }
    if (p.loading) { box.innerHTML = '<span class="tiny" style="color:#9db4d4">⏳ ' + esc(p.name || "dosya") + ' yükleniyor…</span>'; return; }
    box.innerHTML = '<span class="tiny" style="background:#16233a;border:1px solid #2a4a72;border-radius:8px;padding:3px 8px;color:#cfe0f5">' +
      (p.kind === "voice" ? "🎤 " : p.kind === "image" ? "🖼 " : "📎 ") + esc(p.name) +
      ' <button type="button" id="admPendX" style="background:none;border:0;color:#9db4d4;cursor:pointer">✕</button></span>';
    $("admPendX").onclick = function () { S.pending = null; pendChip(); };
  }

  async function uploadBlob(blob, kind, name) {
    var c = sb();
    if (!c || !c.storage) { err("Depolama bağlantısı yok"); return null; }
    var me = (await myId()) || "anon";
    var ext = kind === "voice" ? "webm" : (String(name || "").split(".").pop() || "bin").toLowerCase().slice(0, 8);
    var path = "complaints/" + me + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + ext;
    var up = await c.storage.from("chat-files").upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: false });
    if (up.error) {
      var m = String(up.error.message || up.error);
      if (/bucket/i.test(m)) m = "Depolama kovası yok — supabase_inbox_v4.sql çalıştırın";
      else if (/policy|permission|denied/i.test(m)) m = "Depolama izni yok — supabase_inbox_v4.sql çalıştırın";
      err("Yükleme başarısız: " + m); return null;
    }
    return { url: path, name: name || ("ses." + ext), kind: kind };
  }

  async function upload(inp) {
    var f = inp && inp.files && inp.files[0]; if (!f) return;
    var kind = /^image\//.test(f.type) ? "image" : "file";
    S.pending = { name: f.name, kind: kind, url: "", loading: true }; pendChip();
    var res = await uploadBlob(f, kind, f.name);
    inp.value = "";
    if (!res) { S.pending = null; pendChip(); return; }
    S.pending = res; pendChip();
  }

  async function recToggle() {
    if (S.rec) { recStop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { err("Tarayıcı ses kaydını desteklemiyor"); return; }
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      S.chunks = [];
      var mr = new MediaRecorder(S.stream);
      mr.ondataavailable = function (e) { if (e.data && e.data.size) S.chunks.push(e.data); };
      mr.onstop = async function () {
        var blob = new Blob(S.chunks, { type: mr.mimeType || "audio/webm" });
        if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); });
        S.stream = null; S.rec = null;
        if (!blob.size) { pendChip(); err("Kayıt boş"); return; }
        S.pending = { name: "ses.webm", kind: "voice", url: "", loading: true }; pendChip();
        var res = await uploadBlob(blob, "voice", "ses.webm");
        if (!res) { S.pending = null; pendChip(); return; }
        S.pending = res; pendChip();
      };
      mr.start(); S.rec = mr; pendChip();
    } catch (e) { err("Mikrofon açılamadı: " + ((e && e.message) || e)); }
  }
  function recStop() { if (S.rec && S.rec.state !== "inactive") S.rec.stop(); }

  function err(t) { var e = $("admChatMsg"); if (!e) return; e.textContent = t; e.style.display = t ? "block" : "none"; }

  /* ---------------- gonder ---------------- */
  async function send() {
    var ta = $("admChatBody"), b = $("admChatSend");
    if (!ta || !b || S.busy) return;
    var txt = (ta.value || "").trim();
    var pend = S.pending;
    err("");
    if (!txt && !(pend && pend.url)) { err("Mesaj yazın veya dosya ekleyin."); return; }

    /* aninda goster */
    var box = $("admChatList");
    if (box) {
      var d = document.createElement("div");
      d.style.cssText = "align-self:flex-end;max-width:88%;background:#1d3a63;border:1px solid #2b4f80;border-radius:12px;padding:9px 11px;font-size:13.5px;white-space:pre-wrap;opacity:.75";
      d.textContent = txt || "(dosya)";
      box.appendChild(d); box.scrollTop = box.scrollHeight;
    }
    ta.value = ""; grow(ta);
    S.pending = null; pendChip();

    S.busy = true; b.disabled = true; b.textContent = "…";
    try {
      var c = sb(); var me = await myId();
      if (!c || !me) throw new Error("Oturum bulunamadı");
      var q = await c.from("complaints").select("id,created_at").order("created_at", { ascending: false }).limit(1);
      var last = (q.data && q.data[0]) || null;
      if (!last) {
        if (!(window.P2PCloud && window.P2PCloud.sendComplaint)) throw new Error("Bağlantı yok");
        await window.P2PCloud.sendComplaint({ reporterName: "", reporterAvatar: "", targetId: "", targetName: "", targetEmail: "", targetPhone: "", body: txt });
      } else {
        var ins = { complaint_id: last.id, reporter_id: me, author_role: "user", body: txt };
        if (pend && pend.url) { ins.file_url = pend.url; ins.file_name = pend.name; ins.file_kind = pend.kind; }
        var r1 = await c.from("complaint_messages").insert(ins);
        if (r1.error) throw new Error(r1.error.message || r1.error.code);
        try { await c.from("complaints").update({ status: "open" }).eq("id", last.id); } catch (e2) {}
      }
      await refresh();
    } catch (e) {
      err("Gönderilemedi: " + ((e && e.message) || e));
    }
    S.busy = false; b.disabled = false; b.textContent = "Gönder";
  }

  /* ---------------- girdi ---------------- */
  async function checkThread() {
    var c = sb(); if (!c) return;
    try {
      var q = await c.from("complaints").select("id").limit(1);
      if (!q.error) S.hasThread = !!(q.data && q.data.length);
    } catch (e) {}
  }
  function mountEntry() {
    if (!S.hasThread) {
      var old0 = $("admChatEntry"); if (old0) old0.remove();
      if (Date.now() - (S.lastCheck || 0) > 20000) { S.lastCheck = Date.now(); checkThread().then(mountEntry); }
      return;
    }
    if ($("admChatEntry")) return;
    var host = document.querySelector("#chatList") || document.querySelector(".chat-list") ||
               (document.querySelector(".chat-item") ? document.querySelector(".chat-item").parentNode : null);
    if (!host) return;
    var li = document.createElement("li");
    li.id = "admChatEntry";
    li.className = "chat-item";
    li.style.cssText = "cursor:pointer;border-bottom:1px solid rgba(120,150,200,.18)";
    li.innerHTML = '<div class="avatar" style="display:grid;place-items:center;font-size:18px">\uD83D\uDEE1</div>' +
      '<div class="ci-main"><div class="ci-top"><span class="ci-name">Adminle Chat</span></div>' +
      '<div class="ci-sub">Şikayet, istek ve yönetici cevapları</div></div>';
    li.onclick = open;
    host.insertBefore(li, host.firstChild);
  }

  setInterval(mountEntry, 1500);
  document.addEventListener("DOMContentLoaded", mountEntry);
  window.P2PAdminChat = { open: open, close: close, refresh: refresh };
})();
