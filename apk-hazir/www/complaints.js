/* Metodis B2B Chat — Kullanici sikayet modulu (5 dil) */
(function () {
  "use strict";
  var T = {
    tr: { btn: "\u26a0\ufe0f \u015eikayet Et", title: "\u015eikayet Et", sub: "A\u015fa\u011f\u0131daki bilgiler otomatik dolduruldu. Devam\u0131n\u0131 siz yaz\u0131n.", to: "G\u00f6nder", cancel: "Vazge\u00e7", sent: "\u015eikayetiniz admin'e iletildi.", err: "G\u00f6nderilemedi: ", req: "\u015eikayet metnini yaz\u0131n.", also: "\u015eikayet et", alsoSub: "(admin'e bildirilir)" },
    en: { btn: "\u26a0\ufe0f Report user", title: "Report user", sub: "Details were filled in automatically. Please write the rest.", to: "Send", cancel: "Cancel", sent: "Your report was sent to the admin.", err: "Could not send: ", req: "Please write your report.", also: "Report", alsoSub: "(notifies the admin)" },
    de: { btn: "\u26a0\ufe0f Nutzer melden", title: "Nutzer melden", sub: "Die Angaben wurden automatisch ausgef\u00fcllt. Bitte erg\u00e4nzen Sie den Rest.", to: "Senden", cancel: "Abbrechen", sent: "Ihre Meldung wurde an den Admin gesendet.", err: "Senden fehlgeschlagen: ", req: "Bitte schreiben Sie Ihre Meldung.", also: "Melden", alsoSub: "(an Admin gesendet)" },
    ru: { btn: "\u26a0\ufe0f \u041f\u043e\u0436\u0430\u043b\u043e\u0432\u0430\u0442\u044c\u0441\u044f", title: "\u041f\u043e\u0436\u0430\u043b\u043e\u0432\u0430\u0442\u044c\u0441\u044f", sub: "\u0414\u0430\u043d\u043d\u044b\u0435 \u0437\u0430\u043f\u043e\u043b\u043d\u0435\u043d\u044b \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u0435\u0441\u043a\u0438. \u0414\u043e\u043f\u0438\u0448\u0438\u0442\u0435 \u043e\u0441\u0442\u0430\u043b\u044c\u043d\u043e\u0435.", to: "\u041e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c", cancel: "\u041e\u0442\u043c\u0435\u043d\u0430", sent: "\u0416\u0430\u043b\u043e\u0431\u0430 \u043e\u0442\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0430 \u0430\u0434\u043c\u0438\u043d\u0443.", err: "\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c: ", req: "\u041e\u043f\u0438\u0448\u0438\u0442\u0435 \u0441\u0443\u0442\u044c \u0436\u0430\u043b\u043e\u0431\u044b.", also: "\u041f\u043e\u0436\u0430\u043b\u043e\u0432\u0430\u0442\u044c\u0441\u044f", alsoSub: "(\u0430\u0434\u043c\u0438\u043d\u0443)" },
    zh: { btn: "\u26a0\ufe0f \u4e3e\u62a5\u7528\u6237", title: "\u4e3e\u62a5\u7528\u6237", sub: "\u4fe1\u606f\u5df2\u81ea\u52a8\u586b\u5199\uff0c\u8bf7\u8865\u5145\u5176\u4f59\u5185\u5bb9\u3002", to: "\u53d1\u9001", cancel: "\u53d6\u6d88", sent: "\u4e3e\u62a5\u5df2\u53d1\u9001\u7ed9\u7ba1\u7406\u5458\u3002", err: "\u53d1\u9001\u5931\u8d25\uff1a", req: "\u8bf7\u586b\u5199\u4e3e\u62a5\u5185\u5bb9\u3002", also: "\u4e3e\u62a5", alsoSub: "(\u901a\u77e5\u7ba1\u7406\u5458)" }
  };
  function lang() {
    var l = "";
    try { l = localStorage.getItem("p2p_lang") || ""; } catch (e) {}
    if (!l) { try { l = document.documentElement.lang || ""; } catch (e) {} }
    l = String(l).toLowerCase().slice(0, 2);
    return T[l] ? l : "tr";
  }
  function t() { return T[lang()]; }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  var target = null;

  function myProf() {
    try { return JSON.parse(localStorage.getItem("p2p_profile") || localStorage.getItem("p2p_prof") || "null"); } catch (e) { return null; }
  }
  function shortUrl(u) {
    u = String(u || "");
    return (u.length <= 380 && /^https?:\/\//i.test(u)) ? u : "";
  }



  function contactOf(id) {
    try { var c = JSON.parse(localStorage.getItem("p2p_contacts") || "{}"); return c[id] || null; } catch (e) { return null; }
  }

  function open(cid) {
    var c = contactOf(cid) || {};
    target = {
      id: cid,
      name: c.nick || c.name || cid,
      email: c.email || "",
      phone: c.phone || "",
      avatar: c.avatar || ""
    };
    var old = el("cmpModal"); if (old) old.remove();
    var L = t();
    var pre = "\u015eikayet: ";
    var box = document.createElement("div");
    box.id = "cmpModal";
    box.className = "modal";
    box.style.zIndex = "9700";
    box.innerHTML =
      '<div class="sheet glass" style="max-width:520px">' +
        '<header class="sheet-head"><h2>' + L.title + "</h2>" +
          '<button class="icon-btn" id="cmpX">\u2715</button></header>' +
        '<div class="sheet-body">' +
          '<p class="hint" style="margin:0 0 10px;font-size:12.5px">' + L.sub + "</p>" +
          '<label class="field"><span>Ad Soyad</span><input id="cmpName" value="' + esc(target.name) + '"></label>' +
          '<label class="field"><span>E-posta</span><input id="cmpMail" value="' + esc(target.email) + '" inputmode="email"></label>' +
          '<label class="field"><span>Telefon</span><input id="cmpPhone" value="' + esc(target.phone) + '" inputmode="tel"></label>' +
          '<label class="field"><span>' + L.title + "</span>" +
            '<textarea id="cmpBody" rows="5" style="resize:vertical"></textarea></label>' +
          '<p class="err hidden" id="cmpErr" style="margin:6px 0 0"></p>' +
          '<div class="confirm-row" style="margin-top:12px">' +
            '<button class="btn ghost" id="cmpCancel">' + L.cancel + "</button>" +
            '<button class="btn primary" id="cmpSend">' + L.to + "</button>" +
          "</div>" +
        "</div>" +
      "</div>";
    document.body.appendChild(box);
    box.classList.remove("hidden");
    var body = el("cmpBody");
    body.value = pre;
    body.focus();
    try { body.setSelectionRange(pre.length, pre.length); } catch (e) {}
    el("cmpX").onclick = close;
    el("cmpCancel").onclick = close;
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    el("cmpSend").onclick = send;
  }
  function close() { var m = el("cmpModal"); if (m) m.remove(); }

  async function send() {
    var L = t();
    var err = el("cmpErr"), b = el("cmpSend");
    err.classList.add("hidden");
    var body = (el("cmpBody").value || "").trim();
    if (body.length < 8) { err.textContent = L.req; err.classList.remove("hidden"); return; }
    b.disabled = true; b.textContent = "\u2026";
    try {
      var mp = myProf() || {};
      await window.P2PCloud.sendComplaint({
        reporterName: mp.nick || mp.full_name || mp.username || "",
        reporterAvatar: shortUrl(mp.avatar || ""),
        targetId: target ? target.id : "",
        targetName: el("cmpName").value,
        targetAvatar: shortUrl((target && target.avatar) || ""),
        targetEmail: el("cmpMail").value,
        targetPhone: el("cmpPhone").value,
        body: body
      });
      close();
      try { if (window.toastMsg) window.toastMsg(L.sent, "ok"); } catch (e) {}
      var tm = document.getElementById("toasts");
      if (tm) { var d = document.createElement("div"); d.className = "toast"; d.textContent = L.sent; tm.appendChild(d); setTimeout(function () { d.remove(); }, 3200); }
    } catch (e) {
      err.textContent = L.err + ((e && e.message) || e);
      err.classList.remove("hidden");
    }
    b.disabled = false; b.textContent = L.to;
  }

  function currentCid() {
    try {
      if (window.__p2pActiveChat) return window.__p2pActiveChat;
      var li = document.querySelector(".chat-item.active");
      if (li && li.dataset && li.dataset.cid) return li.dataset.cid;
      var im = el("infoModal");
      if (im && im.dataset && im.dataset.cid) return im.dataset.cid;
      if (window.S && window.S.activeChat) return window.S.activeChat;
    } catch (e) {}
    return "";
  }

  /* --- sohbet basligina "Admine sikayet et" --- */
  function injectChatBtn() {
    var tools = document.querySelector(".chat-tools");
    if (!tools) return;
    var b = el("cmpChatBtn");
    if (!b) {
      b = document.createElement("button");
      b.id = "cmpChatBtn"; b.type = "button";
      b.className = "icon-btn";
      b.textContent = "\u26a0\ufe0f";
      b.onclick = function () { var cid = currentCid(); if (cid) open(cid); };
      tools.insertBefore(b, tools.firstChild);
    }
    b.title = t().btn;
  }

  /* --- kisi bilgi panelinde buton --- */
  function injectInfoBtn() {
    var body = el("infoBody");
    if (!body) return;
    var b = el("cmpOpenBtn");
    if (!b) {
      b = document.createElement("button");
      b.id = "cmpOpenBtn"; b.type = "button";
      b.className = "btn ghost block";
      b.style.cssText = "margin-top:8px;border-color:rgba(251,191,36,.45);color:#ffd48a";
      b.onclick = function () { var cid = currentCid(); if (cid) open(cid); };
      body.appendChild(b);
    }
    b.textContent = t().btn;
  }

  /* --- engelleme onay kutusuna "sikayet et" --- */
  function injectBlockCheck() {
    var m = el("deleteContactModal");
    if (!m || el("cmpAlso")) return;
    var row = m.querySelector(".confirm-row");
    if (!row) return;
    var L = t();
    var w = document.createElement("label");
    w.id = "cmpAlsoWrap";
    w.style.cssText = "display:flex;align-items:center;gap:8px;margin:10px 0 0;font-size:13px;color:#ffd48a";
    w.innerHTML = '<input type="checkbox" id="cmpAlso" style="width:16px;height:16px"> <span>' + L.also +
      " <small style='color:#93a4bd'>" + L.alsoSub + "</small></span>";
    row.parentNode.insertBefore(w, row);
  }

  setInterval(function () { injectChatBtn(); injectInfoBtn(); injectBlockCheck(); }, 1000);
  window.P2PComplaint = { open: open, close: close, lang: lang, currentCid: currentCid };
  document.addEventListener("DOMContentLoaded", function () {
    injectChatBtn(); injectInfoBtn(); injectBlockCheck();
  });
})();
