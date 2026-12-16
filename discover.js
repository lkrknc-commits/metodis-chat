/* ==========================================================
   Modül: Global kişi arama + kalıcı arkadaş teklifleri
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const DIR_KEY = "p2p_directory";
  const REQ_KEY = "p2p_friend_reqs";
  const PROF_KEY = "p2p_profile_v2";
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : null);

  async function sha(t) {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
  }
  const normUser = u => String(u || "").trim().toLowerCase().replace(/[^a-z0-9_.]/g, "");
  const normMail = m => String(m || "").trim().toLowerCase();
  const normTel = t => String(t || "").replace(/[^0-9]/g, "");
  const me = () => LS.get(PROF_KEY, null) || {};
  const myName = () => me().nick || "";

  /* ---------- kalıcı defter (localStorage + IndexedDB) ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      const r = indexedDB.open("p2p_directory_db", 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("people")) d.createObjectStore("people", { keyPath: "id" }); };
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    });
    return dbp;
  }
  async function dbPut(rec) {
    const d = await db(); if (!d) return;
    try { const t = d.transaction("people", "readwrite"); t.objectStore("people").put(rec); } catch (e) {}
  }
  async function dbAll() {
    const d = await db(); if (!d) return [];
    return new Promise(res => {
      try { const q = d.transaction("people", "readonly").objectStore("people").getAll();
        q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); } catch (e) { res([]); }
    });
  }
  function cacheAll() { return LS.get(DIR_KEY, []); }
  function cachePut(rec) {
    if (!rec || !rec.id) return;
    const all = cacheAll().filter(x => x.id !== rec.id); all.push(rec);
    LS.set(DIR_KEY, all.slice(-300)); dbPut(rec);
  }

  /* ---------- kendi profilini dizine yaz ---------- */
  async function publishSelf() {
    const p = me(); if (!p.id) return;
    const pr = p.privacy || { searchable: true, showEmail: false, showPhone: false };
    if (!pr.searchable) {                        // görünme: dizinden çıkar
      const all = cacheAll().filter(x => x.id !== p.id); LS.set(DIR_KEY, all);
      if (window.P2PDir) window.P2PDir.unpublish().catch(() => {});
      return;
    }
    const rec = { id: p.id, username: p.username || "", name: p.nick || "", avatar: p.avatar || "",
      emailHash: p.email ? await sha("p2psmartchat:mail:" + normMail(p.email)) : "",
      phoneHash: p.phone ? await sha("p2psmartchat:v2:" + normTel(p.phone)) : "",
      email: pr.showEmail ? (p.email || "") : "", phone: pr.showPhone ? (p.phone || "") : "",
      ts: Date.now() };
    cachePut(rec);
    if (window.P2PDir) window.P2PDir.publish(rec).catch(() => {});
  }

  /* ---------- Gun.js merkeziyetsiz dizin (varsa) ---------- */
  const DIR = (function () {
    let gun = null, node = null, ready = false;
    function loadGun() {
      if (window.Gun) return Promise.resolve(window.Gun);
      return new Promise(res => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/gun/gun.js";
        s.onload = () => res(window.Gun || null);
        s.onerror = () => res(null);
        document.head.appendChild(s);
        setTimeout(() => res(window.Gun || null), 6000);
      });
    }
    async function ensure() {
      if (ready) return !!gun;
      const G = await loadGun();
      if (!G) return false;
      try { gun = G({ peers: ["https://gunjs.herokuapp.com/gun", "https://gun-manhattan.herokuapp.com/gun"] }); node = gun.get("p2p-smart-chat-v1").get("people"); ready = true; return true; }
      catch (e) { return false; }
    }
    return {
      publish: async rec => { if (!(await ensure())) return false; try { node.get(rec.id).put({ id: rec.id, username: rec.username, name: rec.name, avatar: rec.avatar, email: rec.email || "", phone: rec.phone || "", ts: rec.ts }); return true; } catch (e) { return false; } },
      unpublish: async () => { if (!(await ensure())) return false; try { const p = me(); node.get(p.id).put({ username: "", name: "" }); return true; } catch (e) { return false; } },
      list: async () => {
        if (!(await ensure())) return [];
        return new Promise(res => {
          const out = []; const t = setTimeout(() => res(out), 2500);
          try { node.map().once(v => { if (v && v.id) out.push(v); }); } catch (e) {}
          setTimeout(() => { clearTimeout(t); res(out); }, 1800);
        });
      }
    };
  })();
  window.P2PDir = DIR;

  /* ---------- arama ---------- */
  // 1. aşama: yerel önbellek — anında sonuç
  function searchLocal(q) {
    const query = String(q || "").trim(); if (!query) return [];
    const ql = query.toLowerCase(), qn = normTel(query);
    const out = new Map();
    cacheAll().forEach(r => {
      if (!r || r.id === me().id) return;
      const hit = (r.username || "").toLowerCase().includes(ql) || (r.name || "").toLowerCase().includes(ql) ||
        (r.email && r.email.toLowerCase() === ql) || (r.phone && qn && normTel(r.phone) === qn);
      if (hit) out.set(r.id, r);
    });
    return Array.from(out.values());
  }
  // 2. aşama: uzak dizin + PeerJS yoklaması — arka planda
  async function searchRemote(q, onFound) {
    const query = String(q || "").trim(); if (!query) return;
    const ql = query.toLowerCase(), qn = normTel(query);
    const found = new Map();
    // 0) Supabase global arama (çevrimdışı kullanıcılar dahil)
    if (window.P2PCloud && window.P2PCloud.configured()) {
      try {
        const rows = await window.P2PCloud.search(query);
        rows.forEach(r => { found.set(r.id, r); cachePut(r); });
        if (found.size && typeof onFound === "function") onFound(Array.from(found.values()));
      } catch (e) {}
    }
    try {
      const list = await DIR.list();
      list.forEach(r => {
        if (!r || !r.id || r.id === me().id) return;
        const hit = (r.username || "").toLowerCase().includes(ql) || (r.name || "").toLowerCase().includes(ql) ||
          (r.email && r.email.toLowerCase() === ql) || (r.phone && normTel(r.phone) === qn);
        if (hit) { found.set(r.id, r); cachePut(r); }
      });
    } catch (e) {}
    try {
      const ids = [];
      if (/^[a-z0-9_.]{3,20}$/i.test(query)) ids.push("p2p_user_" + (await sha("p2psmartchat:user:" + normUser(query))).slice(0, 24));
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(query)) ids.push("p2p_mail_" + (await sha("p2psmartchat:mail:" + normMail(query))).slice(0, 24));
      if (qn.length >= 6) ids.push("p2p_tel_" + (await sha("p2psmartchat:v2:" + qn)).slice(0, 24));
      for (const pid of ids) {
        const prof = await probePeer(pid);
        if (prof && prof.id && prof.id !== me().id) { found.set(prof.id, prof); cachePut(prof); }
      }
    } catch (e) {}
    if (found.size && typeof onFound === "function") onFound(Array.from(found.values()));
  }
  async function searchAll(q) {
    const local = searchLocal(q);
    return local.concat(await new Promise(res => { searchRemote(q, r => res(r)).catch(() => res([])); setTimeout(() => res([]), 5000); }));
  }
  function probePeer(peerId) {
    return new Promise(res => {
      if (!window.Peer) return res(null);
      let done = false, pb;
      const finish = v => { if (done) return; done = true; try { pb && pb.destroy(); } catch (e) {} res(v); };
      try {
        pb = new window.Peer();
        pb.on("open", () => {
          const c = pb.connect(peerId, { reliable: true });
          c.on("open", () => c.send({ t: "whoami", from: me().id }));
          c.on("data", d => { if (d && d.t === "whoami-reply" && d.profile) finish(d.profile); });
          c.on("error", () => finish(null));
        });
        pb.on("error", () => finish(null));
        setTimeout(() => finish(null), 3500);
      } catch (e) { finish(null); }
    });
  }
  // kendi kimliğimize gelen whoami isteklerini yanıtla
  window.P2PExt = window.P2PExt || function () {};

  /* ---------- arkadaşlık teklifleri ---------- */
  function reqStore() {
    const s = LS.get(REQ_KEY, { incoming: [], outgoing: [] });
    if (!Array.isArray(s.incoming)) s.incoming = [];
    if (!Array.isArray(s.outgoing)) s.outgoing = [];
    return s;
  }
  function reqSave(s) { LS.set(REQ_KEY, s); refreshBadge(); }
  function pendingIn() { return reqStore().incoming.length; }

  function sendFriendReq(rec) {
    const s = reqStore();
    if (s.outgoing.some(x => x.id === rec.id)) return toastMsg("Bu kişiye zaten teklif gönderdiniz", "err");
    if ((LS.get("p2p_contacts", {}) || {})[rec.id]) return toastMsg("Bu kişi zaten listenizde", "err");
    s.outgoing.push({ id: rec.id, username: rec.username || "", name: rec.name || "", avatar: rec.avatar || "", ts: Date.now(), status: "pending" });
    reqSave(s);
    // kalıcı kayıt: alıcı çevrimdışı olsa bile Supabase'de durur
    if (window.P2PCloud && window.P2PCloud.configured()) {
      window.P2PCloud.sendFriendRequest(rec.id).catch(e => toastMsg("Teklif buluta yazılamadı: " + (e.message || e), "err"));
    }
    if (window.__p2pSendTo) window.__p2pSendTo(rec.id, { t: "friend-req", from: me().id, username: me().username || "", name: myName(), avatar: me().avatar || "" });
    else if (window.P2PConnect) window.P2PConnect(rec.id, { t: "friend-req", from: me().id, username: me().username || "", name: myName(), avatar: me().avatar || "" });
    toastMsg("Arkadaşlık teklifi gönderildi", "ok");
    renderReqModal();
  }
  function onIncomingReq(rid, d) {
    const s = reqStore();
    if (s.incoming.some(x => x.id === rid)) return;
    if ((LS.get("p2p_contacts", {}) || {})[rid]) return;
    s.incoming.push({ id: rid, username: d.username || "", name: d.name || rid.slice(0, 8), avatar: d.avatar || "", ts: Date.now() });
    reqSave(s);
    showReqPopup(s.incoming[s.incoming.length - 1]);
  }
  function acceptReq(id) {
    if (window.P2PCloud && window.P2PCloud.configured()) window.P2PCloud.acceptRequest(id).catch(() => {});
    const s = reqStore();
    const it = s.incoming.find(x => x.id === id); if (!it) return;
    s.incoming = s.incoming.filter(x => x.id !== id); reqSave(s);
    const contacts = LS.get("p2p_contacts", {}) || {};
    contacts[id] = { id, nick: it.name || it.username || id, avatar: it.avatar || "", slogan: "", status: "available", ts: Date.now() };
    LS.set("p2p_contacts", contacts);
    if (window.__p2pSendTo) window.__p2pSendTo(id, { t: "friend-ok", from: me().id });
    toastMsg("Arkadaş eklendi", "ok");
    renderReqModal();
    // sayfa yenilemeden sohbet listesini güncelle
    try { if (window.P2PRefresh) window.P2PRefresh(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent("p2p-contacts-changed")); } catch (e) {}
  }
  function rejectReq(id) {
    const s = reqStore(); s.incoming = s.incoming.filter(x => x.id !== id); reqSave(s);
    if (window.__p2pSendTo) window.__p2pSendTo(id, { t: "friend-no", from: me().id });
    renderReqModal();
  }
  function cancelOut(id) {
    if (window.P2PCloud && window.P2PCloud.configured()) window.P2PCloud.removeFriendship(id).catch(() => {});
    const s = reqStore(); s.outgoing = s.outgoing.filter(x => x.id !== id); reqSave(s);
    if (window.__p2pSendTo) window.__p2pSendTo(id, { t: "cancel-req", from: me().id });
    toastMsg("Teklif iptal edildi", "ok");
    renderReqModal();
  }
  function onCancelReq(rid) {
    const s = reqStore();
    const had = s.incoming.some(x => x.id === rid);
    if (!had) return;
    s.incoming = s.incoming.filter(x => x.id !== rid);
    reqSave(s);
    toastMsg("Gönderilen teklif geri çekildi", "err");
    renderReqModal();
  }
  // app.js requestConnect -> Gönderilenler'e kaydet
  function recordOutgoing(id) {
    if (!id) return;
    const s = reqStore();
    if ((LS.get("p2p_contacts", {}) || {})[id]) return;
    if (s.outgoing.some(x => x.id === id)) return;
    const rec = (cacheAll() || []).find(x => x.id === id) || {};
    s.outgoing.push({ id, username: rec.username || "", name: rec.name || rec.username || id.slice(0, 10),
      avatar: rec.avatar || "", ts: Date.now(), status: "pending" });
    reqSave(s);
    renderReqModal();
  }

  /* ---------- arayüz: teklif penceresi (backdrop kilitli) ---------- */
  function ensureReqModal() {
    if ($("reqPanel")) return;
    const m = document.createElement("section");
    m.id = "reqPanel"; m.className = "req-panel hidden";
    m.innerHTML =
      '<header class="req-phead">' +
        '<button class="sv-btn" id="reqBack">← Geri</button>' +
        '<h2>🤝 Arkadaş Teklifleri</h2>' +
        '<button class="icon-btn" id="reqClose">✕</button>' +
      '</header>' +
      '<nav class="tabs req-tabs">' +
        '<button class="tab active" data-rt="friends">Arkadaşlarım</button>' +
        '<button class="tab" data-rt="in">Gelen <span class="badge sm" id="reqInCount">0</span></button>' +
        '<button class="tab" data-rt="out">Gönderilen <span class="badge sm" id="reqOutCount">0</span></button>' +
      '</nav>' +
      '<div id="reqList" class="req-list"></div>';
    document.body.appendChild(m);
    $("reqBack").onclick = () => m.classList.add("hidden");
    $("reqClose").onclick = () => m.classList.add("hidden");
    m.querySelectorAll("[data-rt]").forEach(b => b.onclick = () => {
      m.querySelectorAll("[data-rt]").forEach(x => x.classList.toggle("active", x === b));
      renderReqList(b.dataset.rt);
    });
  }
  function openReqModal(tab) {
    ensureReqModal();
    const box = $("reqPanel");
    box.classList.remove("hidden");
    box.querySelectorAll("[data-rt]").forEach(x => x.classList.toggle("active", x.dataset.rt === (tab || "friends")));
    renderReqList(tab || "friends");
  }

  function renderReqModal() { const pnl = $("reqPanel"); if (pnl && !pnl.classList.contains("hidden")) { const act = pnl.querySelector(".tab.active"); renderReqList(act ? act.dataset.rt : "friends"); } refreshBadge(); }
  function renderReqList(tab) {
    const box = $("reqList"); if (!box) return;
    const s = reqStore();
    $("reqInCount").textContent = s.incoming.length;
    $("reqOutCount").textContent = s.outgoing.length;
    if (tab === "friends") return renderFriends(box);
    const list = tab === "out" ? s.outgoing : s.incoming;
    if (!list.length) { box.innerHTML = '<div class="empty-list">' + (tab === "out" ? "Gönderilen teklif yok" : "Gelen teklif yok") + "</div>"; return; }
    box.innerHTML = list.map(x =>
      '<div class="req-row" data-id="' + esc(x.id) + '">' +
        '<div class="avatar">' + (x.avatar ? '<img src="' + esc(x.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((x.name || x.username || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
        '<div class="req-info"><div class="req-name">' + esc(x.name || x.username || x.id) + "</div>" +
        '<div class="req-sub">' + (x.username ? "@" + esc(x.username) : esc(String(x.id).slice(0, 12))) +
        (tab === "out" ? ' <span class="req-pill">Onay Bekliyor</span>' : "") + "</div></div>" +
        '<div class="req-act">' + (tab === "out"
          ? '<button class="btn ghost xs" data-cancel="' + esc(x.id) + '">🚫 Teklifi İptal Et</button>'
          : '<button class="btn primary xs" data-accept="' + esc(x.id) + '">✅ Teklifi Kabul Et</button><button class="btn danger xs" data-reject="' + esc(x.id) + '">❌ Teklifi Reddet</button>') +
        "</div></div>").join("");
    box.querySelectorAll("[data-accept]").forEach(b => b.onclick = () => acceptReq(b.dataset.accept));
    box.querySelectorAll("[data-reject]").forEach(b => b.onclick = () => rejectReq(b.dataset.reject));
    box.querySelectorAll("[data-cancel]").forEach(b => b.onclick = () => cancelOut(b.dataset.cancel));
  }


  /* ---------- Arkadaşlarım sekmesi ---------- */
  function renderFriends(box) {
    const contacts = LS.get("p2p_contacts", {}) || {};
    const ids = Object.keys(contacts);
    if (!ids.length) { box.innerHTML = '<div class="empty-list">Henüz arkadaşınız yok</div>'; return; }
    box.innerHTML = ids.map(id => {
      const c = contacts[id] || {};
      const name = c.nick || c.username || id.slice(0, 10);
      return '<div class="req-row fr-row" data-fr="' + esc(id) + '">' +
        '<div class="avatar">' + (c.avatar ? '<img src="' + esc(c.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc(name.slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
        '<div class="req-info"><div class="req-name">' + esc(name) + "</div>" +
        '<div class="req-sub">' + (c.username ? "@" + esc(c.username) : esc(id.slice(0, 12))) + "</div></div>" +
        '<div class="req-act">' +
          '<button class="btn ghost xs" data-unfollow="' + esc(id) + '" title="Takibi bırak">👋 Takibi Bırak</button>' +
          '<button class="btn ghost xs" data-block="' + esc(id) + '" title="Engelle">⛔ Engelle</button>' +
          '<button class="btn danger xs" data-remove="' + esc(id) + '" title="Sil">🗑️ Sil</button>' +
        "</div></div>";
    }).join("");
    box.querySelectorAll(".fr-row").forEach(row => {
      row.style.cursor = "pointer";
      row.onclick = e => { if (e.target.closest("button")) return; openMiniProfile(row.dataset.fr); };
    });
    box.querySelectorAll("[data-unfollow]").forEach(b => b.onclick = e => { e.stopPropagation(); unfollow(b.dataset.unfollow); });
    box.querySelectorAll("[data-block]").forEach(b => b.onclick = e => { e.stopPropagation(); blockFriend(b.dataset.block); });
    box.querySelectorAll("[data-remove]").forEach(b => b.onclick = e => { e.stopPropagation(); removeFriend(b.dataset.remove); });
  }
  function unfollow(id) {
    const c = LS.get("p2p_contacts", {}) || {};
    if (!c[id]) return;
    c[id].muted = true; LS.set("p2p_contacts", c);
    toastMsg("Bu kişiyi takibi bıraktınız", "ok");
  }
  function blockFriend(id) {
    const blocked = LS.get("p2p_blocked", {}) || {};
    const c = LS.get("p2p_contacts", {}) || {};
    blocked[id] = { id, nick: (c[id] || {}).nick || id };
    LS.set("p2p_blocked", blocked);
    delete c[id]; LS.set("p2p_contacts", c);
    if (window.__p2pSendTo) window.__p2pSendTo(id, { t: "blocked" });
    toastMsg("Kişi engellendi", "ok");
    renderReqModal(); try { window.P2PRefresh && window.P2PRefresh(); } catch (e) {}
  }
  function removeFriend(id) {

    if (!confirm("Bu kişiyi listenizden silmek istediğinize emin misiniz?")) return;
    const c = LS.get("p2p_contacts", {}) || {};
    delete c[id]; LS.set("p2p_contacts", c);
    toastMsg("Kişi silindi", "ok");
    renderReqModal(); try { window.P2PRefresh && window.P2PRefresh(); } catch (e) {}
  }
  /* ---------- hızlı profil kartı ---------- */
  function openMiniProfile(id) {
    const c = (LS.get("p2p_contacts", {}) || {})[id] || {};
    const prof = LS.get("p2p_profile_v2", {}) || {};
    const showMail = c.showEmail !== false, showPhone = c.showPhone !== false;
    let m = $("miniProfile");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "miniProfile"; m.className = "modal";
    m.innerHTML = '<div class="sheet glass narrow center"><header class="sheet-head"><h2>Profil</h2>' +
      '<button class="icon-btn" id="mpClose">✕</button></header><div class="sheet-body">' +
      '<div class="avatar-lg">' + (c.avatar ? '<img src="' + esc(c.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc(((c.nick || "?").slice(0, 1)).toUpperCase()) + "</div>") + "</div>" +
      '<h3 class="mp-name">' + esc(c.nick || id) + "</h3>" +
      '<div class="mp-user">' + (c.username ? "@" + esc(c.username) : "") + "</div>" +
      (c.email && showMail ? '<div class="mp-line">✉️ ' + esc(c.email) + "</div>" : "") +
      (c.phone && showPhone ? '<div class="mp-line">📞 ' + esc(c.phone) + "</div>" : "") +
      '<div class="mp-actions">' +
        '<button class="btn primary" id="mpChat">💬 Sohbet Et</button>' +
        '<button class="btn ghost" id="mpProfile">👤 Profiline Git</button>' +
        '<button class="btn ghost" id="mpAudio">📞 Sesli Ara</button>' +
        '<button class="btn ghost" id="mpVideo">📹 Video Call</button>' +
      "</div></div></div>";
    document.body.appendChild(m);
    const close = () => m.remove();
    $("mpClose").onclick = close;
    $("mpChat").onclick = () => { close(); if (window.P2POpenChat) window.P2POpenChat(id); else if (window.openChatById) window.openChatById(id); };
    $("mpProfile").onclick = () => { close(); if (window.P2POpenInfo) window.P2POpenInfo(id); };
    $("mpAudio").onclick = () => { close(); if (window.P2PCallBack) window.P2PCallBack(id, "audio"); };
    $("mpVideo").onclick = () => { close(); if (window.P2PCallBack) window.P2PCallBack(id, "video"); };
  }
  /* ---------- anlık teklif bildirimi (kapanmaz) ---------- */
  function showReqPopup(item) {
    if ($("reqPopup")) $("reqPopup").remove();
    const p = document.createElement("div");
    p.id = "reqPopup"; p.className = "modal"; p.dataset.lock = "1";
    p.innerHTML =
      '<div class="sheet glass narrow"><header class="sheet-head"><h2>Yeni Arkadaşlık Teklifi</h2></header>' +
      '<div class="sheet-body"><div class="req-row"><div class="avatar">' +
      (item.avatar ? '<img src="' + esc(item.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((item.name || "?").slice(0, 1).toUpperCase()) + "</div>") +
      '</div><div class="req-info"><div class="req-name">' + esc(item.name || item.username || item.id) + "</div>" +
      '<div class="req-sub">' + (item.username ? "@" + esc(item.username) : "") + '</div></div></div>' +
      '<div class="confirm-row"><button class="btn primary" id="rpAccept">✅ Kabul Et</button>' +
      '<button class="btn danger" id="rpReject">❌ Reddet</button></div>' +
      '<button class="btn ghost block" id="rpLater" style="margin-top:8px">⏳ Daha Sonra</button></div></div>';
    document.body.appendChild(p);
    p.addEventListener("mousedown", e => { if (e.target === p) { e.preventDefault(); e.stopPropagation(); } }, true);
    $("rpAccept").onclick = () => { p.remove(); acceptReq(item.id); };
    $("rpReject").onclick = () => { p.remove(); rejectReq(item.id); };
    $("rpLater").onclick = () => { p.remove(); openReqModal("in"); };
  }

  /* ---------- arama arayüzü (sohbet arama kutusuna bağlanır) ---------- */
  function ensureSearchPanel() {
    if ($("discPanel")) return;
    const wrap = document.querySelector(".search-wrap");
    if (!wrap) return;
    const panel = document.createElement("div");
    panel.id = "discPanel"; panel.className = "disc-panel hidden";
    panel.innerHTML = '<div class="label-mini">Eklenecek Kişiler</div><div id="discResults"></div>';
    wrap.insertAdjacentElement("afterend", panel);
  }
  function renderResults(res) {
    if (!res.length) { $("discResults").innerHTML = '<div class="empty-list">Eşleşen kişi bulunamadı</div>'; return; }
    $("discResults").innerHTML = res.map(r =>
      '<div class="disc-row"><div class="avatar">' + (r.avatar ? '<img src="' + esc(r.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((r.name || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
      '<div class="disc-info"><div class="disc-name">' + esc(r.name || r.username || "") + "</div>" +
      '<div class="disc-sub">' + (r.username ? "@" + esc(r.username) : "") + (r.email ? " · " + esc(r.email) : "") + (r.phone ? " · " + esc(r.phone) : "") + "</div></div>" +
      '<button class="btn primary xs" data-add="' + esc(r.id) + '">➕ Arkadaş Ekle</button></div>').join("");
    $("discResults").querySelectorAll("[data-add]").forEach(b => {
      b.onclick = () => { const rec = res.find(x => x.id === b.dataset.add); if (rec) sendFriendReq(rec); b.disabled = true; b.textContent = "Gönderildi"; };
    });
  }
  function onSearchInput(v) {
    ensureSearchPanel();
    const panel = $("discPanel");
    const q = String(v || "").trim();
    if (q.length < 2) { panel.classList.add("hidden"); return; }
    panel.classList.remove("hidden");
    renderResults(searchLocal(q));                       // anında
    searchRemote(q, remote => {                          // arka planda gelen
      const merged = new Map();
      searchLocal(q).forEach(r => merged.set(r.id, r));
      remote.forEach(r => merged.set(r.id, r));
      renderResults(Array.from(merged.values()));
    }).catch(() => {});
  }


  /* ---- Madde 2: Yeni Kişi Ekle penceresinde kullanıcı adı/e-posta araması ---- */
  function injectAddContactSearch() {
    const body = document.querySelector("#addContactModal .sheet-body");
    if (!body || document.getElementById("acSearchWrap")) return;
    const wrap = document.createElement("div");
    wrap.id = "acSearchWrap";
    wrap.innerHTML = '<label class="field"><span>Kullanıcı adı, ad veya e-posta ile ara</span>' +
      '<input id="acSearch" placeholder="@kullanici_adi veya e-posta" spellcheck="false"></label>' +
      '<div id="acResults" class="disc-results"></div><hr class="soft">';
    body.insertBefore(wrap, body.firstChild);
    let tmr = null;
    $("acSearch").addEventListener("input", e => {
      clearTimeout(tmr);
      const q = e.target.value.trim();
      const box = $("acResults");
      if (q.length < 2) { box.innerHTML = ""; return; }
      tmr = setTimeout(() => {
        renderAc(searchLocal(q));
        searchRemote(q, remote => {
          const m = new Map(); searchLocal(q).forEach(r => m.set(r.id, r)); remote.forEach(r => m.set(r.id, r));
          renderAc(Array.from(m.values()));
        }).catch(() => {});
      }, 300);
    });
  }
  function renderAc(list) {
    const box = $("acResults"); if (!box) return;
    if (!list.length) { box.innerHTML = '<div class="empty-list">Eşleşen kişi yok</div>'; return; }
    box.innerHTML = list.map(r => '<div class="disc-row"><div class="avatar">' +
      (r.avatar ? '<img src="' + esc(r.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((r.name || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
      '<div class="disc-info"><div class="disc-name">' + esc(r.name || r.username) + "</div>" +
      '<div class="disc-sub">' + (r.username ? "@" + esc(r.username) : "") + "</div></div>" +
      '<button class="btn primary xs" data-ac="' + esc(r.id) + '">➕ Arkadaş Ekle</button></div>').join("");
    box.querySelectorAll("[data-ac]").forEach(b => b.onclick = () => {
      const rec = list.find(x => x.id === b.dataset.ac);
      sendFriendReq(rec); b.disabled = true; b.textContent = "Gönderildi";
    });
  }
  /* ---------- rozet + buton ---------- */
  function refreshBadge() {
    const b = $("reqBadge"); if (!b) return;
    const n = pendingIn();
    b.textContent = n > 99 ? "99+" : String(n);
    b.classList.toggle("hidden", !n);
  }
  function injectButton() {
    /* "Arkadaşlar & Teklifler" ana ekrandan kaldirildi -> Profil > Profil sekmesi */
    const host = document.querySelector("#profileModal #tabProfile") || document.querySelector("#profileModal .sheet-body") || document.querySelector("#profileModal");
    if (!host) return;
    let b = $("reqBtn");
    if (b && host.contains(b)) { refreshBadge(); return; }
    if (b) b.remove();
    b = document.createElement("button");
    b.id = "reqBtn"; b.type = "button"; b.className = "invite-top req-btn";
    b.style.cssText = "position:static;width:100%;margin:0 0 12px;display:flex;align-items:center;justify-content:center;gap:6px";
    b.innerHTML = '👥 Arkadaşlar &amp; Teklifler <span class="tb-badge hidden" id="reqBadge">0</span>';
    b.onclick = () => { const pm = $("profileModal"); if (pm) pm.classList.add("hidden"); openReqModal("friends"); };
    host.insertBefore(b, host.firstChild);
    refreshBadge();
  }

  /* ---------- P2P olayları ---------- */
  const prevExt = window.P2PExt;
  window.P2PExt = function (t, rid, d) {
    if (typeof prevExt === "function") { try { prevExt(t, rid, d); } catch (e) {} }
    if (t === "friend-req") onIncomingReq(rid, d);
    else if (t === "friend-ok") {
      const s = reqStore();
      const it = s.outgoing.find(x => x.id === rid);
      if (it) { s.outgoing = s.outgoing.filter(x => x.id !== rid); reqSave(s); }
      const contacts = LS.get("p2p_contacts", {}) || {};
      contacts[rid] = { id: rid, nick: (it && it.name) || rid, avatar: (it && it.avatar) || "", slogan: "", status: "available", ts: Date.now() };
      LS.set("p2p_contacts", contacts);
      toastMsg("Teklifiniz kabul edildi", "ok");
    } else if (t === "friend-no") {
      const s = reqStore(); s.outgoing = s.outgoing.filter(x => x.id !== rid); reqSave(s);
      toastMsg("Teklifiniz reddedildi", "err");
    } else if (t === "whoami") {
      if (d && d.from && window.__p2pSendTo) window.__p2pSendTo(d.from, { t: "whoami-reply", profile: Object.assign({ id: me().id }, { username: me().username || "", name: me().nick || "", avatar: me().avatar || "" }) });
    }
  };

  // Supabase'deki teklifleri/arkadaşları yerele yansıt
  async function syncFromCloud() {
    if (!(window.P2PCloud && window.P2PCloud.configured())) return;
    try {
      const r = await window.P2PCloud.listFriendships();
      if (!r) return;
      const s = reqStore();
      const merge = (local, remote) => {
        const map = new Map(local.map(x => [x.id, x]));
        remote.forEach(x => { if (!map.has(x.id)) map.set(x.id, x); });
        return Array.from(map.values());
      };
      s.incoming = merge(s.incoming, r.incoming);
      s.outgoing = merge(s.outgoing, r.outgoing);
      reqSave(s);
      // arkadaşları kişi listesine ekle
      const contacts = LS.get("p2p_contacts", {}) || {};
      let changed = false;
      r.friends.forEach(f => {
        if (!contacts[f.id]) { contacts[f.id] = { id: f.id, nick: f.name || f.username, username: f.username, avatar: f.avatar, status: "available", ts: Date.now() }; changed = true; }
      });
      if (changed) { LS.set("p2p_contacts", contacts); try { if (window.P2PRefresh) window.P2PRefresh(); } catch (e) {} }
      renderReqModal();
    } catch (e) {}
  }
  function boot() {
    injectButton(); publishSelf(); refreshBadge(); injectAddContactSearch();
    syncFromCloud(); setInterval(syncFromCloud, 30000);
    setInterval(injectAddContactSearch, 1500);
    const inp = $("chatSearch");
    if (inp) {
      let tmr = null;
      inp.addEventListener("input", e => { clearTimeout(tmr); tmr = setTimeout(() => onSearchInput(e.target.value), 350); });
    }
    setTimeout(() => { injectButton(); refreshBadge(); }, 800);
  }
  window.P2PDiscover = { openMiniProfile, renderFriends, recordOutgoing, onCancelReq, searchLocal, searchRemote, searchAll, sendFriendReq, openReqModal, reqStore, onIncomingReq, acceptReq, rejectReq, publishSelf, refreshBadge };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* --- arkadas silme: bulut kaydi + yerel liste birlikte silinsin --- */
document.addEventListener("click", function (e) {
  var b = e.target && e.target.closest ? e.target.closest("[data-remove]") : null;
  if (!b) return;
  var id = b.getAttribute("data-remove");
  if (!id) return;
  function finish() {
    try {
      var c = JSON.parse(localStorage.getItem("p2p_contacts") || "{}");
      if (c[id]) { delete c[id]; localStorage.setItem("p2p_contacts", JSON.stringify(c)); }
    } catch (err) {}
    try {
      var rs = JSON.parse(localStorage.getItem("p2p_reqs") || "{}");
      if (rs.friends) rs.friends = rs.friends.filter(function (x) { return x.id !== id; });
      if (rs.incoming) rs.incoming = rs.incoming.filter(function (x) { return x.id !== id; });
      if (rs.outgoing) rs.outgoing = rs.outgoing.filter(function (x) { return x.id !== id; });
      localStorage.setItem("p2p_reqs", JSON.stringify(rs));
    } catch (err) {}
    try { var row = document.querySelector('.fr-row[data-fr="' + id + '"]'); if (row) row.remove(); } catch (err) {}
    try { if (window.P2PRefresh) window.P2PRefresh(); } catch (err) {}
    try { if (window.P2PDiscover && window.P2PDiscover.renderFriends) window.P2PDiscover.renderFriends(); } catch (err) {}
  }
  try {
    if (window.P2PCloud && window.P2PCloud.removeFriendship) window.P2PCloud.removeFriendship(id).then(finish).catch(finish);
    else finish();
  } catch (err) { finish(); }
}, true);
