
/* Metodis — sohbet listesi duzeltmeleri
   1) Sohbeti ACMADAN listeden silme (cop kutusu)
   2) Admin satiri: app.js listeyi silse bile AYNI karede geri konur (titreme biter) */
(function () {
  "use strict";
  var K = { contacts: "p2p_contacts", msgs: "p2p_msgs", unread: "p2p_unread", groups: "p2p_groups" };
  var HIDE_KEY = "p2p_admin_gizli";

  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function gizliMi() { return get(HIDE_KEY, false) === true; }

  function silBtn(li, fn) {
    if (li.querySelector(".cf-del")) return;
    var b = document.createElement("button");
    b.className = "cf-del";
    b.type = "button";
    b.title = "Sohbeti sil";
    b.textContent = "\uD83D\uDDD1";
    b.style.cssText = "position:absolute;right:6px;top:50%;transform:translateY(-50%);" +
      "width:30px;height:30px;border-radius:50%;border:0;background:rgba(0,0,0,.45);" +
      "color:#fff;font-size:14px;line-height:30px;text-align:center;cursor:pointer;z-index:5;padding:0";
    b.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(li); });
    li.style.position = "relative";
    li.appendChild(b);
  }

  /* ---------- normal sohbet silme ---------- */
  function normalSil(li) {
    var cid = li.dataset.cid;
    if (!cid) return;
    var ad = (li.querySelector(".ci-name") || li.querySelector(".name") || {}).textContent || "Sohbet";
    if (!confirm("\"" + ad.trim() + "\" sohbeti silinsin mi?\n\nBu cihazdan silinir; karsi taraf etkilenmez.")) return;
    var contacts = get(K.contacts, {}), msgs = get(K.msgs, {}), unread = get(K.unread, {}), groups = get(K.groups, {});
    if (cid.indexOf("g:") === 0) delete groups[cid.slice(2)]; else delete contacts[cid];
    delete msgs[cid]; delete unread[cid];
    set(K.contacts, contacts); set(K.groups, groups); set(K.msgs, msgs); set(K.unread, unread);
    li.remove();
    try { if (window.P2PRefresh) window.P2PRefresh(); } catch (e) {}
    setTimeout(function () {
      var hala = document.querySelector('#chatList .chat-item[data-cid="' + cid + '"]');
      if (hala) location.reload();
    }, 400);
  }

  /* ---------- admin satiri ---------- */
  function adminSil(li) {
    if (!confirm("\"Adminle Chat\" listeden kaldirilsin mi?\n\nProfil sekmesindeki \"Geri getir\" dugmesiyle donebilir.")) return;
    set(HIDE_KEY, true);
    li.remove();
  }

  function yeniAdminSatiri() {
    var li = document.createElement("li");
    li.id = "admChatEntry";
    li.className = "chat-item";
    li.style.cssText = "cursor:pointer;border-bottom:1px solid rgba(120,150,200,.18)";
    li.innerHTML = '<div class="avatar" style="display:grid;place-items:center;font-size:18px">\uD83D\uDEE1</div>' +
      '<div class="ci-main"><div class="ci-top"><span class="ci-name">Adminle Chat</span></div>' +
      '<div class="ci-sub">Sikayet, istek ve yonetici cevaplari</div></div>';
    li.addEventListener("click", function () {
      try { if (window.P2PAdminChat) window.P2PAdminChat.open(); } catch (e) {}
    });
    silBtn(li, adminSil);
    return li;
  }

  /* app.js listeyi bosalttigi ANDA geri koyar (mikro gorev = boyamadan once) */
  function adminTut() {
    var mevcut = document.getElementById("admChatEntry");
    if (gizliMi()) { if (mevcut && mevcut.parentNode) mevcut.parentNode.removeChild(mevcut); return; }
    var ul = document.getElementById("chatList");
    if (!ul) return;
    if (mevcut && mevcut.parentNode === ul) { silBtn(mevcut, adminSil); return; }
    if (mevcut && mevcut.parentNode) mevcut.parentNode.removeChild(mevcut);
    var li = yeniAdminSatiri();
    ul.insertBefore(li, ul.firstChild || null);
  }

  function normalTara() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var lis = ul.querySelectorAll("li.chat-item");
    for (var i = 0; i < lis.length; i++) {
      var li = lis[i];
      if (li.id === "admChatEntry") continue;
      if (li.dataset && li.dataset.cid) silBtn(li, normalSil);
    }
  }

  /* ---------- profilde "geri getir" ---------- */
  function profilSatiri() {
    if (document.getElementById("cfAdminRestore")) return;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return;
    var d = document.createElement("div");
    d.id = "cfAdminRestore";
    d.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;" +
      "padding:10px 4px;border-top:1px solid rgba(120,150,200,.18)";
    d.innerHTML = '<span>Adminle Chat satiri</span>' +
      '<span><button class="btn ghost" id="cfAdminRestoreBtn" type="button">Geri getir</button></span>';
    tab.appendChild(d);
    document.getElementById("cfAdminRestoreBtn").addEventListener("click", function () {
      set(HIDE_KEY, false);
      adminTut(); normalTara();
      alert("Adminle Chat satiri sohbetler listesine geri getirildi.");
    });
  }

  function basla() {
    try {
      new MutationObserver(function () { adminTut(); })
        .observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    setInterval(function () { adminTut(); normalTara(); profilSatiri(); }, 1200);
    adminTut(); normalTara(); profilSatiri();
  }

  window.P2PChatFixes = { duzelt: function () { adminTut(); normalTara(); }, adminGoster: function () { set(HIDE_KEY, false); adminTut(); } };
  if (document.readyState === "complete") setTimeout(basla, 800);
  else window.addEventListener("load", function () { setTimeout(basla, 800); });
})();
