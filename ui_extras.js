/* ui_extras.js — v4
   ONEMLI: Uygulamanin KENDI alt sekme cubugu var (#tabBar, features_6_7_10.js).
   Bu dosya artik IKINCI bir cubuk OLUSTURMAZ. Yalnizca:
     - eski surumlerin biraktigi kalinti cubuklari temizler
     - sohbet satirlarina "sabitle / sabitlemeyi kaldir / sil" menusu ekler
*/
(function () {
  "use strict";
  var G = window;
  var K_PIN = "p2p_chat_pins", K_HIDE = "p2p_chat_hidden";
  var LS = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* 1) Kalinti cubuklari temizle — uygulamanin #tabBar'ina DOKUNMA */
  function killBars() {
    ["sideTabs", "callList"].forEach(function (id) {
      var e = document.getElementById(id); if (e) e.remove();
    });
    Array.prototype.forEach.call(document.querySelectorAll(".side-tabs, .side-tabbar"), function (e) { e.remove(); });
  }

  /* 2) Sohbet satirlari: sabitle / sil */
  function decorate() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var pins = LS.get(K_PIN, []) || [], hid = LS.get(K_HIDE, []) || [];
    Array.prototype.forEach.call(ul.querySelectorAll(".chat-item"), function (li) {
      var cid = li.dataset.cid || "";
      if (!cid) return;
      if (hid.indexOf(cid) >= 0) { if (li.parentNode) li.remove(); return; }
      var pin = pins.indexOf(cid) >= 0;
      li.classList.toggle("pinned", pin);
      var m = li.querySelector(".rowmenu");
      if (!m) {
        m = document.createElement("div");
        m.className = "rowmenu";
        m.innerHTML = '<button data-act="pin"></button><button data-del></button>';
        li.appendChild(m);
      }
      var pm = m.querySelector('[data-act="pin"]');
      if (pm) {
        pm.textContent = "\uD83D\uDCCC";
        pm.title = pin ? "Sabitlemeyi kald\u0131r" : "Sabitle";
        pm.classList.toggle("on", pin);
        pm.onclick = function (e) { e.stopPropagation(); e.preventDefault(); togglePin(cid); };
      }
      var db = m.querySelector("[data-del]");
      if (db) {
        db.textContent = "\uD83D\uDDD1";
        db.title = "Sohbeti sil";
        db.onclick = function (e) { e.stopPropagation(); e.preventDefault(); delChat(cid); };
      }
    });
    /* siralamayi yalnizca gerekiyorsa degistir */
    var live = Array.prototype.slice.call(ul.querySelectorAll(".chat-item"));
    var want = live.slice().sort(function (a, b) {
      var pa = pins.indexOf(a.dataset.cid) >= 0, pb = pins.indexOf(b.dataset.cid) >= 0;
      if (pa !== pb) return pb - pa; return 0;
    });
    for (var i = 0; i < want.length; i++) {
      if (live[i] !== want[i]) { want.forEach(function (n) { ul.appendChild(n); }); break; }
    }
  }
  function togglePin(cid) {
    var pins = LS.get(K_PIN, []) || [], i = pins.indexOf(cid);
    if (i >= 0) pins.splice(i, 1); else pins.push(cid);
    LS.set(K_PIN, pins);
    decorate();
  }
  function delChat(cid) {
    if (!confirm("Bu sohbet listeden silinsin mi?")) return;
    var hid = LS.get(K_HIDE, []) || [];
    if (hid.indexOf(cid) < 0) hid.push(cid);
    LS.set(K_HIDE, hid);
    decorate();
  }

  /* 3) Kurulum */
  function boot() {
    killBars();
    decorate();
    if (typeof G.renderChatList === "function" && !G.__ueWrapped) {
      G.__ueWrapped = 1;
      var orig = G.renderChatList;
      G.renderChatList = function () {
        var r = orig.apply(this, arguments);
        try { killBars(); decorate(); } catch (e) {}
        return r;
      };
    }
  }
  var n = 0;
  function retry() { boot(); if (++n < 15 && !document.querySelector("#chatList .chat-item")) setTimeout(retry, 400); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry); else retry();

  G.UiExtras = { decorate: decorate, killBars: killBars, togglePin: togglePin, delChat: delChat };
})();
