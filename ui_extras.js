/* ui_extras.js — sohbet fonksiyonlarina DOKUNMAZ; yalnizca ek katman.
   Alt sekmeler (Sohbetler / Aramalar), arama gecmisi, sohbet + arama satirlarinda
   sabitle / sabitlemeyi kaldir / sil.
   v3: MutationObserver ve setInterval KALDIRILDI (sonsuz dongu -> "Page Unresponsive"). */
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
    var c = LS.get("p2p_contacts", {}) || {}, x = c[id] || {};
    return { nick: x.nick || x.name || "", avatar: x.avatar || "", id: id };
  }
  function peerOf(cid) { return String(cid || "").replace(/^[ug]:/, ""); }
  function nowStr(ts) { try { var d = new Date(ts); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); } catch (e) { return ""; } }
  function durStr(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function wrap(name, fn) {
    var orig = G[name];
    if (typeof orig !== "function") return false;
    G[name] = function () { var r = orig.apply(this, arguments); try { fn.apply(this, arguments); } catch (e) {} return r; };
    return true;
  }

  /* ---------- 1. ARAMA KAYDI ---------- */
  var OUT = null, RING = null;
  function curPeer() { try { return peerOf(G.S && G.S.activeChat); } catch (e) { return ""; } }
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
  wrap("acceptCall", function () { if (RING) RING.t0 = Date.now(); });
  wrap("endCall", function () {
    var t = Date.now();
    if (OUT) { addCall({ peer: OUT.peer, dir: "out", kind: OUT.kind, at: OUT.at, dur: Math.round((t - OUT.at) / 1000), missed: false }); OUT = null; }
    if (RING) { addCall({ peer: RING.peer, dir: "in", kind: RING.kind, at: RING.at, dur: RING.t0 ? Math.round((t - RING.t0) / 1000) : 0, missed: !RING.t0 }); RING = null; }
  });

  /* ---------- 2. ALT SEKMELER ---------- */
  function killStrays() {
    Array.prototype.forEach.call(document.querySelectorAll(".side-tabs, .side-tabbar"), function (e) {
      if (e.id !== "sideTabs") { e.style.display = "none"; e.style.visibility = "hidden"; }
    });
  }
  var curTab = "chats";
  function buildTabs() {
    var sidebar = document.querySelector(".sidebar");
    var ul = document.getElementById("chatList");
    if (!sidebar || !ul) return false;
    /* her turlu kalinti cubugu temizle (id'li veya sinifli, onceki surumlerden kalan) */
    Array.prototype.forEach.call(document.querySelectorAll("#sideTabs, .side-tabs, .side-tabbar"), function (e) { e.remove(); });
    var oldCalls = document.getElementById("callList"); if (oldCalls) oldCalls.remove();
    var calls = document.createElement("ul");
    calls.id = "callList"; calls.className = "chat-list call-list"; calls.style.display = "none";
    ul.parentNode.insertBefore(calls, ul.nextSibling);
    var bar = document.createElement("div");
    bar.id = "sideTabs"; bar.className = "side-tabs";
    bar.innerHTML = '<button class="side-tab on" data-tab="chats"><span>\uD83D\uDCAC</span> Sohbetler</button>' +
      '<button class="side-tab" data-tab="calls"><span>\uD83D\uDCDE</span> Aramalar</button>';
    var foot = sidebar.querySelector(".side-foot");
    sidebar.insertBefore(bar, foot || null);
    Array.prototype.forEach.call(bar.querySelectorAll(".side-tab"), function (b) {
      b.onclick = function () { setTab(b.dataset.tab); };
    });
    setTab(curTab);
    killStrays();
    return true;
  }
  function setTab(t) {
    curTab = t;
    var ul = document.getElementById("chatList"), cl = document.getElementById("callList"), bar = document.getElementById("sideTabs");
    if (!ul || !bar) return;
    var chats = t !== "calls";
    ul.style.display = chats ? "" : "none";
    if (cl) cl.style.display = chats ? "none" : "";
    var st = document.querySelector(".status-row"); if (st) st.style.display = chats ? "" : "none";
    var sr = document.querySelector(".search-wrap"); if (sr) sr.style.display = chats ? "" : "none";
    Array.prototype.forEach.call(bar.querySelectorAll(".side-tab"), function (b) { b.classList.toggle("on", b.dataset.tab === t); });
    if (!chats) renderCalls();
  }

  /* ---------- 3. ARAMA LISTESI ---------- */
  function renderCalls() {
    var cl = document.getElementById("callList"); if (!cl) return;
    var pins = LS.get(K_CPIN, []) || [];
    var arr = (LS.get(K_CALLS, []) || []).slice();
    arr.sort(function (a, b) { var pa = pins.indexOf(a.peer) >= 0, pb = pins.indexOf(b.peer) >= 0; if (pa !== pb) return pb - pa; return b.at - a.at; });
    if (!arr.length) { cl.innerHTML = '<li class="empty-list">Hen\u00fcz arama yok.</li>'; return; }
    cl.innerHTML = arr.map(function (c) {
      var p = prof(c.peer), nm = p.nick || "Ki\u015fi";
      var arrow = (c.dir === "in" ? "\u2199" : "\u2197"), cls = c.missed ? "missed" : "ok";
      var sub = (c.dir === "in" ? (c.missed ? "cevaps\u0131z arama" : "gelen arama") : (c.kind === "video" ? "giden g\u00f6r\u00fcnt\u00fcl\u00fc arama" : "giden arama")) +
        " \u00b7 " + nowStr(c.at) + (c.dur ? " \u00b7 " + durStr(c.dur) : "");
      var pin = pins.indexOf(c.peer) >= 0;
      return '<li class="chat-item call-item" data-call="' + esc(c.peer) + '" data-at="' + c.at + '">' +
        '<div class="avatar">' + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc(nm.slice(0, 1).toUpperCase()) + '</div>') + '</div>' +
        '<div class="body"><div class="top-line"><span class="name">' + esc(nm) + '</span><span class="time">' + nowStr(c.at) + '</span></div>' +
        '<div class="top-line"><span class="preview acall ' + cls + '"><b class="arw">' + arrow + '</b> ' + esc(sub) + '</span></div></div>' +
        '<div class="rowmenu"><button data-act="cpin" data-p="' + esc(c.peer) + '" title="' + (pin ? "Sabitlemeyi kald\u0131r" : "Sabitle") + '">\uD83D\uDCCC</button>' +
        '<button data-act="cdel" data-p="' + esc(c.peer) + '" data-at="' + c.at + '" title="Sil">\uD83D\uDDD1</button></div></li>';
    }).join("");
    Array.prototype.forEach.call(cl.querySelectorAll("[data-act]"), function (b) {
      b.onclick = function (e) {
        e.stopPropagation(); e.preventDefault();
        var pid = b.dataset.p;
        if (b.dataset.act === "cpin") {
          var ps = LS.get(K_CPIN, []) || [], i = ps.indexOf(pid);
          if (i >= 0) ps.splice(i, 1); else ps.push(pid);
          LS.set(K_CPIN, ps); renderCalls();
        } else {
          var arr2 = (LS.get(K_CALLS, []) || []).filter(function (x) { return !(x.peer === pid && String(x.at) === String(b.dataset.at)); });
          LS.set(K_CALLS, arr2); renderCalls();
        }
      };
    });
  }

  /* ---------- 4. SOHBET SATIRLARI: sabitle / sil ---------- */
  function decorate() {
    var ul = document.getElementById("chatList"); if (!ul) return;
    var pins = LS.get(K_PIN, []) || [], hid = LS.get(K_HIDE, []) || [];
    var rows = Array.prototype.slice.call(ul.querySelectorAll(".chat-item"));
    rows.forEach(function (li) {
      var cid = li.dataset.cid || "";
      if (!cid) return;
      if (hid.indexOf(cid) >= 0) { if (li.parentNode) li.remove(); return; }
      var pin = pins.indexOf(cid) >= 0;
      li.classList.toggle("pinned", pin);
      var m = li.querySelector(".rowmenu");
      if (!m) {
        m = document.createElement("div");
        m.className = "rowmenu";
        m.innerHTML = '<button data-act="pin">\uD83D\uDCCC</button><button data-del>\uD83D\uDDD1</button>';
        li.appendChild(m);
      }
      var pm = m.querySelector('[data-act="pin"]');
      if (pm) { pm.title = pin ? "Sabitlemeyi kald\u0131r" : "Sabitle"; pm.onclick = function (e) { e.stopPropagation(); e.preventDefault(); togglePin(cid); }; }
      var db = m.querySelector("[data-del]");
      if (db) { db.title = "Sohbeti sil"; db.onclick = function (e) { e.stopPropagation(); e.preventDefault(); delChat(cid); }; }
    });
    /* siralamayi YALNIZCA gerekiyorsa degistir (gereksiz DOM mutasyonu = sizinti) */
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
    var ul = document.getElementById("chatList");
    var li = ul && ul.querySelector('.chat-item[data-cid="' + (window.CSS && CSS.escape ? CSS.escape(cid) : cid) + '"]');
    if (li) { var was = li.classList.contains("pinned"); li.classList.toggle("pinned", !was); }
    decorate();
  }
  function delChat(cid) {
    if (!confirm("Bu sohbet listeden silinsin mi?")) return;
    var hid = LS.get(K_HIDE, []) || [];
    if (hid.indexOf(cid) < 0) hid.push(cid);
    LS.set(K_HIDE, hid);
    decorate();
  }

  /* ---------- 5. KURULUM (tek sefer, sinirli deneme) ---------- */
  var tries = 0;
  function boot() {
    var ok = buildTabs();
    decorate();
    renderCalls();
    if (!ok && tries < 12) { tries++; setTimeout(boot, 500); return; }
    tries = 99;
    wrap("renderChatList", function () { decorate(); if (!document.getElementById("sideTabs")) buildTabs(); else killStrays(); });
    if (!G.__uiExtrasWrapRender) { G.__uiExtrasWrapRender = 1; }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  G.UiExtras = { setTab: setTab, renderCalls: renderCalls, decorate: decorate, buildTabs: buildTabs, killStrays: killStrays };
})();
