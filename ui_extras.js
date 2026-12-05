/* ui_extras.js — mevcut sohbet fonksiyonlarina DOKUNMAZ; yalnizca ustune ek katman.
   Ekledigi: alt sekmeler (Sohbetler / Aramalar), arama gecmisi, sohbet ve arama
   satirlarinda sabitle / sabitlemeyi kaldir / sil menusu. */
(function () {
  "use strict";
  var G = window;
  var K_CALLS = "p2p_call_log", K_CPIN = "p2p_call_pins", K_PIN = "p2p_chat_pins", K_HIDE = "p2p_chat_hidden";
  var LS = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function prof(id) {
    var c = LS.get("p2p_contacts", {}) || {};
    var x = c[id] || {};
    return { nick: x.nick || x.name || "", avatar: x.avatar || "", id: id };
  }
  function peerOf(cid) { return String(cid || "").replace(/^[ug]:/, ""); }
  function nowStr(ts) {
    try { var d = new Date(ts); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); } catch (e) { return ""; }
  }
  function durStr(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function wrap(name, fn) {
    var orig = G[name];
    if (typeof orig !== "function") return false;
    G[name] = function () { var r = orig.apply(this, arguments); try { fn.apply(this, arguments); } catch (e) { } return r; };
    return true;
  }

  /* ---------- 1. ARAMA KAYDI ---------- */
  var OUT = null, RING = null;
  function curPeer() {
    try { return peerOf(G.S && G.S.activeChat); } catch (e) { return ""; }
  }
  function addCall(o) {
    var arr = LS.get(K_CALLS, []) || [];
    o.at = o.at || Date.now();
    arr.unshift(o);
    if (arr.length > 120) arr = arr.slice(0, 120);
    LS.set(K_CALLS, arr);
    renderCalls();
  }
  wrap("onIncomingCall", function (rid, d) { RING = { peer: rid, kind: (d && d.kind) || "audio", at: Date.now() }; });
  wrap("startCall", function (kind) { OUT = { peer: curPeer(), kind: kind || "audio", at: Date.now() }; });
  wrap("acceptCall", function () { if (RING) { RING.t0 = Date.now(); } });
  wrap("endCall", function () {
    var t = Date.now();
    if (OUT) { addCall({ peer: OUT.peer, dir: "out", kind: OUT.kind, at: OUT.at, dur: Math.round((t - OUT.at) / 1000), missed: false }); OUT = null; }
    if (RING) { addCall({ peer: RING.peer, dir: "in", kind: RING.kind, at: RING.at, dur: RING.t0 ? Math.round((t - RING.t0) / 1000) : 0, missed: !RING.t0 }); RING = null; }
  });

  /* ---------- 2. ALT SEKMELER ---------- */
  function buildTabs() {
    var sidebar = document.querySelector(".sidebar");
    var ul = document.getElementById("chatList");
    if (!sidebar || !ul || document.getElementById("sideTabs")) return;
    var calls = document.createElement("ul");
    calls.id = "callList"; calls.className = "chat-list call-list"; calls.style.display = "none";
    ul.parentNode.insertBefore(calls, ul.nextSibling);
    var bar = document.createElement("div");
    bar.id = "sideTabs"; bar.className = "side-tabs";
    bar.innerHTML = '<button class="side-tab on" data-tab="chats"><span>💬</span> Sohbetler</button>' +
      '<button class="side-tab" data-tab="calls"><span>📞</span> Aramalar</button>';
    var foot = sidebar.querySelector(".side-foot");
    sidebar.insertBefore(bar, foot || null);
    bar.querySelectorAll(".side-tab").forEach(function (b) {
      b.onclick = function () { setTab(b.dataset.tab); };
    });
  }
  function setTab(t) {
    var ul = document.getElementById("chatList"), cl = document.getElementById("callList"), bar = document.getElementById("sideTabs");
    if (!ul || !bar) return;
    var chats = t !== "calls";
    ul.style.display = chats ? "" : "none";
    if (cl) cl.style.display = chats ? "none" : "";
    var st = document.querySelector(".status-row"); if (st) st.style.display = chats ? "" : "none";
    var sr = document.querySelector(".search-wrap"); if (sr) sr.style.display = chats ? "" : "none";
    bar.querySelectorAll(".side-tab").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === t); });
    if (!chats) renderCalls();
  }

  /* ---------- 3. ARAMA LISTESI ---------- */
  function renderCalls() {
    var cl = document.getElementById("callList"); if (!cl) return;
    var pins = LS.get(K_CPIN, []) || [];
    var arr = (LS.get(K_CALLS, []) || []).slice();
    arr.sort(function (a, b) { var pa = pins.indexOf(a.peer) >= 0, pb = pins.indexOf(b.peer) >= 0; if (pa !== pb) return pb - pa; return b.at - a.at; });
    if (!arr.length) { cl.innerHTML = '<li class="empty-list">Henüz arama yok.</li>'; return; }
    cl.innerHTML = arr.map(function (c) {
      var p = prof(c.peer), nm = p.nick || "Kişi";
      var missed = c.missed, arrow = (c.dir === "in" ? "↙" : "↗");
      var cls = missed ? "missed" : "ok";
      var sub = (c.dir === "in" ? (missed ? "cevapsız arama" : "gelen arama") : (c.kind === "video" ? "giden görüntülü arama" : "giden arama")) +
        " · " + nowStr(c.at) + (c.dur ? " · " + durStr(c.dur) : "");
      var pin = pins.indexOf(c.peer) >= 0;
      return '<li class="chat-item call-item" data-call="' + esc(c.peer) + '" data-at="' + c.at + '">' +
        '<div class="avatar">' + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc(nm.slice(0, 1).toUpperCase()) + '</div>') + '</div>' +
        '<div class="body"><div class="top-line"><span class="name">' + esc(nm) + '</span>' +
        '<span class="time">' + nowStr(c.at) + '</span></div>' +
        '<div class="top-line"><span class="preview acall ' + cls + '"><b class="arw">' + arrow + '</b> ' + esc(sub) + '</span></div></div>' +
        '<div class="rowmenu">' +
        '<button data-act="cpin" data-p="' + esc(c.peer) + '" title="' + (pin ? "Sabitlemeyi kaldır" : "Sabitle") + '">📌</button>' +
        '<button data-act="cdel" data-p="' + esc(c.peer) + '" data-at="' + c.at + '" title="Sil">🗑</button></div></li>';
    }).join("");
    cl.querySelectorAll("[data-act]").forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation(); e.preventDefault();
        var pid = b.dataset.p;
        if (b.dataset.act === "cpin") {
          var pins = LS.get(K_CPIN, []) || []; var i = pins.indexOf(pid);
          if (i >= 0) pins.splice(i, 1); else pins.push(pid);
          LS.set(K_CPIN, pins); renderCalls();
        } else {
          var arr = (LS.get(K_CALLS, []) || []).filter(function (x) { return !(x.peer === pid && String(x.at) === String(b.dataset.at)); });
          LS.set(K_CALLS, arr); renderCalls();
        }
      };
    });
  }

  /* ---------- 4. SOHBET SATIRLARI: sabitle / sil ---------- */
  function decorate() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var pins = LS.get(K_PIN, []) || [], hid = LS.get(K_HIDE, []) || [];
    Array.prototype.forEach.call(ul.querySelectorAll(".chat-item"), function (li) {
      var cid = li.dataset.cid || "";
      if (!cid) return;
      if (hid.indexOf(cid) >= 0) { li.remove(); return; }
      var pin = pins.indexOf(cid) >= 0;
      li.classList.toggle("pinned", pin);
      if (!li.querySelector(".rowmenu")) {
        var m = document.createElement("div");
        m.className = "rowmenu";
        m.innerHTML = '<button data-act="pin" title="' + (pin ? "Sabitlemeyi kaldır" : "Sabitle") + '">📌</button>' +
          '<button data-del title="Sohbeti sil">🗑</button>';
        li.appendChild(m);
      }
      var pm = li.querySelector('.rowmenu [data-act="pin"]');
      if (pm) { pm.title = pin ? "Sabitlemeyi kaldır" : "Sabitle"; pm.onclick = function (e) { e.stopPropagation(); e.preventDefault(); togglePin(cid); }; }
      var db = li.querySelector(".rowmenu [data-del]");
      if (db) db.onclick = function (e) { e.stopPropagation(); e.preventDefault(); delChat(cid); };
    });
    var arr = Array.prototype.slice.call(ul.querySelectorAll(".chat-item"));
    arr.sort(function (a, b) {
      var pa = pins.indexOf(a.dataset.cid) >= 0, pb = pins.indexOf(b.dataset.cid) >= 0;
      if (pa !== pb) return pb - pa; return 0;
    });
    arr.forEach(function (li) { ul.appendChild(li); });
  }
  function togglePin(cid) {
    var pins = LS.get(K_PIN, []) || []; var i = pins.indexOf(cid);
    if (i >= 0) pins.splice(i, 1); else pins.push(cid);
    LS.set(K_PIN, pins); rerender();
  }
  function delChat(cid) {
    if (!confirm("Bu sohbet listeden silinsin mi?")) return;
    var hid = LS.get(K_HIDE, []) || [];
    if (hid.indexOf(cid) < 0) hid.push(cid);
    LS.set(K_HIDE, hid); rerender();
  }
  function rerender() {
    document.dispatchEvent(new CustomEvent("uiextras:rerender"));
    if (typeof G.renderChatList === "function") { try { G.renderChatList(); } catch (e) {} }
    try { decorate(); } catch (e) {}
  }

  var busy = false, lastSig = "";
  function sig() {
    var ul = document.getElementById("chatList"); if (!ul) return "";
    var pins = LS.get(K_PIN, []) || [], hid = LS.get(K_HIDE, []) || [];
    return Array.prototype.map.call(ul.querySelectorAll(".chat-item"), function (li) {
      return (li.dataset.cid || "") + (pins.indexOf(li.dataset.cid) >= 0 ? "*" : "") + (hid.indexOf(li.dataset.cid) >= 0 ? "-" : "");
    }).join("|");
  }
  function decorateSafe() {
    if (busy) return;
    var ul = document.getElementById("chatList"); if (!ul) return;
    var rows = ul.querySelectorAll(".chat-item");
    var hid = LS.get(K_HIDE, []) || [];
    var ready = true;
    Array.prototype.forEach.call(rows, function (li) {
      if (!li.querySelector(".rowmenu")) ready = false;
      if (hid.indexOf(li.dataset.cid) >= 0) ready = false;
    });
    if (ready && rows.length) return;
    busy = true;
    try { decorate(); } catch (e) {} finally { busy = false; }
  }

  /* ---------- 5. KURULUM ---------- */
  function boot() {
    buildTabs();
    wrap("renderChatList", function () { decorateSafe(); });
    var ul = document.getElementById("chatList");
    if (ul) {
      new MutationObserver(function () { decorateSafe(); })
        .observe(ul, { childList: true });
    }
    decorateSafe();
    renderCalls();
    setInterval(decorateSafe, 1200);
    var mo = new MutationObserver(function () { if (!document.getElementById("sideTabs")) buildTabs(); });
    mo.observe(document.body, { childList: true, subtree: false });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  G.UiExtras = { setTab: setTab, renderCalls: renderCalls, decorate: decorateSafe, rerender: rerender };
})();
