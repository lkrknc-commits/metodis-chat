/* ui_extras.js — v5
   1) Uygulamanin KENDI alt sekme cubugu var (#tabBar) -> ikinci cubuk OLUSTURULMAZ.
   2) Eski surumlerin biraktigi kalinti cubuklar temizlenir.
   3) Sohbet satirlarina "sabitle / sabitlemeyi kaldir / sil" menusu.
   4) Ust bardaki aksiyon butonlari (+, grup, tema, kilit, Davet Et ...) profil
      penceresinde ADIN yanindaki alana tasinir. Butonlar DOM'da tasindigi icin
      mevcut tiklamalari korunur.
*/
(function () {
  "use strict";
  var G = window;
  var K_PIN = "p2p_chat_pins", K_HIDE = "p2p_chat_hidden";
  var LS = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- stil (tek dosya kalsin diye buradan enjekte edilir) ---------- */
  function injectCss() {
    if (document.getElementById("ueCss")) return;
    var s = document.createElement("style");
    s.id = "ueCss";
    s.textContent =
      ".prof-quick{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}" +
      ".prof-quick .icon-btn{width:34px;height:34px;border-radius:10px;background:var(--surface-3,#1b2942);border:1px solid var(--stroke);color:var(--fg);font-size:15px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}" +
      ".prof-quick .icon-btn:hover{background:rgba(255,255,255,.07)}" +
      ".prof-quick .invite-top{height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--stroke);background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;font-size:13px;font-weight:600;cursor:pointer}" +
      ".prof-quick .rowmenu{position:static}";
    document.head.appendChild(s);
  }

  /* ---------- 1) kalinti cubuklar ---------- */
  function killBars() {
    ["sideTabs", "callList"].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll(".side-tabs, .side-tabbar"), function (e) { e.remove(); });
  }

  /* ---------- 2) sohbet satirlari ---------- */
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
      if (pm) { pm.textContent = "\uD83D\uDCCC"; pm.title = pin ? "Sabitlemeyi kald\u0131r" : "Sabitle"; pm.onclick = function (e) { e.stopPropagation(); e.preventDefault(); togglePin(cid); }; }
      var db = m.querySelector("[data-del]");
      if (db) { db.textContent = "\uD83D\uDDD1"; db.title = "Sohbeti sil"; db.onclick = function (e) { e.stopPropagation(); e.preventDefault(); delChat(cid); }; }
    });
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
    LS.set(K_PIN, pins); decorate();
  }
  function delChat(cid) {
    if (!confirm("Bu sohbet listeden silinsin mi?")) return;
    var hid = LS.get(K_HIDE, []) || [];
    if (hid.indexOf(cid) < 0) hid.push(cid);
    LS.set(K_HIDE, hid); decorate();
  }

  /* ---------- 3) ust bar butonlarini profile tasi ---------- */
  function moveActions() {
    var fields = document.querySelector("#tabProfile .prof-fields");
    if (!fields) return false;
    var q = document.getElementById("profQuick");
    if (!q) {
      q = document.createElement("div");
      q.id = "profQuick"; q.className = "prof-quick";
      fields.appendChild(q);
    }
    /* a) side-head icindeki 4 ikon butonu */
    var box = document.querySelector(".side-head .side-actions");
    if (box) {
      Array.prototype.slice.call(box.querySelectorAll("button")).forEach(function (b) { q.appendChild(b); });
      if (!box.querySelector("button")) box.remove();
    }
    /* b) Davet Et / Arkadaslar gibi sonradan eklenen butonlar (yalnizca sidebar icinde) */
    var side = document.querySelector(".sidebar");
    if (side) {
      Array.prototype.forEach.call(side.querySelectorAll("button"), function (b) {
        if (b.closest(".modal") || b.closest(".sheet")) return;
        if (q.contains(b)) return;
        var t = (b.textContent || "").trim();
        if (/Davet/i.test(t) || /Arkada\u015Flar/i.test(t) || /Teklif/i.test(t)) {
          b.classList.remove("invite-top");
          b.classList.add("invite-top");
          q.appendChild(b);
        }
      });
      /* bosalan satirlari temizle */
      Array.prototype.forEach.call(side.querySelectorAll("div"), function (d) {
        if (d.id === "profQuick") return;
        if (d.children.length === 0 && !d.textContent.trim() && d.className && /invite|quick|actions/.test(d.className)) d.remove();
      });
    }
    return !!q.children.length;
  }

  /* ---------- 4) kurulum ---------- */
  function boot() {
    injectCss();
    killBars();
    decorate();
    moveActions();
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
  function retry() {
    boot();
    /* profil penceresi / davet butonu sonradan gelebilir: sinirli deneme */
    if (++n < 20) setTimeout(retry, 500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry); else retry();

  G.UiExtras = { decorate: decorate, killBars: killBars, moveActions: moveActions, togglePin: togglePin, delChat: delChat };
})();
