
/* Metodis — sohbet listesi duzeltmeleri
   1) Sohbeti ACMADAN listeden silme (cop kutusu)
   2) Admin/destek satirinin kaybolup geri gelmesini durdurma + silinebilmesi */
(function () {
  "use strict";
  var K = { contacts: "p2p_contacts", msgs: "p2p_msgs", unread: "p2p_unread", groups: "p2p_groups" };
  var HIDE_KEY = "p2p_admin_hide";   // { size: "...", ts: 123 }

  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function imza(el) { return ((el.textContent || "").replace(/\s+/g, " ").trim()).slice(0, 200); }

  function adminSatirMi(li) { return li && li.classList.contains("chat-item") && !li.dataset.cid; }

  function silBtnEkle(li) {
    if (li.querySelector(".cf-del")) return;
    var b = document.createElement("button");
    b.className = "cf-del";
    b.type = "button";
    b.title = "Sohbeti sil";
    b.textContent = "\uD83D\uDDD1";
    b.style.cssText = "position:absolute;right:6px;top:50%;transform:translateY(-50%);" +
      "width:30px;height:30px;border-radius:50%;border:0;background:rgba(0,0,0,.45);" +
      "color:#fff;font-size:14px;line-height:30px;text-align:center;cursor:pointer;z-index:5;padding:0";
    b.addEventListener("click", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      sil(li);
    });
    li.style.position = "relative";
    li.appendChild(b);
  }

  function sil(li) {
    var cid = li.dataset.cid;
    var ad = (li.querySelector(".name") || {}).textContent || "Sohbet";
    if (!confirm("\"" + ad.trim() + "\" sohbeti silinsin mi?\n\nBu cihazdan silinir; karsi taraf etkilenmez.")) return;
    if (!cid) {                       // admin / destek satiri
      set(HIDE_KEY, { size: imza(li), ts: Date.now() });
      li.style.display = "none";
      return;
    }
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

  function duzelt() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var lis = ul.querySelectorAll("li.chat-item");
    var hide = get(HIDE_KEY, null);
    for (var i = 0; i < lis.length; i++) {
      var li = lis[i];
      if (adminSatirMi(li)) {
        if (hide && hide.size === imza(li)) { li.style.display = "none"; continue; }
        if (hide && hide.size !== imza(li)) { try { localStorage.removeItem(HIDE_KEY); } catch (e) {} }
        li.dataset.cid = "admin:destek";
        li.dataset.adminRow = "1";
        silBtnEkle(li);
        // data-cid'i geri kaldir: app.js yeniden cizince bu satiri biz yeniden bulacagiz
        delete li.dataset.cid;
      } else if (li.dataset.cid && li.dataset.cid !== "admin:destek") {
        silBtnEkle(li);
      }
    }
  }

  function basla() {
    var ul = document.getElementById("chatList");
    if (!ul) return;
    duzelt();
    try {
      new MutationObserver(function () { setTimeout(duzelt, 0); })
        .observe(ul, { childList: true, subtree: false });
    } catch (e) {}
    // emniyet: 1.5 sn'de bir tara
    setInterval(duzelt, 1500);
  }

  window.P2PChatFixes = { duzelt: duzelt };
  if (document.readyState === "complete") setTimeout(basla, 900);
  else window.addEventListener("load", function () { setTimeout(basla, 900); });
})();
