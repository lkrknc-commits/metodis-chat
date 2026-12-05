/* Metodis B2B Chat - Adminle Chat (kullanici tarafi) */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function prof() {
    try { return JSON.parse(localStorage.getItem("p2p_profile") || localStorage.getItem("p2p_prof") || "null") || {}; } catch (e) { return {}; }
  }
  function fmt(iso) {
    try { return new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
    catch (e) { return ""; }
  }

  var timer = null;

  function build() {
    if ($("admChatModal")) return;
    var m = document.createElement("div");
    m.id = "admChatModal";
    m.className = "modal hidden";
    m.style.zIndex = "9600";
    m.innerHTML =
      '<div class="sheet glass" style="max-width:520px">' +
        '<header class="sheet-head"><h2>\uD83D\uDEE1 Adminle Chat</h2>' +
          '<button class="icon-btn" id="admChatX" type="button">\u2715</button></header>' +
        '<div class="sheet-body" style="display:flex;flex-direction:column;gap:10px">' +
          '<div id="admChatList" style="max-height:46vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px"></div>' +
          '<div id="admChatMsg" class="tiny" style="display:none;color:#ff9b9b"></div>' +
          '<div style="display:flex;gap:8px;align-items:flex-end">' +
            '<textarea id="admChatBody" rows="2" placeholder="Mesajınızı yazın…" ' +
              'style="flex:1;resize:vertical;background:#0e1725;color:#e9f0fb;border:1px solid #2b3a55;border-radius:10px;padding:9px 11px"></textarea>' +
            '<button class="btn primary" id="admChatSend" type="button">Gönder</button>' +
          '</div>' +
          '<p class="tiny" style="margin:0;color:#8fa5c0">Yazdığınız her mesaj yöneticiye şikayet/istek olarak iletilir; cevabı burada görürsünüz.</p>' +
        '</div></div>';
    document.body.appendChild(m);
    $("admChatX").onclick = close;
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    $("admChatSend").onclick = send;
    $("admChatBody").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    });
  }

  function open() {
    build();
    $("admChatModal").classList.remove("hidden");
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(refresh, 20000);
  }
  function close() {
    var m = $("admChatModal"); if (m) m.classList.add("hidden");
    if (timer) { clearInterval(timer); timer = null; }
  }

  async function refresh() {
    var box = $("admChatList"); if (!box) return;
    if (!(window.P2PCloud && window.P2PCloud.myComplaints)) {
      box.innerHTML = '<p class="tiny">Bağlantı yok.</p>'; return;
    }
    var rows = [];
    try { rows = await window.P2PCloud.myComplaints(); } catch (e) { rows = []; }
    rows = (rows || []).slice().sort(function (x, y) {
      return String(x.created_at || "").localeCompare(String(y.created_at || ""));
    });
    if (!rows.length) {
      box.innerHTML = '<p class="tiny" style="text-align:center;padding:18px 0">Henüz mesaj yok. Aşağıdan yazabilirsiniz.</p>';
      return;
    }
    var out = "";
    rows.forEach(function (r) {
      out += '<div style="align-self:flex-end;max-width:88%;background:#1d3a63;border:1px solid #2b4f80;' +
             'border-radius:12px 12px 4px 12px;padding:9px 11px;font-size:13.5px;white-space:pre-wrap">' +
             esc(r.body || "") +
             '<div style="font-size:10.5px;color:#9db6d6;margin-top:4px;text-align:right">' + esc(fmt(r.created_at)) + "</div></div>";
      if (r.admin_reply) {
        out += '<div style="align-self:flex-start;max-width:88%;background:#131d2e;border:1px solid #2b3a55;' +
               'border-radius:12px 12px 12px 4px;padding:9px 11px;font-size:13.5px;white-space:pre-wrap">' +
               '<div style="font-size:11px;color:#8fd18f;font-weight:700;margin-bottom:3px">\uD83D\uDEE1 Admin</div>' +
               esc(r.admin_reply) +
               '<div style="font-size:10.5px;color:#8fa5c0;margin-top:4px">' + esc(fmt(r.answered_at || r.created_at)) + "</div></div>";
      }
    });
    box.innerHTML = out;
    box.scrollTop = box.scrollHeight;
  }

  async function send() {
    var ta = $("admChatBody"), b = $("admChatSend"), err = $("admChatMsg");
    if (!ta || !b) return;
    var txt = (ta.value || "").trim();
    err.style.display = "none";
    if (txt.length < 2) { err.textContent = "Mesaj çok kısa."; err.style.display = "block"; return; }
    if (!(window.P2PCloud && window.P2PCloud.sendComplaint)) { err.textContent = "Bağlantı yok."; err.style.display = "block"; return; }
    b.disabled = true; b.textContent = "…";
    try {
      var p = prof();
      await window.P2PCloud.sendComplaint({
        reporterName: p.nick || p.full_name || p.username || "",
        reporterAvatar: "",
        targetId: "",
        targetName: "",
        targetEmail: "",
        targetPhone: "",
        body: txt
      });
      ta.value = "";
      await refresh();
    } catch (e) {
      err.textContent = "Gönderilemedi: " + ((e && e.message) || e);
      err.style.display = "block";
    }
    b.disabled = false; b.textContent = "Gönder";
  }

  function mountEntry() {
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
