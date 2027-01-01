/* ==========================================================
   Modül: 6 (alt sekmeler) · 7 (durum halkası + IndexedDB 24sa)
          · 10 (arama geçmişi)
   app.js'in yanında yüklenir; ana dosyaya yalnızca kanca eklenir.
   Dış bağımlılık yok, Vanilla JS.
   ========================================================== */
(function () {
  "use strict";

  /* ---------- küçük yardımcılar ---------- */
  const $ = id => document.getElementById(id);
  // basit bildirim (app.js'teki toast IIFE içinde olduğu için burada yerel)
  function toastMsg(msg, kind) {
    try {
      let el = document.getElementById("featToast");
      if (!el) {
        el = document.createElement("div");
        el.id = "featToast";
        el.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:9999;padding:9px 14px;border-radius:12px;font:600 12.5px/1.3 system-ui,sans-serif;color:#fff;background:#1f2b3d;box-shadow:0 8px 24px rgba(0,0,0,.45);transition:opacity .2s;pointer-events:none;max-width:88vw;text-align:center";
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.background = kind === "err" ? "#b91c1c" : kind === "ok" ? "#15803d" : "#1f2b3d";
      el.style.opacity = "1";
      clearTimeout(el._t);
      el._t = setTimeout(() => { el.style.opacity = "0"; }, 2200);
    } catch (e) {}
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* =====================================================
     7) IndexedDB durum deposu (24 saat)
     ===================================================== */
  const DAY = 24 * 60 * 60 * 1000;
  const DB_NAME = "p2p_status_db", STORE = "statuses";
  let dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const st = db.createObjectStore(STORE, { keyPath: "id" });
          st.createIndex("owner", "owner", { unique: false });
          st.createIndex("expiresAt", "expiresAt", { unique: false });
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(mode, fn) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, mode);
      const st = t.objectStore(STORE);
      let out; try { out = fn(st); } catch (e) { rej(e); return; }
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  const dbPut = rec => tx("readwrite", st => st.put(rec));
  const dbDel = id => tx("readwrite", st => st.delete(id));
  const dbGetAll = () => tx("readonly", st => st.getAll());

  // Medya kaydı: { id, owner, kind, blob, mime, ts, expiresAt, viewers:[], reactions:[], comments:[] }
  // Not: yorum/reaksiyon sohbet mesajlarında da tutulur; durum silinince sohbet kayıtları SİLİNMEZ.
  async function purgeExpired() {
    const now = Date.now();
    const all = await dbGetAll();
    for (const r of all) if (r.expiresAt <= now) await dbDel(r.id);
    return all.filter(r => r.expiresAt > now);
  }

  /* =====================================================
     7) Dilimli SVG halka (1–10 dilim; izlenen=gri, izlenmeyen=yeşil)
     ===================================================== */
  function ringSVG(total, viewedCount, size) {
    size = size || 56;
    if (!total) return "";
    total = Math.max(1, Math.min(10, total));
    const r = size / 2 - 2.5, cx = size / 2, cy = size / 2;
    const gap = total === 1 ? 0 : 6;               // derece cinsinden boşluk
    const seg = 360 / total;
    let paths = "";
    for (let i = 0; i < total; i++) {
      const viewed = i < viewedCount;
      const color = viewed ? "#8b96a8" : "#25d366";
      if (total === 1) {
        // tek medya: kesintisiz tam halka
        paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="3"/>`;
        continue;
      }
      // stroke-dasharray ile her dilim için ayrı kesik yay; aralarında belirgin boşluk
      const C = 2 * Math.PI * r, arcLen = C / total;
      const dash = Math.max(1, arcLen - 6), offset = -(i * arcLen);
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="3" ` +
               `stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" ` +
               `transform="rotate(-90 ${cx} ${cy})"/>`;
    }
    return `<svg class="status-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">${paths}</svg>`;
  }
  function arc(cx, cy, r, a0, a1) {
    const rad = a => (a - 90) * Math.PI / 180;
    const x0 = cx + r * Math.cos(rad(a0)), y0 = cy + r * Math.sin(rad(a0));
    const x1 = cx + r * Math.cos(rad(a1)), y1 = cy + r * Math.sin(rad(a1));
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  /* =====================================================
     6) Alt sekme çubuğu (Sohbetler / Durum / Aramalar)
     ===================================================== */
  const TABS = { chats: "chats", status: "status", calls: "calls" };
  let curTab = "chats";
  function injectTabBar() {
    const side = document.querySelector(".sidebar");
    if (!side || $("tabBar")) return;
    const bar = document.createElement("nav");
    bar.id = "tabBar"; bar.className = "tab-bar";
    bar.innerHTML =
      '<button class="tb-item active" data-tab="chats"><span class="tb-ico"><img src="icons/chat.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></span><span class="tb-lbl">Sohbetler</span><span class="tb-badge hidden" id="tbChatsBadge">0</span></button>' +
      '<button class="tb-item" data-tab="status"><span class="tb-ico"><img src="icons/status.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></span><span class="tb-lbl">Durum</span><i class="tb-dot hidden" id="tbStatusDot"></i></button>' +
      '<button class="tb-item" data-tab="calls"><span class="tb-ico"><img src="icons/phone.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></span><span class="tb-lbl">Aramalar</span><span class="tb-badge red hidden" id="tbMissedBadge">0</span></button>' +
      '<button class="tb-item" data-tab="communities"><span class="tb-ico"><img src="icons/group.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></span><span class="tb-lbl">Topluluklar</span><span class="tb-badge red hidden" id="tbCommBadge">0</span></button>';
    side.appendChild(bar);
    bar.querySelectorAll(".tb-item").forEach(b => b.addEventListener("click", e => {
      if (b.dataset.tab === "calls" && e.target.id === "tbMissedBadge") {}
      showTab(b.dataset.tab);
    }));
    // Kırmızı cevapsız rozetine tıklanınca doğrudan Aramalar sekmesi + sayaç sıfırlansın
    $("tbMissedBadge").addEventListener("click", e => {
      e.stopPropagation();
      clearMissed();
      showTab("calls");
    });
    // Durum/Arama içerik paneli
    const panel = document.createElement("section");
    panel.id = "tabPanel"; panel.className = "tab-panel-wrap hidden";
    side.insertBefore(panel, bar);
    showTab("chats");
  }
  function showTab(t) {
    curTab = t;
    document.querySelectorAll(".tb-item").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
    const chatList = $("chatList"), search = document.querySelector(".search-wrap"), panel = $("tabPanel");
    const isChats = t === "chats";
    const isCalls = t === "calls";
    if (chatList) chatList.classList.toggle("hidden", !isChats);
    if (search) search.classList.toggle("hidden", !isChats);
    panel.classList.toggle("hidden", isChats);
    /* ARAMALAR sekmesinde kendi profil avatarı + durum alanı + diğer kullanıcı durumları GİZLİ */
    const sideHead = document.querySelector(".sidebar .side-head");
    const statusRow = document.querySelector(".sidebar .status-row");
    if (sideHead) { if (isCalls) sideHead.style.setProperty("display", "none", "important"); else sideHead.style.removeProperty("display"); }
    if (statusRow) { if (isCalls) statusRow.style.setProperty("display", "none", "important"); else statusRow.style.removeProperty("display"); }
    { const strip = $("stStrip"); if (strip) strip.classList.toggle("hidden", t === "status" || isCalls); }
    /* Topluluklar sekmesinde profil avatari + isim + durum seridi gizli (yalniz Sohbetler/Durum'da gorunur) */
    { const _sb = document.querySelector(".sidebar"); if (_sb) { _sb.classList.toggle("tab-communities", t === "communities"); _sb.classList.toggle("tab-nonchat", t !== "chats"); } }
    /* eski sekme icerigi yeni sekmede gorunmesin: paneli hemen temizle, gec gelen render yoksayilir */
    window.__p2pTabSeq = (window.__p2pTabSeq || 0) + 1;
    if (!isChats && panel) { panel.innerHTML = '<div class="empty-list">Yükleniyor…</div>'; panel.dataset.tab = t; }
    if (t === "status") {
      const seq = window.__p2pTabSeq;
      const showUnavailable = () => {
        if (seq !== window.__p2pTabSeq || panel.dataset.tab !== "status" || !panel.querySelector("[data-status-loading]")) return;
        panel.innerHTML = '<div class="empty-list">Durumlar şu anda yüklenemedi. Yeniden denemek için başka bir sekmeye geçip Durum’u açın.</div>';
      };
      panel.firstElementChild.setAttribute("data-status-loading", "");
      const timer = setTimeout(showUnavailable, 12000);
      renderStatusTab().catch(showUnavailable).finally(() => clearTimeout(timer));
    }
    if (t === "calls") renderCallsTab();
    if (t === "communities") { renderCommunitiesTab(); try { gvSync(true); } catch (e) {} }
  }

  /* ---------- rozetler ---------- */
  function setBadge(id, n) {
    const el = $(id); if (!el) return;
    el.textContent = n > 99 ? "99+" : String(n);
    el.classList.toggle("hidden", !n);
  }
  function refreshBadges() {
    // Sohbet okunmamış sayacı: ana uygulamanın unread objesi (localStorage "p2p_unread")
    const unread = LS.get("p2p_unread", {});
    /* GRUPLAR sohbetler rozetine yazilmaz: yalniz kisi sohbetleri (g: ile baslamayanlar) */
    let total = 0;
    Object.keys(unread || {}).forEach(function (k) { if (String(k).indexOf("g:") !== 0) total += (+unread[k] || 0); });
    setBadge("tbChatsBadge", total);
    setBadge("tbMissedBadge", LS.get("p2p_missed_unread", 0));
    try {
      var _iv = LS.get("p2p_group_invites", []) || [], _rq = LS.get("p2p_group_reqs", {}) || {}, _gs = LS.get("p2p_groups", {}) || {}, _me = gvMe(), _nr = 0;
      for (var _k in _rq) { var _gg = _gs[_k]; if (_gg && _gg.creator === _me) _nr += (_rq[_k] || []).length; }
      setBadge("tbCommBadge", (_iv.length || 0) + _nr);
    } catch (e) {}
    refreshStatusDot();
  }
  async function refreshStatusDot() {
    const items = await purgeExpired();
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const others = items.filter(x => x.owner !== mine);
    const unseen = others.some(x => !(x.viewers || []).includes(mine));
    const dot = $("tbStatusDot"); if (dot) dot.classList.toggle("hidden", !unseen);
  }
  function clearMissed() { LS.set("p2p_missed_unread", 0); setBadge("tbMissedBadge", 0); }
  /* ana uygulama her mesaj yaziminda burayi cagirir: rozetler + acik Topluluklar listesi tazelenir */
  try { window.P2PRefreshBadge = function () { try { refreshBadges(); if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {} }; } catch (e) {}

  /* =====================================================
     7) Durum sekmesi: "Durumum" + "Son Güncellemeler"
     ===================================================== */
  /* ---- kendi kimliklerim: yerel id + bulut (auth) id ---- */
  let __myCloudId = "", __myCloudAt = 0;
  async function myIdSet() {
    const p = LS.get("p2p_profile_v2", {}) || {};
    const set = {};
    if (p.id) set[p.id] = 1;
    if (p.uid) set[p.uid] = 1;
    if (p.cloudId) set[p.cloudId] = 1;
    if (!__myCloudId || Date.now() - __myCloudAt > 60000) {
      try {
        if (window.P2PCloud && typeof window.P2PCloud.currentUser === "function") {
          const u = await window.P2PCloud.currentUser();
          if (u && u.id) { __myCloudId = String(u.id); __myCloudAt = Date.now(); }
        }
      } catch (e) {}
    }
    if (__myCloudId) set[__myCloudId] = 1;
    return set;
  }

  async function renderStatusTab() {
    const panel = $("tabPanel"); if (!panel) return;
    const _seq = (window.__p2pTabSeq || 0);
    const items = await purgeExpired();
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const mineSet = await myIdSet();
    const isMineOwner = function (o) { return !!(o && mineSet[o]); };
    const seenByMe = function (v) { return (v || []).some(function (id) { return !!mineSet[id]; }); };
    const contacts = LS.get("p2p_contacts", {});
    // --- BULUT durumları (arkadaşım çevrimdışı olsa da görünür) ---
    let cloudItems = [];
    const ownerHint = {};
    if (window.P2PCloud && window.P2PCloud.configured()) {
      try {
        const rows = await window.P2PCloud.friendStatuses();
        for (const r of rows) {
          try { if (r && r.owner && (r.owner.full_name || r.owner.username || r.owner.avatar_url)) ownerHint[(r.owner_id === mine) ? mine : r.owner_id] = r.owner; } catch (eH) {}
          if (items.some(x => x.id === r.id)) continue;         // yerelde varsa tekrar ekleme
          const ownerId = isMineOwner(r.owner_id) ? mine : r.owner_id;
          const base = { id: r.id, owner: ownerId, kind: r.media_type, blob: null, mime: "",
            media_path: r.media_path || "", caption: r.caption || r.cap || "",
            url: "", name: "", ts: new Date(r.created_at).getTime(),
            expiresAt: new Date(r.expires_at).getTime(), viewers: [], reactions: [], comments: [], cloud: true };
          // Retain diagnostics on the in-memory item; do not persist signed URLs or credentials.
          base.mediaLoad = { stage: "start", pathPresent: !!base.media_path, urlReceived: false, httpStatus: 0, error: "" };
          try {
            if (!base.media_path) {
              base.mediaLoad.stage = "missing-path";
              base.mediaLoad.error = "Status record has no media_path";
            } else if (!window.P2PCloud || typeof window.P2PCloud.signedUrl !== "function") {
              base.mediaLoad.stage = "signer-unavailable";
              base.mediaLoad.error = "P2PCloud.signedUrl unavailable";
            } else {
              const u = await window.P2PCloud.signedUrl(base.media_path);
              if (!u) {
                base.mediaLoad.stage = "signing-failed";
                base.mediaLoad.error = "signedUrl returned no URL";
              } else {
                base.url = u;
                base.mediaLoad.urlReceived = true;
                base.mediaLoad.stage = "downloading";
                const response = await fetch(u);
                base.mediaLoad.httpStatus = response.status || 0;
                if (!response.ok) throw new Error("Media fetch HTTP " + response.status);
                const bl = await response.blob();
                if (!bl || !bl.size) throw new Error("Media response was empty");
                base.blob = bl;
                base.mime = bl.type || "";
                base.mediaLoad.stage = "loaded";
                base.mediaLoad.error = "";
              }
            }
          } catch (mediaErr) {
            base.mediaLoad.stage = base.mediaLoad.urlReceived ? "download-failed" : (base.mediaLoad.stage === "start" ? "signing-failed" : base.mediaLoad.stage);
            base.mediaLoad.error = String(mediaErr && mediaErr.message || mediaErr || "Unknown media load error").slice(0, 240);
            try { console.warn("[status-media] load failed", { id: base.id, pathPresent: !!base.media_path, stage: base.mediaLoad.stage, httpStatus: base.mediaLoad.httpStatus, error: base.mediaLoad.error }); } catch (eLog) {}
          }
          cloudItems.push(base);
        }
      } catch (e) { /* ağ yoksa yerel liste kalır */ }
    }
    const allItems = items.concat(cloudItems);
    const myItems = allItems.filter(x => isMineOwner(x.owner));
    const others = allItems.filter(x => !isMineOwner(x.owner));

    // gruplama: sahibe göre
    const byOwner = {};
    others.forEach(x => { (byOwner[x.owner] = byOwner[x.owner] || []).push(x); });
    const owners = Object.keys(byOwner).sort((a, b) => Math.max(...byOwner[b].map(z => z.ts)) - Math.max(...byOwner[a].map(z => z.ts)));

    const myAvatar = (LS.get("p2p_profile_v2", {}) || {}).avatar || "";
    /* --- sahip adlari: rehber -> bulut -> "Bir kişi" (asla undefined) --- */
    /* --- sahip adi + PROFIL FOTOGRAFI: rehber -> durum satiri -> bulut -> RPC --- */
    const names = {};
    function putName(o, nm, av) {
      if (!o) return;
      const cur = names[o] || {};
      const nick = (nm && String(nm).trim()) ? String(nm).trim() : cur.nick || "";
      const avatar = (av && String(av).trim()) ? String(av).trim() : cur.avatar || "";
      if (nick || avatar) names[o] = { nick: nick, avatar: avatar };
    }
    owners.forEach(function (o) {
      const c = contacts[o] || {};
      putName(o,
        c.nick || c.full_name || c.fullName || c.name || c.displayName || (c.username ? "@" + c.username : ""),
        c.avatar || c.avatar_url || c.photo || c.photo_url || "");
    });
    owners.forEach(function (o) {
      const q = ownerHint[o] || {};
      putName(o, q.full_name || (q.username ? "@" + q.username : ""), q.avatar_url || q.avatar || "");
    });
    // eksik kalanlar (ad veya avatar) icin buluttan profil cek
    const missing = owners.filter(function (o) { return !names[o] || !names[o].avatar; });
    if (missing.length && window.P2PCloud && typeof window.P2PCloud.profilesByIds === "function") {
      try {
        const map = await window.P2PCloud.profilesByIds(missing);
        missing.forEach(function (o) {
          const q = (map && map[o]) || {};
          putName(o, q.full_name || (q.username ? "@" + q.username : ""), q.avatar_url || q.avatar || "");
        });
      } catch (e) {}
    }
    if (missing.length && window.P2PCloud && typeof window.P2PCloud.profilesBasic === "function") {
      const still = missing.filter(function (o) { return !names[o] || !names[o].avatar; });
      if (still.length) {
        try {
          const map2 = await window.P2PCloud.profilesBasic(still);
          still.forEach(function (o) {
            const q = (map2 && map2[o]) || {};
            putName(o, q.full_name || (q.username ? "@" + q.username : ""), q.avatar_url || q.avatar || "");
          });
        } catch (e) {}
      }
    }
    /* "Bir kişi" gibi kayit yok: adi cozulemeyen sahip listeye HIC yazilmaz */
    const showOwners = owners.filter(function (o) { return !!(names[o] && names[o].nick) || !!(window.P2PMask && (P2PMask.isBlocked(o) || P2PMask.isDeleted(o))); });

    /* --- Yeni durum ekle: daire icinde sadece yesil + (kenar rozeti YOK) --- */
    let h = '<div class="st-section-title">Durum ekle</div>';
    h += '<div class="st-row mine" id="stMine" data-p2p-own="1">' +
      '<div class="st-avatar-wrap" style="position:relative;width:46px;height:46px;flex:none">' +
        '<div class="st-avatar st-add" data-act="addStatus" data-p2p-add="1" style="position:absolute;inset:0;border-radius:50%;background:transparent;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer"><svg viewBox="0 0 56 56" width="100%" height="100%" style="display:block" aria-hidden="true"><path fill="#25d366" fill-rule="evenodd" d="M28 0A28 28 0 1 0 28 56A28 28 0 1 0 28 0ZM24.5 12H31.5V24.5H44V31.5H31.5V44H24.5V31.5H12V24.5H24.5Z"/></svg></div>' +
      '</div>' +
      '<div class="st-info"><div class="st-name">Yeni durum</div>' +
      '<div class="st-sub">Metin, fotoğraf veya video ekleyin</div></div></div>';

    /* --- Diger kullanicilarin durumlari: ad + profil fotografi --- */
    h += '<div class="st-section-title">Son Güncellemeler</div>';
    if (!showOwners.length) h += '<div class="st-sub" style="padding:10px 4px">Henüz durum yok</div>';
    showOwners.forEach(function (o) {
      const list = byOwner[o] || [];
      let nm = (names[o] && names[o].nick) || "";
      let av = (names[o] && names[o].avatar) || "";
      try { if (window.P2PMask) { const _mk = P2PMask.name(o, ""); if (_mk) { nm = _mk; av = P2PMask.avatar(o, ""); } } } catch (eM) {}
      const viewed = list.filter(function (x) {
        return seenByMe((x.viewers || []).concat(x.views || []));
      }).length;
      const ringColor = (list.length && viewed >= list.length) ? "#8b96a8" : "#22c55e";
      h += '<div class="st-row" data-owner="' + esc(o) + '">' +
        '<div class="st-avatar-wrap" style="position:relative;width:56px;height:56px;flex:none;border-radius:50%;background:' + ringColor + '">' +
          '<div class="st-avatar" style="position:absolute;inset:3px;width:auto;height:auto;border-radius:50%;overflow:hidden;background:var(--surface-3,#1b2942);display:flex;align-items:center;justify-content:center;font-weight:700">' +
            (av ? '<img src="' + esc(av) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block">' : esc(nm.slice(0, 1).toUpperCase())) +
          '</div>' +
        '</div>' +
        '<div class="st-info"><div class="st-name">' + esc(nm) + '</div>' +
        '<div class="st-sub">' + list.length + ' durum · ' + timeAgo(Math.max.apply(null, list.map(function (z) { return z.ts; }))) + '</div></div></div>';
    });

    if ((window.__p2pTabSeq || 0) !== _seq) return;
    panel.innerHTML = h;

    panel.querySelectorAll("[data-act='addStatus']").forEach(b => b.onclick = e => { e.stopPropagation(); openAddStatusMenu(); });
    panel.querySelectorAll("[data-act='manageStatus']").forEach(b => b.onclick = () => manageMyStatus(myItems));
    panel.querySelectorAll(".st-row[data-owner]").forEach(r => r.onclick = () => {
      const l = byOwner[r.dataset.owner] || [];
      try { if (window.StatusRow && StatusRow.markSeen) StatusRow.markSeen(l.map(x => x.id)); } catch (e1) {}
      var liveOwners = owners.filter(function (o) { return (byOwner[o] || []).some(function (x) { return !(x.expiresAt && x.expiresAt <= Date.now()); }); });
      var qAt = liveOwners.indexOf(r.dataset.owner); if (qAt < 0) { liveOwners.push(r.dataset.owner); qAt = liveOwners.length - 1; }
      openStatusViewer(r.dataset.owner, l, { owners: liveOwners, byOwner: byOwner, at: qAt });
      setTimeout(() => { try { renderStatusTab(); } catch (e2) {} }, 700);
      setTimeout(() => { try { if (window.StatusRow) StatusRow.refresh(); } catch (e3) {} }, 1000);
    });
    try { decorateChatRings(); } catch (e) {}
    const mineRow = panel.querySelector("#stMine");
    if (mineRow) mineRow.onclick = e => {
      if (e.target.closest("[data-act]") || e.target.closest("button")) return;
      openAddStatusMenu();   /* avatar = SADECE ekleme; izleme ana sayfa avatarinda */
    };
  }
  function timeAgo(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return "Az önce";
    if (m < 60) return m + " dk önce";
    const h = Math.floor(m / 60); if (h < 24) return h + " sa önce";
    return Math.floor(h / 24) + " gün önce";
  }

  /* ---- durum ekleme (max 10 medya; video 10 sn) ---- */
  function pickStatusMedia(capture) {
    const inp = document.createElement("input");
    inp.type = "file"; inp.multiple = !capture;
    inp.accept = capture === "photo" ? "image/*" : capture === "video" ? "video/*" : "image/*,video/*";
    if (capture) inp.setAttribute("capture", "environment");
    inp.onchange = async () => {
      const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
      const cur = (await purgeExpired()).filter(x => x.owner === mine);
      let room = 10 - cur.length;
      if (room <= 0) return toastMsg("En fazla 10 medya ekleyebilirsiniz", "err");
      for (const f of Array.from(inp.files).slice(0, room)) {
        if (f.type.startsWith("video/")) {
          const dur = await videoDuration(f);
          if (dur > 50.5) { toastMsg("Videolar en fazla 50 saniye olabilir: " + f.name, "err"); continue; }
        }
        const rec = { id: "st_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7), owner: mine,
          kind: f.type.startsWith("video/") ? "video" : "image", blob: f, mime: f.type, name: f.name,
          ts: Date.now(), expiresAt: Date.now() + DAY, viewers: [], reactions: [], comments: [] };
        await dbPut(rec);
        // P2P: alıcı çevrimiçiyse doğrudan aktar
        if (typeof window.__p2pBroadcastStatus === "function") window.__p2pBroadcastStatus(rec);
        // BULUT: 24 saat herkese açık (gönderici çevrimdışı olsa da izlenir)
        if (window.P2PCloud && window.P2PCloud.configured()) {
          window.P2PCloud.uploadStatus({ id: rec.id, blob: f, type: rec.kind, durationSec: rec.durationSec || 0, musicUrl: rec.musicUrl || "", caption: "" })
            .catch(e => toastMsg("Durum buluta yüklenemedi: " + (e.message || e), "err"));
        }
      }
      toastMsg("Durum eklendi", "ok");
      refreshBadges(); renderStatusTab();
    };
    inp.click();
  }
  function replaceStatusMedia(old) {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*,video/*";
    inp.onchange = async () => {
      const f0 = inp.files && inp.files[0]; if (!f0) return;
      if (f0.type.startsWith("video/")) {
        const dur = await videoDuration(f0);
        if (dur > 50.5) return toastMsg("Videolar en fazla 50 saniye olabilir", "err");
      }
      const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
      if (old) await dbDel(old.id);
      const rec = { id: "st_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7), owner: mine,
        kind: f0.type.startsWith("video/") ? "video" : "image", blob: f0, mime: f0.type, name: f0.name,
        ts: Date.now(), expiresAt: old ? old.expiresAt : Date.now() + DAY, viewers: [], reactions: [], comments: [] };
      await dbPut(rec);
      if (typeof window.__p2pBroadcastStatus === "function") window.__p2pBroadcastStatus(rec);
      toastMsg("Durum güncellendi", "ok");
      refreshBadges(); renderStatusTab();
    };
    inp.click();
  }
  function openAddStatusMenu() {
    const wrap = document.createElement("div"); wrap.className = "modal";
    wrap.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Durum ekle</h2>' +
      '<button class="icon-btn" data-x>✕</button></header><div class="sheet-body">' +
      '<button class="btn ghost block" data-a="gallery">🖼 Galeriden seç</button>' +
      '<button class="btn ghost block" data-a="photo">📷 Anlık Fotoğraf Çek</button>' +
      '<button class="btn ghost block" data-a="video">🎥 Anlık Video Çek</button>' +
      '<button class="btn ghost block" data-a="text">✏️ Yazı</button></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("[data-x]").onclick = () => wrap.remove();
    wrap.querySelectorAll("[data-a]").forEach(b => b.onclick = () => { wrap.remove(); if (b.dataset.a === "text") return openTextStatus(); pickStatusMedia(b.dataset.a === "gallery" ? undefined : b.dataset.a); });
  }

  /* ---- yazi durumu: metin -> PNG -> mevcut fotograf yolu ---- */
  async function saveStatusFile(f) {
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const cur = (await purgeExpired()).filter(x => x.owner === mine);
    if (10 - cur.length <= 0) return toastMsg("En fazla 10 medya ekleyebilirsiniz", "err");
    const rec = { id: "st_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7), owner: mine,
      kind: "image", blob: f, mime: f.type, name: f.name,
      ts: Date.now(), expiresAt: Date.now() + DAY, viewers: [], reactions: [], comments: [] };
    await dbPut(rec);
    if (typeof window.__p2pBroadcastStatus === "function") window.__p2pBroadcastStatus(rec);
    if (window.P2PCloud && window.P2PCloud.configured()) {
      window.P2PCloud.uploadStatus({ id: rec.id, blob: f, type: "image", durationSec: 0, musicUrl: "", caption: "" })
        .catch(e => toastMsg("Durum buluta yüklenemedi: " + (e.message || e), "err"));
    }
    toastMsg("Durum eklendi", "ok");
    refreshBadges(); renderStatusTab();
  }
  function textToPng(text, bg) {
    return new Promise(res => {
      const W = 1080, H = 1920, cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const g = cv.getContext("2d");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      let fs = 76, lines = [];
      const wrapAt = () => {
        g.font = "600 " + fs + "px sans-serif"; lines = [];
        String(text).split("\n").forEach(par => {
          let line = "";
          par.split(/\s+/).forEach(w => {
            const t = line ? line + " " + w : w;
            if (g.measureText(t).width > W - 160 && line) { lines.push(line); line = w; } else line = t;
          });
          lines.push(line);
        });
      };
      wrapAt();
      while (lines.length * fs * 1.25 > H - 300 && fs > 34) { fs -= 6; wrapAt(); }
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
      const lh = fs * 1.25, y0 = H / 2 - (lines.length - 1) * lh / 2;
      lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * lh));
      cv.toBlob(b => res(b), "image/png");
    });
  }
  function openTextStatus() {
    const COLORS = ["#128c7e", "#25d366", "#7c3aed", "#e11d48", "#f59e0b", "#0ea5e9", "#111827"];
    let bg = COLORS[0];
    const wrap = document.createElement("div"); wrap.className = "modal";
    wrap.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Yazı durumu</h2>' +
      '<button class="icon-btn" data-x>✕</button></header><div class="sheet-body">' +
      '<div data-prev style="border-radius:14px;min-height:170px;display:flex;align-items:center;justify-content:center;padding:18px;' +
      'text-align:center;color:#fff;font-size:20px;font-weight:600;word-break:break-word;white-space:pre-wrap;background:' + bg + '">Yazınız</div>' +
      '<textarea data-t maxlength="250" rows="3" placeholder="Bir şey yazın..." style="width:100%;margin-top:10px;box-sizing:border-box"></textarea>' +
      '<div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap">' +
      COLORS.map(c => '<button type="button" data-c="' + c + '" style="width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:' + c + '"></button>').join("") +
      '</div><button class="btn primary block" data-ok>Paylaş</button></div></div>';
    document.body.appendChild(wrap);
    const prev = wrap.querySelector("[data-prev]"), ta = wrap.querySelector("[data-t]");
    ta.oninput = () => { prev.textContent = ta.value || "Yazınız"; };
    wrap.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { bg = b.dataset.c; prev.style.background = bg; });
    wrap.querySelector("[data-x]").onclick = () => wrap.remove();
    wrap.querySelector("[data-ok]").onclick = async () => {
      const t = (ta.value || "").trim();
      if (!t) return toastMsg("Lütfen bir yazı girin", "err");
      const blob = await textToPng(t, bg);
      if (!blob) return toastMsg("Yazı durumu oluşturulamadı", "err");
      wrap.remove();
      await saveStatusFile(new File([blob], "yazi_durumu.png", { type: "image/png" }));
    };
    setTimeout(() => { try { ta.focus(); } catch (e) {} }, 50);
  }
  function videoDuration(f) {
    return new Promise(res => {
      const v = document.createElement("video"); v.preload = "metadata";
      v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); res(v.duration || 0); };
      v.onerror = () => res(0);
      v.src = URL.createObjectURL(f);
    });
  }

  /* ---- kendi durumlarını yönet (sil) ---- */
  function manageMyStatus(list) {
    const box = $("statusViewerModalBody") || null;
    const wrap = document.createElement("div");
    wrap.className = "modal";
    wrap.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Durumumu yönet</h2>' +
      '<button class="icon-btn" data-x>✕</button></header><div class="sheet-body">' +
      list.map(x => '<div class="st-manage-row"><span>' + (x.kind === "video" ? "🎬" : "🖼") + " " + esc(x.name || "medya") +
        '</span><span class="st-manage-btns"><button class="btn ghost xs" data-rep="' + esc(x.id) + '">🔄 Değiştir</button>' +
        '<button class="btn danger xs" data-del="' + esc(x.id) + '">Sil</button></span></div>').join("") +
      '<button class="btn ghost block" data-add>＋ Yeni medya ekle</button></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("[data-x]").onclick = () => wrap.remove();
    wrap.querySelector("[data-add]").onclick = () => { wrap.remove(); pickStatusMedia(); };
    // Değiştir: eski kaydı silip seçilen yeni medyayı aynı yer için ekler (yayın de yenilenir)
    wrap.querySelectorAll("[data-rep]").forEach(b => b.onclick = () => {
      const old = list.find(z => z.id === b.dataset.rep);
      wrap.remove();
      replaceStatusMedia(old);
    });
    wrap.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      await dbDel(b.dataset.del); toastMsg("Durum silindi", "ok");
      wrap.remove(); refreshBadges(); renderStatusTab();
    });
  }

  /* ---- tam ekran durum oynatıcı (fotoğraf/video, otomatik ilerleme, izleyenler, reaksiyon) ---- */
  function svName(owner, mine, c) {
    try { var _mk = window.P2PMask && window.P2PMask.name(owner, ""); if (_mk) return _mk; } catch (eM) {}
    if (owner === mine) {
      const p = LS.get("p2p_profile_v2", {}) || {};
      const el = document.getElementById("meName");
      return p.fullName || p.full_name || p.nick || (el && el.textContent.trim()) || "Durumum";
    }
    c = c || {};
    return c.full_name || c.fullName || c.nick || c.name || c.displayName || (c.username ? "@" + c.username : "") || "Kişi";
  }
  function viewsCountOf(x) {
    var m = {};
    ((x && x.views) || []).forEach(function (v) { if (v && v.by) m[v.by] = 1; });
    ((x && x.viewers) || []).forEach(function (id) { if (id) m[id] = 1; });
    return Object.keys(m).length;
  }
  function openStatusViewer(owner, list, queue) {
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const contacts = LS.get("p2p_contacts", {});
    const c = contacts[owner] || {};
    const ov = document.createElement("div");
    ov.className = "status-viewer";
    ov.dataset.idx = "0"; ov.dataset.paused = "0";
    ov.innerHTML =
      '<div class="sv-top"><div class="sv-bars"></div>' +
      '<div class="sv-head"><button class="sv-btn" data-x>← Geri</button>' +
      '<span class="sv-who">' + esc(svName(owner, mine, c)) + '</span>' +
      '<button class="sv-btn" data-x2>✕ Kapat</button></div></div>' +
      '<div class="sv-stage"></div>' +
      '<div class="sv-foot">' +
        (owner === mine
          ? '<button class="sv-btn" data-viewers>👁️ İzleyenler (<span data-vc>0</span>)</button>'
          : '<div class="sv-react">' + ["❤️", "👍", "🔥", "😂", "😍", "👏", "😮"].map(e => '<button data-emo="' + e + '">' + e + "</button>").join("") + '<button data-emo-plus="1" title="Daha fazla">＋</button>' + "</div>" +
            '<div class="sv-cmtrow"><input class="sv-cmt" placeholder="💬 Duruma yorum yaz..." maxlength="200"><button class="btn primary xs" data-send>Gönder</button></div>') +
      "</div>";
    document.body.appendChild(ov);

    const SEG = 10000;                     // video: 10 sn'lik dilim
    const IMG_MS = 5000;                   // fotoğraf: gösterim süresi
    let i = 0, timer = null, remain = 0, startedAt = 0, rafId = null, music = null;

    const bars = ov.querySelector(".sv-bars");
    bars.innerHTML = list.map(x => {
      const n = x.kind === "video" ? Math.min(5, Math.max(1, Math.ceil((x.durSec || 10) / 10))) : 1;
      return '<div class="sv-group">' + Array.from({ length: n }, () => '<div class="sv-bar"><i></i></div>').join("") + "</div>";
    }).join("");

    const stage = ov.querySelector(".sv-stage");
    let url = null;

    function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }
    function startTimer(ms) { stopTimer(); remain = ms; startedAt = Date.now(); timer = setTimeout(() => next(), ms); }
    function pauseTimer() { if (timer) { clearTimeout(timer); timer = null; remain = Math.max(0, remain - (Date.now() - startedAt)); } }
    function resumeTimer() { if (!timer && remain > 0) { startedAt = Date.now(); timer = setTimeout(() => next(), remain); } }
    /* yorum yazarken gorsel ilerleme cubugu da dursun */
    function curBar() {
      const g = bars.querySelectorAll(".sv-group");
      return g[i] ? g[i].querySelector("i") : null;
    }
    function barPause() {
      const cur = curBar(); if (!cur) return;
      const gw = cur.parentElement ? cur.parentElement.getBoundingClientRect().width : 0;
      const w = cur.getBoundingClientRect().width;
      const pct = gw > 0 ? Math.min(100, Math.max(0, (w / gw) * 100)) : 0;
      cur.style.transition = "none";
      cur.style.width = pct + "%";
    }
    function barResume(ms) {
      const cur = curBar(); if (!cur) return;
      const pct = parseFloat(cur.style.width) || 0;
      if (pct >= 99.5) return;
      cur.style.transition = "none";
      cur.style.width = pct + "%";
      void cur.offsetWidth;
      const left = Math.max(0, ms || 0) * (1 - pct / 100);
      cur.style.transition = "width " + left + "ms linear";
      cur.style.width = "100%";
    }

    const close = () => { stopTimer(); if (rafId) cancelAnimationFrame(rafId); if (url) URL.revokeObjectURL(url); ov.remove(); };
    ov.querySelector("[data-x]").onclick = close;
    ov.querySelector("[data-x2]").onclick = close;
    // süre dolunca izleyici kendiliğinden kapanır
    var expWatch = setInterval(function () {
      if (!document.body.contains(ov)) { clearInterval(expWatch); return; }
      var now = Date.now();
      var expOf = function (x) { return (x && (x.expiresAt || x.expires_at)) || 0; };
      for (var k = list.length - 1; k >= 0; k--) if (expOf(list[k]) && expOf(list[k]) <= now) list.splice(k, 1);
      if (!list.length) { clearInterval(expWatch); close(); toastMsg("Durumun süresi doldu", "ok"); return; }
      if (i > list.length - 1) i = list.length - 1;
      if (expOf(list[i]) && expOf(list[i]) <= now) { clearInterval(expWatch); close(); toastMsg("Durumun süresi doldu", "ok"); }
    }, 1000);
    var fetchedIds = {};
    function refreshCount(x) {
      try {
        if (!x || !x.id || fetchedIds[x.id]) return;
        if (!(window.P2PCloud && window.P2PCloud.statusInsights)) return;
        fetchedIds[x.id] = 1;
        window.P2PCloud.statusInsights(x.id, x.ts).then(function (s2) {
          if (!s2) return;
          var vmap = {};
          (x.views || []).forEach(function (v) { if (v && v.by) vmap[v.by] = v; });
          (x.viewers || []).forEach(function (id) { if (id && !vmap[id]) vmap[id] = { by: id, ts: x.ts }; });
          (s2.views || []).forEach(function (v) {
            var by = v.viewer_id;
            vmap[by] = Object.assign({}, vmap[by] || {}, { by: by,
              ts: v.viewed_at ? new Date(v.viewed_at).getTime() : Date.now(), profile: v.profile || {} });
          });
          x.views = Object.keys(vmap).map(function (k) { return vmap[k]; });
          try { dbPut(x); } catch (e2) {}
          var el = ov.querySelector("[data-vc]"); if (el) el.textContent = viewsCountOf(x);
        }).catch(function () {});
      } catch (e) {}
    }

    function markViewed(x) {
      if (owner === mine) return;
      x.views = x.views || [];
      try {
        if (window.P2PCloud && window.P2PCloud.markViewed && x.id)
          window.P2PCloud.markViewed(x.id).catch(() => {});
      } catch (e) {}
      if (!x.views.some(v => v.by === mine)) {
        x.views.push({ by: mine, ts: Date.now() });
        x.viewers = (x.viewers || []).concat([mine]);
        dbPut(x);
        if (typeof window.__p2pSendTo === "function")
          window.__p2pSendTo(owner, { t: "status-view", sid: x.id, from: mine, ts: Date.now() });
      }
    }
    function setPaused(on) {
      ov.dataset.paused = on ? "1" : "0";
      const vid = stage.querySelector("video");
      if (vid) { on ? vid.pause() : vid.play().catch(() => {}); }
      if (music) { on ? music.pause() : music.play().catch(() => {}); }
      if (!vid) {
        if (on) { pauseTimer(); try { barPause(); } catch (e) {} }
        else { resumeTimer(); try { barResume(remain); } catch (e) {} }
      }
    }
    function restartCurrent() {
      const vid = stage.querySelector("video");
      if (vid) { try { vid.currentTime = 0; } catch (e) {} vid.play().catch(() => {}); }
      else if (!timer) startTimer(remain || IMG_MS);
      else startTimer(IMG_MS);
      ov.dataset.paused = "0";
    }
    function next() {
      const vid = stage.querySelector("video");
      if (vid && isFinite(vid.duration) && vid.currentTime + SEG / 1000 < vid.duration - 0.4) {
        try { vid.currentTime = Math.min(vid.duration, vid.currentTime + SEG / 1000); } catch (e) {}
        vid.play().catch(() => {});
        return;
      }
      if (i + 1 < list.length) show(i + 1);
      else if (queue && queue.owners && queue.owners.length > 1) {
        // son durum bitti: siradaki kullaniciya gec; her kullanici EN FAZLA BIR KEZ izlenir
        var vis = (queue.visited && queue.visited.slice()) || [];
        if (vis.indexOf(owner) < 0) vis.push(owner);
        var nx = -1;
        for (var t = 0; t < queue.owners.length; t++) {
          var cand = queue.owners[t];
          if (vis.indexOf(cand) >= 0) continue;
          if ((queue.byOwner[cand] || []).length) { nx = t; break; }
        }
        if (nx < 0) { close(); return; }        // tum kullanicilarin durumlari izlendi -> pencere kapanir, bastan baslamaz
        var nowner = queue.owners[nx];
        var nlist = queue.byOwner[nowner] || [];
        close();
        openStatusViewer(nowner, nlist, { owners: queue.owners, byOwner: queue.byOwner, at: nx, visited: vis });
      }
      else close();                              // son durum bitti: pencere kapansın
    }
    function prev() {
      const vid = stage.querySelector("video");
      if (vid && vid.currentTime > SEG / 1000 + 0.4) {
        try { vid.currentTime = Math.max(0, vid.currentTime - SEG / 1000); } catch (e) {}
        vid.play().catch(() => {});
        return;
      }
      if (i > 0) show(i - 1);
      else restartCurrent();                       // ilk medyada: baştan
    }

    function show(idx) {
      if (idx >= list.length) return close();
      if (idx < 0) idx = 0;
      i = idx; ov.dataset.idx = String(idx); ov.dataset.paused = "0";
      const x = list[i];
      markViewed(x);
      stopTimer(); if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (url) URL.revokeObjectURL(url);
      if (!x || (!x.blob && !x.url)) { stage.innerHTML = '<div class="sv-loading">Durum yuklenemedi</div>'; return; }
      url = x.url ? x.url : URL.createObjectURL(x.blob);
      stage.innerHTML = x.kind === "video"
        ? '<video src="' + url + '" playsinline muted></video>'
        : '<img src="' + url + '" alt="">';
      // timeline: öncekiler dolu, mevcut boş
      const groups = bars.querySelectorAll(".sv-group");
      groups.forEach((g, k) => g.querySelectorAll("i").forEach(b => {
        b.style.transition = "none";
        b.style.width = k < idx ? "100%" : "0%";
      }));
      if (x.kind === "video") {
        const vid = stage.querySelector("video");
        const cur = groups[idx] ? groups[idx].querySelector("i") : null;
        const playVideo = () => {
          try { vid.currentTime = 0; } catch (e) {}
          vid.play().catch(() => {});
          const tick = () => {
            if (!vid.isConnected) return;
            const d = vid.duration || 10;
            if (cur) { cur.style.transition = "none"; cur.style.width = Math.min(100, (vid.currentTime / d) * 100) + "%"; }
            if (!vid.ended) rafId = requestAnimationFrame(tick);
          };
          tick();
          vid.onended = () => next();
        };
        if (vid.readyState >= 1) playVideo(); else vid.onloadedmetadata = playVideo;
      } else {
        const cur = groups[idx] ? groups[idx].querySelector("i") : null;
        if (cur) { cur.style.transition = "none"; cur.style.width = "0%"; }
        if (cur) { void cur.offsetWidth; cur.style.transition = "width " + IMG_MS + "ms linear"; cur.style.width = "100%"; }
        startTimer(IMG_MS);
      }
      if (music) music.play().catch(() => {});
      if (owner === mine) { const vc = ov.querySelector("[data-vc]"); if (vc) vc.textContent = viewsCountOf(x); refreshCount(x); }
    }

    /* ---- dokunmatik kontroller: sağ = ileri, sol = geri, basılı tut = duraklat ---- */
    let pressAt = 0, longTimer = null, longFired = false, tracking = false;
    const ignored = t => !!(t && t.closest && t.closest(".sv-head,.sv-foot,.sv-btn,.sv-cmt,input,button,a"));

    function onDown(e) {
      if (ignored(e.target)) return;
      tracking = true; pressAt = Date.now(); longFired = false;
      if (longTimer) clearTimeout(longTimer);
      longTimer = setTimeout(() => { longFired = true; setPaused(true); }, 250);
    }
    function onUp(e) {
      if (!tracking) return;
      tracking = false;
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      if (longFired) { setPaused(false); return; }        // basılı tut → bırakınca devam
      const dt = Date.now() - pressAt;
      if (dt > 450) return;
      const r = ov.getBoundingClientRect();
      let x = r.width / 2;
      if (e.clientX != null) x = e.clientX - r.left;
      else if (e.changedTouches && e.changedTouches[0]) x = e.changedTouches[0].clientX - r.left;
      if (x >= r.width * 0.45) next(); else prev();
    }
    function onCancel() {
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      if (longFired) { setPaused(false); longFired = false; }
      tracking = false;
    }
    if (window.PointerEvent) {
      ov.addEventListener("pointerdown", onDown);
      ov.addEventListener("pointerup", onUp);
      ov.addEventListener("pointercancel", onCancel);
    } else {
      ov.addEventListener("touchstart", onDown, { passive: true });
      ov.addEventListener("touchend", onUp);
      ov.addEventListener("mousedown", onDown);
      ov.addEventListener("mouseup", onUp);
    }
    ov.addEventListener("contextmenu", e => e.preventDefault());

    const vbtn = ov.querySelector("[data-viewers]");
    if (vbtn) vbtn.onclick = e => { e.stopPropagation(); openStatusInsights(list[i]); };
    ov.querySelectorAll("[data-emo]").forEach(b => b.onclick = e => { e.stopPropagation(); sendReaction(owner, list[i], b.dataset.emo); });
        (function(){
          var _svPlus = ov.querySelector("[data-emo-plus]");
          if (!_svPlus) return;
          _svPlus.onclick = function (ev) {
            ev.stopPropagation();
            var pk = ov.querySelector(".sv-emo-more");
            if (pk) { pk.remove(); return; }
            pk = document.createElement("div");
            pk.className = "sv-emo-more";
            pk.style.cssText = "position:absolute;left:0;right:0;bottom:0;max-height:46%;overflow-y:auto;background:rgba(13,20,34,.98);padding:12px 10px 18px;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;z-index:60;border-radius:18px 18px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.5)";
            var EMO = ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","❤️‍🔥","💔","💕","💞","💓","💗","💖","💘","💝","👍","👎","👌","✌️","🤞","🤟","🤘","🤙","👏","🙌","🙏","🤝","💪","👋","🫶","😂","🤣","😊","😁","😃","😄","😅","😉","😍","🥰","😘","😗","😙","😚","😋","😛","😜","🤪","😝","🤗","🤔","🤨","😐","😑","😶","🙄","😏","😣","😥","😮","🤐","😯","😪","😫","🥱","😴","😌","🤤","😓","😔","😕","🙃","🤑","😲","🙁","😖","😞","😟","😤","😢","😭","😦","😧","😨","😩","🤯","😬","😰","😱","🥵","🥶","😳","😵","🥴","😠","😡","🤬","😷","🤒","🤕","🤢","🤮","🤧","🥳","🥺","🤠","😎","🤓","🧐","🔥","✨","💯","🎉","🎊","🎁","🌹","🌸","🌺","🌻","🌼","🌷","☀️","🌙","⭐","🌟","⚡","☕","🍕","🍔","🎂","🍻","🎈","⚽","🏆","💎","👑"];
            pk.innerHTML = EMO.map(function (em) { return '<button data-emo-more-pick="' + em + '" style="font-size:26px;line-height:1;background:transparent;border:0;padding:5px 6px;cursor:pointer">' + em + '</button>'; }).join("");
            ov.appendChild(pk);
            pk.querySelectorAll("[data-emo-more-pick]").forEach(function (b) {
              b.onclick = function (e2) { e2.stopPropagation(); try { sendReaction(owner, list[i], b.getAttribute("data-emo-more-pick")); } catch (e3) {} pk.remove(); };
            });
          };
        })();
    const sb = ov.querySelector("[data-send]");
    if (sb) sb.onclick = e => {
      e.stopPropagation();
      const t = ov.querySelector(".sv-cmt").value.trim(); if (!t) return;
      sendReaction(owner, list[i], t); ov.querySelector(".sv-cmt").value = "";
    };

    /* yorum yazarken zaman akisi dursun; Enter / gonder sonrasi devam etsin */
    const cmt = ov.querySelector(".sv-cmt");
    if (cmt) {
      cmt.addEventListener("focus", () => { setPaused(true); });
      cmt.addEventListener("blur", () => { if (document.body.contains(ov)) setPaused(false); });
      cmt.addEventListener("keydown", e => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const t = cmt.value.trim();
        if (t) { sendReaction(owner, list[i], t); cmt.value = ""; }
        cmt.blur();
      });
    }
    window.P2PStatusViewer = openStatusViewer;
    show(0);
  }

  /* GONDEREN tarafta imzala: pakette calisan url gitsin, alici depolamaya takilmasin */
  function sendReaction(owner, x, text) {
    if (!x) return;
    var p = x.media_path || x.mediaPath || x.path || "";
    var go = function () { try { _sendReactionCore(owner, x, text); } catch (e) {} };
    if (!x.url && p && window.P2PCloud && window.P2PCloud.signedUrl) {
      try {
        window.P2PCloud.signedUrl(p).then(function (u) {
          if (u) { x.url = u; try { dbPut(x); } catch (e0) {} }
          go();
        }).catch(function () { go(); });
        return;
      } catch (e) {}
    }
    go();
  }

  const REACTIONS = ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","❤️‍🔥","💔","💕","💞","💓","💗","💖","💘","💝","👍","👎","👌","✌️","🤞","🤟","🤘","🤙","👏","🙌","🙏","🤝","💪","👋","🫶","😂","🤣","😊","😁","😃","😄","😅","😉","😍","🥰","😘","😗","😙","😚","😋","😛","😜","🤪","😝","🤗","🤔","🤨","😐","😑","😶","🙄","😏","😣","😥","😮","🤐","😯","😪","😫","🥱","😴","😌","🤤","😓","😔","😕","🙃","🤑","😲","🙁","😖","😞","😟","😤","😢","😭","😦","😧","😨","😩","🤯","😬","😰","😱","🥵","🥶","😳","😵","🥴","😠","😡","🤬","😷","🤒","🤕","🤢","🤮","🤧","🥳","🥺","🤠","😎","🤓","🧐","🔥","✨","💯","🎉","🎊","🎁","🌹","🌸","🌺","🌻","🌼","🌷","☀️","🌙","⭐","🌟","⚡","☕","🍕","🍔","🎂","🍻","🎈","⚽","🏆","💎","👑"];
  function _sendReactionCore(owner, x, text) {
    if (!x) return;
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const isEmoji = REACTIONS.indexOf(text) >= 0;
    const now = Date.now();
    try {
      if (window.P2PCloud && window.P2PCloud.react && x.id)
        window.P2PCloud.react(x.id, { emoji: isEmoji ? text : "", comment: isEmoji ? "" : text }).catch(() => {});
    } catch (e) {}
    // yerel kopyaya da işle
    if (isEmoji) {
      x.reactions = (x.reactions || []).filter(r => r.by !== mine);
      x.reactions.push({ by: mine, emoji: text, ts: now });
    } else {
      x.comments = (x.comments || []).concat([{ by: mine, text: text, ts: now }]);
    }
    dbPut(x);
    const meProf = LS.get("p2p_profile_v2", {}) || {};
    const meNick = meProf.fullName || meProf.full_name || meProf.nick || meProf.name || (meProf.username ? "@" + meProf.username : "");
    const meAv = meProf.avatar || meProf.avatar_url || "";
    const meUsername = meProf.username || "";
    const meProfileId = meProf.cloudId || meProf.uid || mine;
    const payload = { t: isEmoji ? "status-react" : "status-comment", sid: x.id, from: mine, profileId: meProfileId, username: meUsername, nick: meNick, avatar: meAv,
      emoji: isEmoji ? text : "", text: isEmoji ? "" : text, ts: now };
    if (typeof window.__p2pSendTo === "function") window.__p2pSendTo(owner, payload);
    // sohbette durum alıntılı mesaj (karşı taraf da görsün diye aynı paket)
    if (typeof window.__p2pSendTo === "function")
      window.__p2pSendTo(owner, { t: "status-reply", sid: x.id, text: text, ts: now, from: mine, profileId: meProfileId, username: meUsername, nick: meNick, avatar: meAv, emoji: isEmoji ? text : "", kind: x.kind || "image", mime: x.mime || "", cap: x.text || x.caption || "", exp: x.expiresAt || x.expires_at || (now + 86400000), path: x.media_path || x.mediaPath || x.path || "", url: x.url || x.signed || "" });
    // çevrimdışı kuyruğu: sohbet mesajı + genel bildirim
    try {
      var card = { sid: x.id, text: text, ts: now, from: mine, profileId: meProfileId, username: meUsername, nick: meNick, avatar: meAv, emoji: isEmoji ? text : "",
        kind: x.kind || "image", mime: x.mime || "", cap: x.text || x.caption || "",
        exp: x.expiresAt || x.expires_at || (now + 86400000),
        path: x.media_path || x.mediaPath || x.path || "", url: x.url || x.signed || "" };
      var ckey = "sc:" + x.id + ":" + now;
      if (window.P2PCloud && window.P2PCloud.pushMessage)
        window.P2PCloud.pushMessage({ recipientId: owner, kind: "status-reply", body: text,
          meta: { sc: card }, clientMsgId: ckey }).catch(function () {});
      var meP = LS.get("p2p_profile_v2", {}) || {};
      if (window.P2PCloud && window.P2PCloud.pushNotify)
        window.P2PCloud.pushNotify({ toId: owner,
          kind: isEmoji ? "status_reaction" : "status_comment",
          title: (meP.nick || meP.full_name || meP.fullName || meP.name || (meP.username ? "@" + meP.username : "") || ""), body: text || "",
          data: card, clientKey: ckey }).catch(function () {});
    } catch (e) {}
    toastMsg(isEmoji ? "Tepki gönderildi " + text : "Yorum gönderildi", "ok");
  }

  /* ---- sahip paneli: izleyenler + tepkiler + yorumlar ---- */
  function openStatusInsights(x) {
    if (!x) return;
    if (document.getElementById("stInsight")) document.getElementById("stInsight").remove();
    const contacts = LS.get("p2p_contacts", {});
    const profile = LS.get("p2p_profile_v2", {}) || {};
    const panel = document.createElement("div");
    panel.id = "stInsight"; panel.className = "status-viewer insights";
    panel.innerHTML = '<div class="ins-head"><button class="sv-btn" data-close>← Geri</button>' +
      '<span class="sv-who" data-who>👁️ İzleyenler (0 Kişi)</span><span style="width:64px"></span></div>' +
      '<div class="ins-body" data-body><div class="empty-list">Yükleniyor…</div></div>';
    document.body.appendChild(panel);
    panel.querySelector("[data-close]").onclick = () => panel.remove();

    const avatarHTML = p => p.avatar ? '<img src="' + esc(p.avatar) + '" alt="">'
      : '<div class="avatar-fallback">' + esc(String(p.nick || "?").slice(0, 1).toUpperCase()) + "</div>";
    const byOf = (id, prof) => {
      try { if (window.P2PMask) { var _mk = window.P2PMask.name(id, ""); if (_mk) return { nick: _mk, username: "", avatar: window.P2PMask.avatar(id, "") }; } } catch (eM) {}
      if (prof && (prof.nick || prof.full_name || prof.username || prof.avatar || prof.avatar_url))
        return { nick: prof.nick || prof.full_name || prof.username || String(id || "").slice(0, 10),
                 username: prof.username || "", avatar: prof.avatar_url || prof.avatar || "" };
      if (id === profile.id) return { nick: profile.nick || "Siz", username: profile.username || "", avatar: profile.avatar || "" };
      const c = contacts[id] || {};
      return { nick: c.nick || c.username || String(id || "").slice(0, 10), username: c.username || "", avatar: c.avatar || "" };
    };

    function render(views, reactions, comments) {
      const rows = views.map(v => {
        const p = byOf(v.by, v.profile);
        const r = reactions.filter(z => z.by === v.by).map(z => z.emoji).join(" ");
        const cm = comments.filter(z => z.by === v.by).map(z => z.text);
        return '<div class="ins-row"><div class="avatar">' + avatarHTML(p) + "</div>" +
          '<div class="ins-info"><div class="ins-name">' + esc(p.nick) +
          (p.username ? ' <span class="ins-u">@' + esc(p.username) + "</span>" : "") + "</div>" +
          '<div class="ins-sub">' + (v.ts ? timeStrShort(v.ts) : "") + "</div>" +
          (r ? '<div class="ins-react">' + esc(r) + "</div>" : "") +
          cm.map(t => '<div class="ins-cmt">💬 ' + esc(t) + "</div>").join("") + "</div></div>";
      }).join("");
      const unreacted = reactions.filter(r => !views.some(v => v.by === r.by));
      panel.querySelector("[data-who]").textContent = "👁️ İzleyenler (" + views.length + " Kişi)";
      panel.querySelector("[data-body]").innerHTML =
        (views.length ? rows : '<div class="empty-list">Henüz kimse izlemedi</div>') +
        (unreacted.length ? '<div class="st-section-title">Tepkiler</div>' + unreacted.map(r => {
          const p = byOf(r.by, r.profile);
          return '<div class="ins-row"><div class="avatar">' + avatarHTML(p) + '</div><div class="ins-info"><div class="ins-name">' +
            esc(p.nick) + '</div><div class="ins-react">' + esc(r.emoji) + "</div></div></div>";
        }).join("") : "");
    }

    const local = (x.views || (x.viewers || []).map(id => ({ by: id, ts: x.ts })))
      .slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
    render(local, x.reactions || [], x.comments || []);

    (async () => {
      try {
        if (!(window.P2PCloud && window.P2PCloud.statusInsights) || !x.id) return;
        const s2 = await window.P2PCloud.statusInsights(x.id, x.ts);
        if (!s2) return;
        const vmap = {};
        local.forEach(v => { vmap[v.by] = v; });
        (s2.views || []).forEach(v => {
          const by = v.viewer_id, ts = v.viewed_at ? new Date(v.viewed_at).getTime() : Date.now();
          vmap[by] = Object.assign({}, vmap[by] || {}, { by: by, ts: ts, profile: v.profile || {} });
        });
        const merged = Object.keys(vmap).map(k => vmap[k]).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const rmap = {};
        (x.reactions || []).forEach(r => { rmap[r.by] = r; });
        const cm = (x.comments || []).slice();
        (s2.reactions || []).forEach(r => {
          if (r.emoji) rmap[r.user_id] = Object.assign({}, rmap[r.user_id] || {}, { by: r.user_id, emoji: r.emoji, profile: r.profile || {} });
          if (r.comment && !cm.some(c => c.by === r.user_id && c.text === r.comment))
            cm.push({ by: r.user_id, text: r.comment });
        });
        x.views = merged; x.reactions = Object.keys(rmap).map(k => rmap[k]); x.comments = cm;
        try { dbPut(x); } catch (e2) {}
        render(merged, x.reactions, cm);
        try { const vc2 = document.querySelector(".status-viewer:not(.insights) [data-vc]"); if (vc2) vc2.textContent = viewsCountOf(x); } catch (e4) {}
      } catch (e3) {}
    })();
  }

  function timeStrShort(ts) {
    const d = new Date(ts), p = n => String(n).padStart(2, "0");
    return p(d.getHours()) + ":" + p(d.getMinutes()) + " · " + p(d.getDate()) + "." + p(d.getMonth() + 1);
  }

  /* =====================================================
     10) Arama geçmişi (Aramalar sekmesi)
     Kayıt: { id, peer, dir: "out"|"in", answered, start, durSec, ts }
     ===================================================== */
  const CALLS_KEY = "p2p_calls";
  function logCall(entry) {
    const list = LS.get(CALLS_KEY, []);
    list.unshift(Object.assign({ id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), ts: Date.now(), durSec: 0, answered: false }, entry));
    LS.set(CALLS_KEY, list.slice(0, 500));
    if (entry.dir === "in" && !entry.answered) {
      LS.set("p2p_missed_unread", (LS.get("p2p_missed_unread", 0) || 0) + 1);
    }
    refreshBadges();
    if (curTab === "calls") renderCallsTab();
  }
  // gelen cevapsız; giden cevaplanmadı; cevaplanan toplam süresi
  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const p = n => String(n).padStart(2, "0");
    return h ? h + ":" + p(m) + ":" + p(s) : p(m) + ":" + p(s);
  }
  var callsFilter = "all";
  function isMissedCall(c) { return c.dir === "in" && !c.answered; }
  function callGroup(list) {
    const out = [];
    list.forEach(c => {
      const last = out[out.length - 1];
      if (last && last.peer === c.peer) { last.items.push(c); last.count++; }
      else out.push({ peer: c.peer, items: [c], count: 1 });
    });
    return out;
  }
  function callKindIco(kind, sz) {
    var s = sz || 20;
    var at = 'width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="display:block" aria-hidden="true"';
    if (kind === "video") return '<svg ' + at + '><path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/></svg>';
    return '<svg ' + at + '><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>';
  }
  function callIcon(c) {
    const ok = !!c.answered;
    const color = ok ? "#25d366" : "#ef4444";
    const arrow = c.dir === "out" ? "↗" : "↙";
    return '<span class="call-ico" style="color:' + color + ';display:inline-flex;align-items:center;gap:3px">' +
      callKindIco(c.kind, 16) +
      '<b class="call-arrow" style="position:static;color:' + color + '">' + arrow + "</b></span>";
  }
/* ===== WA-CALLS-BEGIN ===== */
  var CALLS_FAV_KEY = "p2p_call_favs";
  var CALLS_PLAN_KEY = "p2p_call_plans";
  var CALLS_LINK_KEY = "p2p_call_links";
  var __callQueue = null;
  var __cpSel = {};

  function callsCSS() {
    try {
      if (document.getElementById("waCallsCss")) return;
      var st = document.createElement("style");
      st.id = "waCallsCss";
      st.textContent = ".wa-ca-row{display:flex;gap:10px;justify-content:flex-start;padding:4px 2px 12px;overflow-x:auto;scrollbar-width:none}.wa-ca-row::-webkit-scrollbar{display:none}.wa-ca{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:5px;background:none;border:0;color:inherit;font:600 10.5px system-ui,sans-serif;cursor:pointer;min-width:58px;padding:0}.wa-ca-ico{width:46px;height:46px;min-width:46px;max-width:46px;flex:0 0 46px;aspect-ratio:1/1;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;padding:0;margin:0;line-height:1;font-size:19px;box-sizing:border-box;overflow:hidden;background:rgba(37,211,102,.16);border:1px solid rgba(37,211,102,.35)}.wa-favs{display:flex;gap:10px;overflow-x:auto;padding:2px 4px 10px;scrollbar-width:none}.wa-favs::-webkit-scrollbar{display:none}.wa-fav{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:0;color:inherit;font:600 11px system-ui,sans-serif;cursor:pointer;width:64px;padding:0}.wa-fav-av{width:46px;height:46px;min-width:46px;max-width:46px;flex:0 0 46px;aspect-ratio:1/1;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:#2a3b52;font-weight:700;box-sizing:border-box}.wa-fav-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}.wa-fav-nm{max-width:62px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wa-pick-row{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.07);cursor:pointer}.wa-pick-row .avatar{width:40px;height:40px;min-width:40px;max-width:40px;flex:0 0 40px;aspect-ratio:1/1;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:#2a3b52;box-sizing:border-box}.wa-pick-row .avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}.wa-pick-row .avatar .avatar-fallback{width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#2a3b52;font-weight:700;font-size:14px}.wa-pick-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:13.5px}.wa-pick-btn{width:38px;height:38px;min-width:38px;max-width:38px;flex:0 0 38px;aspect-ratio:1/1;border-radius:50%;border:0;padding:0;margin:0;line-height:1;display:inline-flex;align-items:center;justify-content:center;font-size:16px;cursor:pointer;box-sizing:border-box;overflow:hidden}.wa-pick-btn.aud{background:rgba(37,211,102,.2)}.wa-pick-btn.vid{background:rgba(59,130,246,.2)}.wa-pick-btn.msg{background:rgba(148,163,184,.25)}.wa-pick-chk{width:22px;height:22px;min-width:22px;flex:0 0 22px;margin:0;accent-color:#25d366}.wa-pick-bottom{display:flex;gap:8px;align-items:center;padding:10px 4px 2px;flex-wrap:wrap}.wa-modal-list{max-height:50vh;overflow-y:auto}.wa-plan{display:flex;align-items:center;gap:8px;padding:8px 4px;border-bottom:1px solid rgba(255,255,255,.07);font-size:12.5px}.wa-plan .wa-plan-info{flex:1;min-width:0}.wa-field{display:block;margin:8px 0}.wa-field span{display:block;font-size:11px;opacity:.75;margin-bottom:4px}.wa-field input,.wa-field select{width:100%;box-sizing:border-box;padding:10px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:inherit;font-size:14px;min-height:42px}.wa-fav-act{display:flex;gap:10px;justify-content:center;padding:6px 0 2px}.wa-fav-act button{display:flex;flex-direction:column;align-items:center;gap:6px;border:0;background:none;color:inherit;font:600 11.5px system-ui,sans-serif;cursor:pointer}.wa-fav-act i{width:56px;height:56px;min-width:56px;max-width:56px;flex:0 0 56px;aspect-ratio:1/1;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;padding:0;margin:0;line-height:1;font-style:normal;font-size:24px;box-sizing:border-box;overflow:hidden;background:rgba(37,211,102,.18);border:1px solid rgba(37,211,102,.4)}.call-row .call-back{width:42px;height:42px;min-width:42px;max-width:42px;flex:0 0 42px;aspect-ratio:1/1;border-radius:50%;padding:0;margin:0;line-height:1;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden}.call-row .avatar{width:42px;height:42px;min-width:42px;max-width:42px;flex:0 0 42px;aspect-ratio:1/1;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:#2a3b52;box-sizing:border-box}.call-row .avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}.call-row .avatar .avatar-fallback{width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#2a3b52;font-weight:700;font-size:15px}.call-row-v3{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.06);overflow:hidden;min-width:0}.call-row-v3 .call-ico-wrap{width:36px;height:36px;min-width:36px;max-width:36px;flex:0 0 36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;line-height:1;overflow:hidden}.call-row-v3 .call-info{flex:1 1 auto;min-width:0;overflow:hidden}.call-row-v3 .call-line{display:flex;align-items:baseline;min-width:0;overflow:hidden;white-space:nowrap}.call-row-v3 .call-name{flex:0 1 auto;font-weight:700;font-size:13.5px;color:#eaf2ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55%}.call-row-v3 .call-meta-v3{flex:1 1 auto;min-width:0;font-size:11px;color:#8fa6c8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.call-row-v3 .call-back{width:34px;height:34px;min-width:34px;max-width:34px;flex:0 0 34px;border-radius:50%;border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center}.call-row-v3 .call-del{width:28px;height:28px;min-width:28px;max-width:28px;flex:0 0 28px;background:transparent;border:0;color:#64748b;font-size:14px;cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center}";
      document.head.appendChild(st);
    } catch (e) {}
  }

  function favArr() { var a = LS.get(CALLS_FAV_KEY, []); return Array.isArray(a) ? a : []; }
  function contactMap() { var c = LS.get("p2p_contacts", {}); return (c && typeof c === "object") ? c : {}; }
  function contactArr() {
    var c = contactMap(), out = [];
    Object.keys(c).forEach(function (k) { if (k && c[k]) out.push({ key: k, nick: String(c[k].nick || k), avatar: c[k].avatar || "" }); });
    return out;
  }
  function avatarInner(c) {
    return c && c.avatar
      ? '<img src="' + esc(c.avatar) + '" alt="">'
      : '<div class="avatar-fallback">' + esc(String((c && c.nick) || "?").slice(0, 1).toUpperCase()) + "</div>";
  }
  function callNow(peer, kind) {
    if (!peer) return false;
    var k = kind === "video" ? "video" : "audio";
    var cm = contactMap(), ad = (cm[peer] && cm[peer].nick) || "";
    try {
      if (window.P2PCallV2 && typeof window.P2PCallV2.ara === "function") { window.P2PCallV2.ara(k, peer, ad); return true; }
      if (typeof window.P2PCallBack === "function") { window.P2PCallBack(peer, k); return true; }
    } catch (e) {}
    toastMsg("Arama başlatılamadı", "err");
    return false;
  }
  function startQueue(keys, kind) {
    var list = (keys || []).filter(Boolean);
    if (!list.length) { toastMsg("Kimse seçilmedi", "err"); return; }
    if (list.length === 1) { callNow(list[0], kind); return; }
    __callQueue = { keys: list.slice(), kind: kind === "video" ? "video" : "audio", i: 0 };
    toastMsg("Toplu arama: " + list.length + " kişi sırayla aranacak", "ok");
    stepQueue();
  }
  function stepQueue() {
    var q = __callQueue; if (!q) return;
    if (q.i >= q.keys.length) { __callQueue = null; return; }
    var peer = q.keys[q.i++];
    callNow(peer, q.kind);
    var t = setInterval(function () {
      var stt = (window.P2PCallV2 && typeof window.P2PCallV2.durum === "function") ? window.P2PCallV2.durum().state : "idle";
      if (stt === "idle") { clearInterval(t); if (__callQueue) stepQueue(); }
    }, 2500);
  }
  function openChatWith(peer) {
    try { var _c0 = String(peer); if (_c0.indexOf("g:") === 0) { var _g0 = (LS.get("p2p_groups", {}) || {})[_c0.slice(2)]; var _me0 = gvMe(); if (!_g0 || (_me0 && (_g0.members || []).indexOf(_me0) < 0)) { toastMsg("Grup üyesi değilsiniz", "err"); return false; } } } catch (e) {}
    /* Gruplar Sohbetler listesinde satır olarak yok; grup sohbetini doğrudan aç */
    try {
      var _gch = String(peer);
      if (_gch.indexOf("g:") === 0 && typeof window.__p2pOpenChat === "function") {
        if (window.__p2pOpenChat(_gch)) return true;
      }
    } catch (e) {}
    try {
      showTab("chats");
      if (typeof window.P2PRefresh === "function") { try { window.P2PRefresh(); } catch (e) {} }
      var all = document.querySelectorAll("#chatList li[data-cid]");
      for (var i = 0; i < all.length; i++) {
        if (all[i].dataset && all[i].dataset.cid === peer) { all[i].click(); return true; }
      }
    } catch (e) {}
    /* Liste satiri yoksa (sohbet silinmis/yeni) dogrudan sohbeti ac: varsa devam, yoksa yeni sohbet */
    try {
      if (typeof window.__p2pOpenChat === "function" && window.__p2pOpenChat(peer)) return true;
    } catch (e) {}
    toastMsg("Sohbet bulunamadı", "err");
    return false;
  }
  function callsActionsHTML() {
    return '<div class="wa-ca-row">' +
      '<button class="wa-ca" id="caSearch"><span class="wa-ca-ico">🔍</span><span>Ara</span></button>' +
      '<button class="wa-ca" id="caLink"><span class="wa-ca-ico">🔗</span><span>Bağlantı</span></button>' +
      '<button class="wa-ca" id="caAdd"><span class="wa-ca-ico">👤＋</span><span>Kişi ekle</span></button>' +
      '<button class="wa-ca" id="caPlan"><span class="wa-ca-ico">📅</span><span>Planla</span></button>' +
      '<button class="wa-ca" id="caFav"><span class="wa-ca-ico">⭐</span><span>Favoriler</span></button>' +
      "</div>";
  }
  function favStripHTML() {
    var favs = favArr(), cm = contactMap();
    if (!favs.length) return "";
    var h = '<div class="wa-favs" id="waFavStrip">';
    favs.forEach(function (k) {
      var c = cm[k] || { nick: k, avatar: "" };
      h += '<button class="wa-fav" data-fav="' + esc(k) + '" title="' + esc(c.nick || k) + '">' +
        '<span class="wa-fav-av">' + (c.avatar ? '<img src="' + esc(c.avatar) + '" alt="">' : esc(String(c.nick || "?").slice(0, 1).toUpperCase())) + "</span>" +
        '<span class="wa-fav-nm">' + esc(c.nick || k) + "</span></button>";
    });
    return h + "</div>";
  }
  function planPeers(p) {
    if (p && Array.isArray(p.peers) && p.peers.length) return p.peers.filter(Boolean);
    return (p && p.peer) ? [p.peer] : [];
  }
  function plansHTML() {
    var arr = LS.get(CALLS_PLAN_KEY, []);
    if (!Array.isArray(arr) || !arr.length) return "";
    var cm = contactMap(), pad = function (n) { return String(n).padStart(2, "0"); };
    var h = '<div class="st-section-title" style="padding:4px 4px 2px">Planlanmış aramalar</div>';
    arr.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); }).forEach(function (p) {
      var peers = planPeers(p);
      var adlar = peers.map(function (k) { return (cm[k] && cm[k].nick) || k; }).join(", ");
      var d = new Date(p.at || 0);
      var when = pad(d.getDate()) + "." + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
      h += '<div class="wa-plan"><div class="wa-plan-info"><b>' + esc(adlar || "?") + "</b> · " + esc(when) +
        (p.title ? " · " + esc(p.title) : "") + "</div>" +
        '<button class="wa-pick-btn aud" data-plancall="' + esc(peers.join(",")) + '" title="Şimdi ara">📞</button>' +
        '<button class="wa-pick-btn msg" data-plandel="' + esc(p.id) + '" title="Planı sil">🗑️</button></div>';
    });
    return h;
  }
  function waModal(id) {
    var m = $(id);
    if (!m) { m = document.createElement("div"); m.id = id; m.className = "modal hidden"; document.body.appendChild(m); }
    return m;
  }
  function waClose(id) { var m = $(id); if (m) m.classList.add("hidden"); }
  function openFavActionModal(key) {
    var cm = contactMap(), c = cm[key] || { nick: key };
    var m = waModal("favActModal");
    m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>' + esc(c.nick || key) + "</h2>" +
      '<button class="icon-btn" id="faClose">✕</button></header><div class="sheet-body">' +
      '<div class="wa-fav-act">' +
      '<button id="faAudio"><i>📞</i><span>Sesli ara</span></button>' +
      '<button id="faVideo"><i>📹</i><span>Görüntülü</span></button>' +
      '<button id="faMsg"><i>💬</i><span>Mesaj</span></button>' +
      "</div></div></div>";
    $("faClose").onclick = function () { waClose("favActModal"); };
    $("faAudio").onclick = function () { waClose("favActModal"); callNow(key, "audio"); };
    $("faVideo").onclick = function () { waClose("favActModal"); callNow(key, "video"); };
    $("faMsg").onclick = function () { waClose("favActModal"); openChatWith(key); };
    m.classList.remove("hidden");
  }
  function makeCallLink() {
    var code = "", abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (var i = 0; i < 10; i++) code += abc[Math.floor(Math.random() * abc.length)];
    var base = String(location.href).split("?")[0].split("#")[0];
    return base + "?call=" + code;
  }
  function openCallLinkModal() {
    var m = waModal("callLinkModal");
    var link = makeCallLink();
    var links = LS.get(CALLS_LINK_KEY, []); if (!Array.isArray(links)) links = [];
    links.unshift({ link: link, ts: Date.now() }); LS.set(CALLS_LINK_KEY, links.slice(0, 30));
    m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Arama bağlantısı</h2>' +
      '<button class="icon-btn" id="clClose">✕</button></header><div class="sheet-body">' +
      '<p class="hint">Bu bağlantıyı paylaştığınız kişi sizi arayabilir.</p>' +
      '<label class="wa-field"><span>Bağlantınız</span><input id="clInput" readonly value="' + esc(link) + '"></label>' +
      '<div class="wa-pick-bottom"><button class="btn primary" id="clCopy">📋 Kopyala</button>' +
      '<button class="btn ghost" id="clShare">📤 Paylaş</button>' +
      '<button class="btn ghost" id="clNew">🔄 Yeni</button></div></div></div>';
    $("clClose").onclick = function () { waClose("callLinkModal"); };
    $("clCopy").onclick = function () {
      var inp = $("clInput");
      try { inp.select(); document.execCommand("copy"); } catch (e) {}
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inp.value); } catch (e) {}
      toastMsg("Bağlantı kopyalandı", "ok");
    };
    $("clShare").onclick = function () {
      try {
        if (navigator.share) navigator.share({ title: "Arama bağlantısı", text: link });
        else { try { document.execCommand("copy"); } catch (e) {} toastMsg("Bağlantı kopyalandı", "ok"); }
      } catch (e) {}
    };
    $("clNew").onclick = function () { waClose("callLinkModal"); openCallLinkModal(); };
    m.classList.remove("hidden");
  }
  function planDefaultVal() {
    var d = new Date(Date.now() + 60 * 60 * 1000);
    d.setSeconds(0, 0);
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function openPlanModal() {
    var m = waModal("planCallModal");
    var cs = contactArr();
    if (!cs.length) { toastMsg("Önce kişi ekleyin", "err"); return; }
    var plSel = {};
    var rows = cs.map(function (c) {
      return '<div class="wa-pick-row" data-plpeer="' + esc(c.key) + '">' +
        '<input type="checkbox" class="wa-pick-chk" data-plchk="' + esc(c.key) + '">' +
        '<div class="avatar">' + avatarInner(c) + "</div>" +
        '<div class="wa-pick-name">' + esc(c.nick) + "</div></div>";
    }).join("");
    m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Planlı arama</h2>' +
      '<button class="icon-btn" id="plClose">✕</button></header><div class="sheet-body">' +
      '<div class="wa-field"><span>Kişiler (çoklu seçim)</span><div class="wa-modal-list" id="plList">' + rows + "</div></div>" +
      '<div id="plCount" style="font-size:12.5px;opacity:.85;padding:2px 4px 6px">Seçilen: <b>0</b></div>' +
      '<label class="wa-field"><span>Tarih ve saat</span><input id="plAt" type="datetime-local" value="' + planDefaultVal() + '"></label>' +
      '<label class="wa-field"><span>Not (isteğe bağlı)</span><input id="plTitle" maxlength="40" placeholder="Ör. Proje görüşmesi"></label>' +
      '<div class="wa-pick-bottom"><button class="btn primary" id="plSave">📅 Planla</button>' +
      '<button class="btn ghost" id="plCancel">Vazgeç</button></div></div></div>';
    function selPeers() { return Object.keys(plSel).filter(function (k) { return plSel[k]; }); }
    m.onclick = function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest("#plClose") || t.closest("#plCancel")) { waClose("planCallModal"); return; }
      var row = t.closest("[data-plpeer]");
      if (!row) return;
      var k = row.dataset.plpeer;
      if (plSel[k]) delete plSel[k]; else plSel[k] = true;
      var cb = row.querySelector(".wa-pick-chk"); if (cb) cb.checked = !!plSel[k];
      row.classList.toggle("on", !!plSel[k]);
      var cnt = $("plCount"); if (cnt) cnt.innerHTML = "Seçilen: <b>" + selPeers().length + "</b>";
    };
    $("plSave").onclick = function () {
      var peers = selPeers();
      var raw = $("plAt") && $("plAt").value ? String($("plAt").value) : "";
      var at = raw ? new Date(raw.replace(" ", "T")).getTime() : 0;
      if (!peers.length) { toastMsg("Kişi seçin", "err"); return; }
      if (!at || isNaN(at)) { toastMsg("Tarih ve saat seçin", "err"); return; }
      var arr = LS.get(CALLS_PLAN_KEY, []); if (!Array.isArray(arr)) arr = [];
      arr.push({ id: "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), peer: peers[0], peers: peers, at: at, title: String(($("plTitle") && $("plTitle").value) || "").trim() });
      LS.set(CALLS_PLAN_KEY, arr);
      waClose("planCallModal"); toastMsg("Arama planlandı", "ok"); renderCallsTab();
    };
    m.classList.remove("hidden");
  }
  function openAddContactFromCalls() {
    try { var m = $("addContactModal"); if (m) { m.classList.remove("hidden"); return; } } catch (e) {}
    toastMsg("Kişi ekleme ekranı bulunamadı", "err");
  }
  function openCallsPicker(mode) {
    var favMode = mode === "fav";
    var m = waModal("callsPickModal");
    __cpSel = {};
    if (favMode) favArr().forEach(function (k) { __cpSel[k] = true; });
    m.innerHTML = '<div class="sheet glass wide"><header class="sheet-head"><h2>' + (favMode ? "Favoriler" : "Ara") + "</h2>" +
      '<button class="icon-btn" id="cpClose">✕</button></header><div class="sheet-body">' +
      '<label class="wa-field"><span>Kişi ara</span><input id="cpSearch" placeholder="Ad ara…"></label>' +
      '<div class="wa-modal-list" id="cpList"></div>' +
      '<div class="wa-pick-bottom" id="cpBottom"></div></div></div>';
    function selKeys() { return Object.keys(__cpSel).filter(function (k) { return __cpSel[k]; }); }
    function draw() {
      var q = String(($("cpSearch") && $("cpSearch").value) || "").toLowerCase();
      var arr = contactArr().filter(function (c) { return !q || c.nick.toLowerCase().indexOf(q) >= 0; });
      var list = $("cpList");
      if (list) {
        if (!arr.length) list.innerHTML = '<div class="empty-list">Kişi yok</div>';
        else {
          var hh = "";
          arr.forEach(function (c) {
            var chk = __cpSel[c.key] ? " checked" : "";
            hh += '<div class="wa-pick-row" data-row="' + esc(c.key) + '">' +
              '<input type="checkbox" class="wa-pick-chk" data-chk="' + esc(c.key) + '"' + chk + ">" +
              '<div class="avatar">' + avatarInner(c) + "</div>" +
              '<div class="wa-pick-name">' + esc(c.nick) + "</div>" +
              (favMode ? "" :
                '<button class="wa-pick-btn aud" data-call="' + esc(c.key) + '" data-kind="audio" title="Sesli ara">📞</button>' +
                '<button class="wa-pick-btn vid" data-call="' + esc(c.key) + '" data-kind="video" title="Görüntülü ara">📹</button>') +
              "</div>";
          });
          list.innerHTML = hh;
        }
      }
      var bottom = $("cpBottom");
      if (!bottom) return;
      if (favMode) {
        bottom.innerHTML = '<button class="btn primary" id="cpSaveFav">Kaydet (' + selKeys().length + ")</button>" +
          '<button class="btn ghost" id="cpCancelFav">Vazgeç</button>';
        $("cpSaveFav").onclick = function () {
          LS.set(CALLS_FAV_KEY, selKeys());
          waClose("callsPickModal"); toastMsg("Favoriler kaydedildi", "ok"); renderCallsTab();
        };
        $("cpCancelFav").onclick = function () { waClose("callsPickModal"); };
      } else {
        bottom.innerHTML = '<div style="flex:1;min-width:100px;font-size:12.5px;opacity:.85">Seçilen: <b>' + selKeys().length + "</b></div>" +
          '<button class="btn primary" id="cpCallSel">📞 Ara</button>' +
          '<button class="btn ghost" id="cpVideoSel">📹 Görüntülü</button>';
        $("cpCallSel").onclick = function () { var ks = selKeys(); if (!ks.length) { toastMsg("Kimse seçilmedi", "err"); return; } waClose("callsPickModal"); startQueue(ks, "audio"); };
        $("cpVideoSel").onclick = function () { var ks = selKeys(); if (!ks.length) { toastMsg("Kimse seçilmedi", "err"); return; } waClose("callsPickModal"); startQueue(ks, "video"); };
      }
    }
    m.onclick = function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest("#cpClose")) { waClose("callsPickModal"); return; }
      var cb = t.closest("[data-call]");
      if (cb) { waClose("callsPickModal"); callNow(cb.dataset.call, cb.dataset.kind); return; }
      var row = t.closest("[data-row]");
      if (row) {
        var k = row.dataset.row;
        if (__cpSel[k]) delete __cpSel[k]; else __cpSel[k] = true;
        if (t.closest("[data-chk]")) { try { e.preventDefault(); } catch (x) {} }
        draw();
        return;
      }
    };
    try { $("cpSearch").oninput = draw; } catch (e) {}
    draw();
    m.classList.remove("hidden");
  }
    /* ===== Avatar kartı (Aramalar): avatar → resim + 4 ikon ===== */
  function avcCSS() {
    try {
      if (document.getElementById("waAvCardCss")) return;
      var st = document.createElement("style");
      st.id = "waAvCardCss";
      st.textContent =
        ".avc-bg{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}" +
        ".avc-card{width:6cm;height:7.5cm;background:#fff;border:0;border-radius:0;box-shadow:0 12px 34px rgba(0,0,0,.5);display:flex;flex-direction:column;overflow:hidden;padding:0;margin:0}" +
        ".avc-photo{width:6cm;height:6cm;flex:0 0 6cm;position:relative;background:#1f2937;overflow:hidden;border:0;margin:0;padding:0}" +
        ".avc-photo img{width:100%;height:100%;object-fit:cover;display:block;border:0;margin:0;padding:0}" +
        ".avc-fb{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font:700 66px system-ui,sans-serif;color:#cbd5e1;background:#1f2937}" +
        ".avc-name{position:absolute;left:9px;top:7px;right:9px;color:#fff;font:700 18px system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
        ".avc-bar{width:6cm;height:1.5cm;flex:0 0 1.5cm;background:#fff;border-radius:13px;display:flex;align-items:center;justify-content:space-around;padding:0 7px;box-sizing:border-box;border:0;margin:0}" +
        ".avc-btn{background:none;border:0;outline:0;padding:0;margin:0;width:46px;height:46px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#22c55e}" +
        ".avc-btn svg{width:33px;height:33px;display:block;fill:none;stroke:#22c55e;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}";
      document.head.appendChild(st);
    } catch (e) {}
  }
  function avcNameOf(k) {
    k = k || {};
    var a = k.ad || k.adi || k.firstName || k.first_name || "";
    var s = k.soyad || k.soyadi || k.lastName || k.last_name || "";
    var full = (String(a).trim() + " " + String(s).trim()).trim();
    return full || String(k.name || k.fullName || k.nick || "").trim();
  }
  function avcClose() { try { var b = document.getElementById("avcBg"); if (b && b.parentNode) b.parentNode.removeChild(b); } catch (e) {} }
  function avcOpenProfile(peer) {
    try {
      if (window.P2PContacts && typeof window.P2PContacts.openInfo === "function") { window.P2PContacts.openInfo(peer); return; }
      if (typeof window.__p2pOpenInfo === "function") { window.__p2pOpenInfo(peer); return; }
      if (window.P2PProfile && typeof window.P2PProfile.ac === "function") { window.P2PProfile.ac(peer); return; }
    } catch (e) {}
    try {
      if (typeof window.__p2pOpenChat === "function" && window.__p2pOpenChat(peer)) {
        setTimeout(function () { try { var b = document.getElementById("chatInfoBtn"); if (b) b.click(); } catch (e) {} }, 350);
        return;
      }
    } catch (e) {}
    try {
      if (window.P2PFeat && typeof window.P2PFeat.showTab === "function") window.P2PFeat.showTab("chats");
      var li = document.querySelector('#chatList li[data-cid="' + peer + '"]');
      if (li) { li.click(); setTimeout(function () { try { var b = document.getElementById("chatInfoBtn"); if (b) b.click(); } catch (e) {} }, 450); return; }
    } catch (e) {}
    toastMsg("Profil açılamadı", "err");
  }
  function openCallAvatarCard(peer) {
    if (!peer) return;
    avcCSS();
    avcClose();
    var k = (contactMap()[peer] || {});
    var nm = avcNameOf(k);
    var av = k.avatar || "";
    try { if (window.P2PMask) { var _mk = P2PMask.name(peer, ""); if (_mk) { nm = _mk; av = P2PMask.avatar(peer, ""); } } } catch (eM) {}
    var IC = {
      msg: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.5L3 20l1.1-5.6A8.5 8.5 0 1 1 21 11.5z"/></svg>',
      tel: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
      vid: '<svg viewBox="0 0 24 24"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
      inf: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>'
    };
    var bg = document.createElement("div");
    bg.className = "avc-bg"; bg.id = "avcBg";
    bg.innerHTML = '<div class="avc-card">' +
      '<div class="avc-photo">' + (av ? '<img src="' + esc(av) + '" alt="">' : '<div class="avc-fb">' + esc(String(nm || "?").slice(0, 1).toUpperCase()) + "</div>") +
      (nm ? '<div class="avc-name">' + esc(nm) + "</div>" : "") + "</div>" +
      '<div class="avc-bar">' +
      '<button class="avc-btn" data-avc="msg" title="Mesaj">' + IC.msg + "</button>" +
      '<button class="avc-btn" data-avc="tel" title="Sesli ara">' + IC.tel + "</button>" +
      '<button class="avc-btn" data-avc="vid" title="Görüntülü ara">' + IC.vid + "</button>" +
      '<button class="avc-btn" data-avc="inf" title="Bilgi">' + IC.inf + "</button>" +
      "</div></div>";
    bg.onclick = function (e) { if (e.target === bg) avcClose(); };
    document.body.appendChild(bg);
    bg.querySelectorAll(".avc-btn").forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var a = b.dataset.avc;
        avcClose();
        if (a === "msg") openChatWith(peer);
        else if (a === "tel") callNow(peer, "audio");
        else if (a === "vid") callNow(peer, "video");
        else if (a === "inf") avcOpenProfile(peer);
      };
    });
  }
function renderCallsTab() {
    const panel = $("tabPanel"); if (!panel) return;
    callsCSS();
    setBadge("tbMissedBadge", LS.get("p2p_missed_unread", 0));
    const all = LS.get(CALLS_KEY, []);
    const contacts = contactMap();
    const missedUnread = LS.get("p2p_missed_unread", 0) || 0;
    let h = '<div class="calls-head"><div class="st-section-title">Aramalar</div>' +
      (all.length ? '<button class="btn ghost xs" id="callsClearAll">🗑️ Tümünü Temizle</button>' : "") + "</div>";
    h += callsActionsHTML();
    h += favStripHTML();
    h += plansHTML();
    h += '<div class="calls-filter" style="display:flex;gap:8px;padding:0 4px 8px">' +
      '<button class="btn xs call-filter-btn' + (callsFilter === "all" ? " primary" : " ghost") + '" data-cf="all">Tümü</button>' +
      '<button class="btn xs call-filter-btn' + (callsFilter === "missed" ? " primary" : " ghost") + '" data-cf="missed">Cevapsız' + (missedUnread ? " (" + missedUnread + ")" : "") + "</button>" +
      "</div>";
    const shown = callsFilter === "missed" ? all.filter(isMissedCall) : all;
    if (!all.length) h += '<div class="empty-list">Henüz arama yok</div>';
    else if (!shown.length) h += '<div class="empty-list">Cevapsız arama yok</div>';
    shown.forEach(c => {
      const k = contacts[c.peer] || {};
      const grpMissed = isMissedCall(c);
      const isGrp = !!c.group;
      let nm = isGrp ? (c.gname || "Grup Araması") : (k.nick || c.peer);
      try { if (!isGrp && window.P2PMask) { const _mk = P2PMask.name(c.peer, ""); if (_mk) nm = _mk; } } catch (eM) {}
      const kindLbl = isGrp
        ? ((c.kind === "video" ? "Video" : "Sesli") + " · Grup")
        : (c.kind === "video" ? "Video Görüşmesi" : "Telefon Görüşmesi");
      const dirTxt = c.dir === "out" ? "Giden" : "Gelen";
      const statusTxt = c.answered
        ? (c.durSec ? fmtDur(c.durSec) : "Cevaplandı")
        : (c.dir === "out" ? "Cevap verilmedi" : "Cevapsız arama");
      const okBtn = c.answered && !grpMissed;
      const col = okBtn ? "#25d366" : "#ef4444";
      const bg = okBtn ? "rgba(37,211,102,.18)" : "rgba(239,68,68,.18)";
      const ico = isGrp ? "👥" : (c.kind === "video" ? "🎥" : "📞");
      const parts = isGrp ? (c.participants || []).filter(Boolean) : [];
      const metaLine = " · " + kindLbl + " · " + dirTxt + (c.ts ? " · " + timeStr(c.ts) : "") + " · " + statusTxt + (parts.length ? " · " + parts.slice(0, 2).join(", ") + (parts.length > 2 ? " +" + (parts.length - 2) : "") : "");
      h += '<div class="call-row-v3' + (grpMissed ? " missed" : "") + '" data-cid="' + esc(c.id) + '">' +
        '<div class="call-ico-wrap" style="background:' + bg + ';color:' + col + '">' + ico + '</div>' +
        '<div class="call-info"><div class="call-line"><span class="call-name">' + esc(nm) + '</span><span class="call-meta-v3">' + esc(metaLine) + '</span></div></div>' +
        '<button class="call-back" data-peer="' + esc(isGrp ? "" : c.peer) + '" data-kind="' + esc(c.kind || "audio") + '" data-group="' + (isGrp ? "1" : "0") + '" data-cid="' + esc(c.id) + '" title="' + (c.kind === "video" ? "Görüntülü ara" : "Sesli ara") + '" style="color:' + col + '">' + callKindIco(c.kind, 20) + '</button>' +
        '<button class="call-del" data-del="' + esc(c.id) + '" title="Bu kaydı sil">🗑️</button></div>';
    });
    panel.innerHTML = h;
    panel.querySelectorAll(".call-back").forEach(b => b.onclick = () => {
      if (b.dataset.group === "1") {
        const rec = (LS.get(CALLS_KEY, []) || []).find(x => String(x.id) === String(b.dataset.cid)) || {};
        const uids = (rec.uids && rec.uids.length ? rec.uids : (rec.peers || [])).filter(Boolean);
        if (window.P2PCallGrp && P2PCallGrp.araList && uids.length) { P2PCallGrp.araList(uids, rec.kind === "video" ? "video" : "audio", rec.gname || "Grup Araması"); return; }
        toastMsg("Grup araması için katılımcı bulunamadı", "err"); return;
      }
      callNow(b.dataset.peer, b.dataset.kind);
    });
    panel.querySelectorAll(".call-row .avatar[data-av]").forEach(av => av.onclick = e => { e.stopPropagation(); openCallAvatarCard(av.dataset.av); });
    panel.querySelectorAll(".call-filter-btn").forEach(b => b.onclick = () => {
      callsFilter = b.dataset.cf === "missed" ? "missed" : "all";
      if (callsFilter === "missed") clearMissed();
      renderCallsTab();
    });
    panel.querySelectorAll(".call-del").forEach(b => b.onclick = e => {
      e.stopPropagation();
      const ids = String(b.dataset.del || "").split(",").filter(Boolean);
      LS.set(CALLS_KEY, LS.get(CALLS_KEY, []).filter(x => ids.indexOf(x.id) < 0));
      toastMsg("Arama kaydı silindi", "ok");
      renderCallsTab(); refreshBadges();
    });
    const clr = $("callsClearAll");
    if (clr) clr.onclick = () => askClearCalls(LS.get(CALLS_KEY, []).length);
    const cSearch = $("caSearch"); if (cSearch) cSearch.onclick = () => openCallsPicker("call");
    const cLink = $("caLink"); if (cLink) cLink.onclick = () => openCallLinkModal();
    const cAdd = $("caAdd"); if (cAdd) cAdd.onclick = () => openAddContactFromCalls();
    const cPlan = $("caPlan"); if (cPlan) cPlan.onclick = () => openPlanModal();
    const cFav = $("caFav"); if (cFav) cFav.onclick = () => openCallsPicker("fav");
    panel.querySelectorAll(".wa-fav").forEach(b => b.onclick = () => openFavActionModal(b.dataset.fav));
    panel.querySelectorAll("[data-plancall]").forEach(b => b.onclick = () => {
      var ks = String(b.dataset.plancall || "").split(",").filter(Boolean);
      if (!ks.length) return;
      if (ks.length === 1) callNow(ks[0], "audio"); else startQueue(ks, "audio");
    });
    panel.querySelectorAll("[data-plandel]").forEach(b => b.onclick = () => {
      LS.set(CALLS_PLAN_KEY, LS.get(CALLS_PLAN_KEY, []).filter(x => x.id !== b.dataset.plandel));
      renderCallsTab();
    });
  }
  function gvCommOpen() {
    try {
      var b = document.querySelector('[data-tab="communities"]');
      if (b && /(^|\s)active(\s|$)/.test(String(b.className || ""))) return true;
      var pn = document.getElementById("tabPanel");
      if (pn && pn.dataset && pn.dataset.tab === "communities") return true;
    } catch (e) {}
    return false;
  }
  function gvCommRefresh() { try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {} try { refreshBadges(); } catch (e) {} }
  function gvMe() { try { var p = LS.get("p2p_profile_v2", {}) || {}; if (p.id) return p.id; } catch (e) {} return ""; }
  function gvNick() { try { var p = LS.get("p2p_profile_v2", {}) || {}; return p.nick || "Bir kullanıcı"; } catch (e) { return "Bir kullanıcı"; } }
  function gvContacts() { return LS.get("p2p_contacts", {}) || {}; }
  function gvUuid(x) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(x || "")); }
  function gvUidOf(peer) {
    var me = gvMe();
    try { if (window.P2PCallV2 && window.P2PCallV2.uidBul) { var u = window.P2PCallV2.uidBul(peer); if (u) return u; } } catch (e) {}
    var c = gvContacts()[peer] || {};
    var f = ["profileId", "uid", "userId", "user_id", "cloudId", "owner"];
    for (var i = 0; i < f.length; i++) { if (c[f[i]] && gvUuid(c[f[i]])) return String(c[f[i]]); }
    for (var k in c) { if (typeof c[k] === "string" && gvUuid(c[k]) && c[k] !== me) return c[k]; }
    if (gvUuid(peer)) return String(peer);
    try {
      var msgs = LS.get("p2p_messages", {}) || {}, arr = msgs[peer] || [];
      for (var j = arr.length - 1; j >= 0 && j >= arr.length - 40; j--) {
        var x = arr[j] || {}, cand = [x.senderId, x.profileId, x.from, x.sender_id, x.uid, x.peerUid];
        for (var q = 0; q < cand.length; q++) { if (gvUuid(cand[q]) && String(cand[q]) !== me) return String(cand[q]); }
      }
    } catch (e) {}
    return null;
  }
  function gvPeerOf(uid) {
    var cs = gvContacts(); if (cs[uid]) return uid;
    for (var k in cs) { if (cs[k] && String(cs[k].profileId || "") === String(uid)) return k; }
    return uid;
  }
  function gvMyUid() {
    try {
      if (window.__gvMyUid) return window.__gvMyUid;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^sb-.*-auth-token$/.test(k)) {
          var v = JSON.parse(localStorage.getItem(k) || "{}");
          if (v && v.user && v.user.id) { window.__gvMyUid = v.user.id; return v.user.id; }
        }
      }
    } catch (e) {}
    return "";
  }
  function gvPush(toUid, kind, title, body, data) {
    try {
      var cl = (window.P2PCloud && typeof window.P2PCloud.client === "function") ? window.P2PCloud.client() : null;
      if (!cl || !cl.functions) return;
      var me = gvMyUid() || "";
      /* GRUP PAKETI kind ICINE GOMULUR: send-push eski surumde olsa bile
         FCM verisine yalnizca kind kopyalaniyor; kind her surumde tasiniyor. */
      var ksend = String(kind || "");
      try {
        if (/^group_/.test(ksend)) {
          var pak = data || {}, s = "";
          try { s = encodeURIComponent(JSON.stringify(pak)); } catch (e0) { s = ""; }
          if (s.length > 1200 && pak && pak.members) {
            var pk2 = {}; for (var z in pak) if (z !== "members") pk2[z] = pak[z];
            try { s = encodeURIComponent(JSON.stringify(pk2)); } catch (e1) {}
          }
          if (s.length > 1500) { var pk3 = { gid: (pak.gid || pak.id || ""), name: pak.name || "", creatorNick: pak.creatorNick || "", creatorUid: pak.creatorUid || "", ts: pak.ts || Date.now() }; try { s = encodeURIComponent(JSON.stringify(pk3)); } catch (e2) {} }
          if (s && s.length <= 1800) ksend = ksend + "|" + s;
        }
      } catch (e) {}
      cl.functions.invoke("send-push", { body: { table: "calls", record: {
        recipient_id: toUid, sender_id: me, title: title || "", body: body || "",
        kind: ksend, data: data || {}, group_kind: ksend, gid: (data && (data.gid || data.id)) || ""
      } } }).catch(function () {});
    } catch (e) {}
  }
  function gvRtSend(toUid, kind, title, body, data) {
    try {
      if (!toUid) return;
      var c = (window.P2PCloud && typeof window.P2PCloud.client === "function") ? window.P2PCloud.client() : null;
      if (!c) return;
      var ch = c.channel("p2p_invite:" + toUid, { config: { broadcast: { self: false } } });
      var payload = { kind: kind, title: title || "", body: body || "", data: data || {}, actor_id: gvMyUid() || "", ts: Date.now() };
      Promise.resolve(ch.subscribe()).then(function () {
        try { ch.send({ type: "broadcast", event: "n", payload: payload }); } catch (e) {}
        setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 1500);
      }).catch(function () {});
    } catch (e) {}
  }
  function gvNotify(toUid, kind, title, body, data, clientKey) {
    if (!toUid || !window.P2PCloud || !window.P2PCloud.pushNotify) return Promise.resolve(null);
    try { if (/^group_(invite|join|accept|joined|msg|leave|dissolved|kick|call)$/.test(String(kind || ""))) gvPush(toUid, kind, title, body, data); } catch (e) {}
    try { if (/^group_(invite|join|accept|joined|leave|dissolved|kick|call|reject)$/.test(String(kind || ""))) gvRtSend(toUid, kind, title, body, data); } catch (e) {}
    return Promise.resolve(window.P2PCloud.pushNotify({ toId: toUid, kind: kind, title: title || "", body: body || "", data: data || {}, clientKey: clientKey || null })).catch(function () { return null; });
  }
  function gvReloadGroups() { try { if (window.__p2pReloadGroups) window.__p2pReloadGroups(); } catch (e) {} }
  function gvOutMap() { try { return LS.get("p2p_group_inv_out", {}) || {}; } catch (e) { return {}; } }
  function gvOutSave(m) { try { LS.set("p2p_group_inv_out", m || {}); } catch (e) {} }
  function gvOutKey(gid, uid) { return String(gid || "") + ":" + String(uid || ""); }
  function gvOutState(gid, uid) { try { var e = gvOutMap()[gvOutKey(gid, uid)]; return e ? String(e.status || "") : ""; } catch (e) { return ""; } }
  function gvOutSet(gid, uid, status) { if (!gid || !uid) return; var m = gvOutMap(); var k = gvOutKey(gid, uid); if (status) m[k] = { status: status, ts: Date.now() }; else delete m[k]; gvOutSave(m); }
  function gvInvite(g, peer, P) {
    var inv = { gid: g.id, name: g.name, avatar: g.avatar || "", creator: (g.creator || (P && P.id) || ""), creatorNick: (P && P.nick) || "", members: (g.members || []).slice(), ts: Date.now(), creatorUid: gvMyUid() };
    var uid = gvUidOf(peer);
    if (uid) gvOutSet(g.id, uid, "pending");
    try { if (window.__p2pSendTo) window.__p2pSendTo(peer, { t: "ginv", gid: g.id, name: g.name, avatar: g.avatar || "", members: inv.members, ts: inv.ts, creator: inv.creator, creatorUid: inv.creatorUid, creatorNick: inv.creatorNick }); } catch (e) {}
    return gvNotify(uid, "group_invite", "Grup daveti", (inv.creatorNick || "Bir kullanıcı") + ' sizi "' + g.name + '" grubuna üye olarak eklemek istiyor', inv, "ginv:" + g.id + ":" + (uid || peer) + ":" + Date.now());
  }
  function gvOnInvite(d, rid) { try { gvOnNotify({ kind: "group_invite", actor_id: "", data: Object.assign({}, d, { gid: d.gid || d.id, creator: d.creator || rid }) }); } catch (e) {} }
  function gvAccept(gid) {
    var invs = LS.get("p2p_group_invites", []) || [], inv = null;
    for (var i = 0; i < invs.length; i++) if (String(invs[i].gid) === String(gid)) inv = invs[i];
    if (!inv) return;
    var groups = LS.get("p2p_groups", {}) || {}, me = gvMe();
    var mem = (inv.members || []).slice(); if (me && mem.indexOf(me) < 0) mem.push(me);
    groups[inv.gid] = { id: inv.gid, name: inv.name, avatar: inv.avatar || "", members: mem, invites: [], created: inv.ts || Date.now(), creator: inv.creator || "", admins: [] };
    LS.set("p2p_groups", groups); gvReloadGroups();
    try { if (window.__p2pEnsureConnForGroup) window.__p2pEnsureConnForGroup(mem); } catch (e) {}
    LS.set("p2p_group_invites", invs.filter(function (x) { return String(x.gid) !== String(gid); }));
    gvNotify(inv.creatorUid || "", "group_accept", "Grup daveti kabul edildi", gvNick() + " davetinizi kabul etti: " + inv.name, { gid: inv.gid, name: inv.name, peer: me, ts: Date.now() }, "gacc:" + inv.gid + ":" + me);
    toastMsg("Gruba katıldınız: " + inv.name, "ok");
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
  }
  function gvReject(gid) {
    var invs = LS.get("p2p_group_invites", []) || [], inv = null;
    for (var i = 0; i < invs.length; i++) if (String(invs[i].gid) === String(gid)) inv = invs[i];
    LS.set("p2p_group_invites", invs.filter(function (x) { return String(x.gid) !== String(gid); }));
    if (inv) gvNotify(inv.creatorUid || "", "group_reject", "Grup daveti reddedildi", gvNick() + " daveti reddetti: " + inv.name, { gid: inv.gid, name: inv.name }, "grej:" + inv.gid + ":" + gvMe());
    toastMsg("Davet reddedildi", "err");
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
  }
  function gvBroadcast(g) {
    (g.members || []).forEach(function (m) {
      if (m === gvMe()) return;
      var uid = gvUidOf(m); if (!uid) return;
      gvNotify(uid, "group_sync", "", "", { group: g }, "gsync:" + g.id + ":" + Date.now() + ":" + uid);
    });
  }
  function gvApproveReq(gid, uid) {
    var groups = LS.get("p2p_groups", {}) || {}, g = groups[gid]; if (!g) return;
    if (g.creator !== gvMe()) return;
    var peer = gvPeerOf(uid);
    if (peer && g.members.indexOf(peer) < 0) g.members.push(peer);
    LS.set("p2p_groups", groups); gvReloadGroups();
    var rq = LS.get("p2p_group_reqs", {}) || {}; rq[gid] = (rq[gid] || []).filter(function (x) { return String(x.uid) !== String(uid); }); LS.set("p2p_group_reqs", rq);
    gvNotify(uid, "group_joined", "Gruba katıldınız", '"' + g.name + '" grubuna kabul edildiniz', { gid: g.id, name: g.name, avatar: g.avatar || "", members: g.members, ts: g.created || Date.now(), creator: g.creator, admins: g.admins || [] }, "gjoin:" + g.id + ":" + uid);
    gvBroadcast(g);
    toastMsg("Katılım onaylandı", "ok");
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
  }
  function gvRejectReq(gid, uid) {
    var rq = LS.get("p2p_group_reqs", {}) || {}; rq[gid] = (rq[gid] || []).filter(function (x) { return String(x.uid) !== String(uid); }); LS.set("p2p_group_reqs", rq);
    var groups = LS.get("p2p_groups", {}) || {}, g = groups[gid];
    gvNotify(uid, "group_reject", "Katılım isteği reddedildi", (g ? g.name : ""), { gid: gid, name: g ? g.name : "" }, "gjn:" + gid + ":" + uid);
    toastMsg("İstek reddedildi", "err");
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
  }
  function gvJoinByCode() {
    var code = (window.prompt("Grup davet kodu (kurucudan alın):") || "").trim();
    if (!code) return;
    var p = code.split(":"); if (p.length < 2 || !p[0] || !p[1]) return toastMsg("Geçersiz davet kodu", "err");
    var gid = p[0], uid = p[1];
    var out = LS.get("p2p_group_reqs_out", {}) || {}; out[gid] = { uid: uid, ts: Date.now() }; LS.set("p2p_group_reqs_out", out);
    var groups = LS.get("p2p_groups", {}) || {}; if (groups[gid]) return toastMsg("Bu grubun üyesisiniz", "err");
    gvNotify(uid, "group_join", "Gruba katılma isteği", gvNick() + " gruba katılmak istiyor", { gid: gid, ts: Date.now() }, "greq:" + gid + ":" + gvMe() + ":" + Date.now());
    toastMsg("Katılma isteği gönderildi", "ok");
  }
  function gvOnNotify(n) {
    if (!n) return;
    var d = n.data || {}; if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = {}; } }
    if (!d || typeof d !== "object") d = {};
    var k = String(n.kind || ""), from = String(n.actor_id || "");
    var peer = from ? gvPeerOf(from) : "";
    if (k === "group_invite") {
      var gid = d.gid || d.id;
      if (!gid) { try { var ck0 = String(n.client_key || ""); if (/^ginv:/.test(ck0)) gid = ck0.split(":")[1] || ""; } catch (e) {} }
      if (!gid) { try { var kd0 = String(n.kind || d.kind || ""); if (kd0.indexOf("|") > 0) { var emb0 = JSON.parse(decodeURIComponent(kd0.slice(kd0.indexOf("|") + 1))); if (emb0 && (emb0.gid || emb0.id)) gid = emb0.gid || emb0.id; } } catch (e) {} }
      if (!gid) return;
      var invs = LS.get("p2p_group_invites", []) || [];
      if (!invs.some(function (x) { return String(x.gid) === String(gid); })) {
        invs.push(Object.assign({}, d, { gid: gid, from: peer || d.from || "", creatorUid: d.creatorUid || from, ts: d.ts || Date.now() }));
        LS.set("p2p_group_invites", invs);
        try { toastMsg("Grup daveti: " + (d.name || ""), "ok"); } catch (e) {}
      }
      try { refreshBadges(); } catch (e) {}
      setTimeout(function () { try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {} }, 60);
      return;
    }
    if (k === "group_accept") {
      var groups = LS.get("p2p_groups", {}) || {}, g = groups[d.gid]; if (!g) return;
      var p2 = d.peer || peer;
      try { gvOutSet(d.gid, from, ""); if (p2) gvOutSet(d.gid, p2, ""); } catch (e) {}
      if (p2 && g.members.indexOf(p2) < 0) g.members.push(p2);
      g.invites = (g.invites || []).filter(function (x) { return x !== p2; });
      LS.set("p2p_groups", groups); gvReloadGroups();
      try { toastMsg("Davet kabul edildi: " + g.name, "ok"); } catch (e) {}
      try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {}
      try { if (window.__p2pEnsureConnForGroup) window.__p2pEnsureConnForGroup(g.members); } catch (e) {}
      gvBroadcast(g);
      return;
    }
    if (k === "group_join") {
      if (!d.gid) return;
      var rq = LS.get("p2p_group_reqs", {}) || {};
      rq[d.gid] = rq[d.gid] || [];
      if (!rq[d.gid].some(function (x) { return String(x.uid) === from; })) rq[d.gid].push({ uid: from, peer: peer, ts: d.ts || Date.now() });
      LS.set("p2p_group_reqs", rq);
      try { toastMsg("Gruba katılma isteği geldi", "ok"); } catch (e) {}
      try { refreshBadges(); if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {}
      return;
    }
    if (k === "group_joined") {
      var gs = LS.get("p2p_groups", {}) || {};
      gs[d.gid] = { id: d.gid, name: d.name || "Grup", avatar: d.avatar || "", members: d.members || [], created: d.ts || Date.now(), creator: d.creator || "", admins: d.admins || [] };
      LS.set("p2p_groups", gs); gvReloadGroups();
      try { if (window.__p2pEnsureConnForGroup) window.__p2pEnsureConnForGroup(d.members || []); } catch (e) {}
      try { toastMsg("Gruba katıldınız: " + (d.name || ""), "ok"); } catch (e) {}
      try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
      return;
    }
    if (k === "group_reject") {
      try { if (d.gid && from) gvOutSet(d.gid, from, "rejected"); } catch (e) {}
      try { toastMsg("Davet/istek reddedildi" + (d.name ? ": " + d.name : ""), "err"); } catch (e) {}
      return;
    }
    if (k === "group_call") {
      try { if (window.P2PCallGrp && window.P2PCallGrp.onNotify) window.P2PCallGrp.onNotify({ kind: "group_call", data: d, actor_id: from, created_at: n.created_at || "" }); } catch (e) {}
      return;
    }
    if (k === "group_sync") {
      if (d.group && d.group.id) {
        var g3 = LS.get("p2p_groups", {}) || {}; g3[d.group.id] = d.group; LS.set("p2p_groups", g3); gvReloadGroups(); try { if (window.__p2pEnsureConnForGroup) window.__p2pEnsureConnForGroup(d.group.members || []); } catch (e) {}
        try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {}
      }
      return;
    }
    if (k === "group_leave") {
      var gl = LS.get("p2p_groups", {}) || {}, gg = gl[d.gid];
      if (gg && d.peer) { gg.members = (gg.members || []).filter(function (x) { return String(x) !== String(d.peer); }); LS.set("p2p_groups", gl); gvReloadGroups(); }
      try { toastMsg((d.name || "Grup") + ": bir üye ayrıldı", "ok"); } catch (e) {}
      try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {}
      return;
    }
    if (k === "group_dissolved") {
      var gd = LS.get("p2p_groups", {}) || {}; delete gd[d.gid]; LS.set("p2p_groups", gd); gvReloadGroups();
      try { var mm2 = LS.get("p2p_messages", {}) || {}; delete mm2["g:" + d.gid]; LS.set("p2p_messages", mm2); } catch (e) {}
      try { var un2 = LS.get("p2p_unread", {}) || {}; delete un2["g:" + d.gid]; LS.set("p2p_unread", un2); } catch (e) {}
      try { toastMsg("Grup kapatıldı: " + (d.name || ""), "err"); } catch (e) {}
      if (String(window.__p2pActiveChat || "") === "g:" + d.gid) { try { var bb2 = document.getElementById("backBtn"); if (bb2) bb2.click(); } catch (e) {} }
      try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
      return;
    }
    if (k === "group_msg") {
      var _gmOpen = String(window.__p2pActiveChat || "") === ("g:" + d.gid);
      /* Grup sohbeti ekranda ACIKSA: bildirim/toast/ses YOK */
      var _gmMuted = false; try { _gmMuted = !!(window.__p2pChatMuted && window.__p2pChatMuted("g:" + d.gid)); } catch (e) {}
      if (!_gmOpen && !_gmMuted) { try { toastMsg((d.gname || "Grup") + " · " + (d.fromNick || "") + ": " + String(d.text || "").slice(0, 60), "ok"); } catch (e) {} }
      try { if (window.__p2pGroupPushMsg) window.__p2pGroupPushMsg({ gid: d.gid, mid: d.mid || "", text: d.text || "", fromNick: d.fromNick || "", ts: d.ts || Date.now() }); } catch (e) {}
      try { if (!_gmOpen) { refreshBadges(); if (gvCommOpen()) renderCommunitiesTab(); } } catch (e) {}
      return;
    }
  }
  function gvNotifyGroupMsg(peer, obj) {
    try {
      if (!obj || obj.t !== "gmsg" || !obj.gid) return;
      var uid = gvUidOf(peer); if (!uid) return;
      var g = (LS.get("p2p_groups", {}) || {})[obj.gid] || {};
      gvNotify(uid, "group_msg", "Yeni mesaj", (obj.fromNick || "") + ": " + String(obj.text || "").slice(0, 80), { gid: obj.gid, gname: obj.gname || g.name || "Grup", fromNick: obj.fromNick || "", text: obj.text || "", mid: obj.mid || "" }, "gmsg:" + (obj.mid || "") + ":" + uid);
    } catch (e) {}
  }
  function renderCommunitiesTab() {
    const panel = $("tabPanel"); if (!panel) return;
    callsCSS();
    const groups = LS.get("p2p_groups", {}) || {};
    const me = gvMe();
    const invs = LS.get("p2p_group_invites", []) || [];
    const reqs = LS.get("p2p_group_reqs", {}) || {};
    const unreads = LS.get("p2p_unread", {}) || {};
    const arr = [];
    Object.keys(groups).forEach(function (k) {
      const g = groups[k]; if (!g) return;
      if (g.adhoc || String(k).indexOf("ad_") === 0) return; // ad-hoc aramalar topluluk degildir
      const mem = Array.isArray(g.members) ? g.members : [];
      if (me && mem.indexOf(me) < 0) return; // üye değilse gösterme
      arr.push({ id: g.id || k, name: String(g.name || "Grup"), avatar: g.avatar || "", members: mem, creator: g.creator || "", unread: (+((unreads["g:" + (g.id || k)]) || 0)) });
    });
    arr.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    let h = '<div class="calls-head"><div class="st-section-title">Topluluklar</div>' +
      '<button class="btn ghost xs" id="commNewGroup">＋ Yeni Grup Kur</button>' +
      '<button class="btn ghost xs" id="commJoinCode">🔑 Gruba Katıl</button></div>';
    if (invs.length) {
      h += '<div class="st-section-title">Grup davetleri</div>';
      invs.forEach(function (iv) {
        h += '<div class="call-row comm-inv" data-igid="' + esc(iv.gid) + '">' +
          '<div class="call-info"><div class="call-name">' + esc(iv.name || "Grup") + '</div>' +
          '<div class="call-status">' + esc((iv.creatorNick || "Kurucu")) + ' sizi grubuna üye olarak eklemek istiyor</div></div>' +
          '<button class="btn primary xs" data-acc="' + esc(iv.gid) + '">Kabul</button> ' +
          '<button class="btn danger xs" data-rej="' + esc(iv.gid) + '">Reddet</button></div>';
      });
    }
    Object.keys(reqs).forEach(function (gid) {
      const g = groups[gid]; if (!g || g.creator !== me) return;
      const list = reqs[gid] || []; if (!list.length) return;
      h += '<div class="st-section-title">Katılım istekleri · ' + esc(g.name) + '</div>';
      list.forEach(function (r) {
        var nick = ""; try { var cs = gvContacts(); var c = cs[r.peer]; if (c && c.nick) nick = c.nick; } catch (e) {}
        h += '<div class="call-row comm-req" data-rgid="' + esc(gid) + '" data-ruid="' + esc(r.uid) + '">' +
          '<div class="call-info"><div class="call-name">' + esc(nick || r.peer || r.uid) + '</div><div class="call-status">katılmak istiyor</div></div>' +
          '<button class="btn primary xs" data-accr="1">Onayla</button> <button class="btn danger xs" data-rejr="1">Reddet</button></div>';
      });
    });
    if (!arr.length) h += '<div class="empty-list">Henüz topluluk yok. “＋ Yeni Grup Kur” ile oluşturun.</div>';
    arr.forEach(function (g) {
      const av = g.avatar ? '<img src="' + esc(g.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc(String(g.name || "?").slice(0, 1).toUpperCase()) + "</div>";
      h += '<div class="call-row comm-row" data-gid="' + esc(g.id) + '">' +
        '<div class="avatar">' + av + "</div>" +
        '<div class="call-info"><div class="call-name">' + esc(g.name) +
        (g.unread ? ' <span class="comm-unread" style="display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;margin-left:6px;border-radius:10px;background:#22c55e;color:#0b1220;font-size:12px;font-weight:800;vertical-align:middle">' + (g.unread > 99 ? "99+" : g.unread) + "</span>" : "") + "</div>" +
        '<div class="call-status">' + g.members.length + " üye</div></div>" +
        
        '<button class="call-back" ' + (g.creator === me
          ? 'data-gdel="' + esc(g.id) + '" title="Grubu sil"'
          : 'data-gleave="' + esc(g.id) + '" title="Gruptan ayrıl"') + ' style="color:#ef4444;background:transparent;border-color:transparent;box-shadow:none"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block" aria-hidden="true"><path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/></svg></button> ' +
        '<button class="call-back" data-open="g:' + esc(g.id) + '" title="Sohbeti aç" style="background:transparent;border-color:transparent;box-shadow:none"><img src="icons/chat.png?v=1" alt="" style="width:22px;height:22px;object-fit:contain;display:block"/></button></div>';
    });
    panel.innerHTML = h;
    const ng = $("commNewGroup");
    if (ng) ng.onclick = function () {
      const b = $("newGroupBtn");
      if (b) { b.click(); } else { toastMsg("Grup ekranı bulunamadı", "err"); return; }
      const started = Date.now();
      const t = setInterval(function () {
        const mm = $("newGroupModal");
        if ((mm && mm.classList.contains("hidden")) || Date.now() - started > 120000) { clearInterval(t); try { renderCommunitiesTab(); refreshBadges(); } catch (e) {} }
      }, 600);
    };
    const jc = $("commJoinCode"); if (jc) jc.onclick = gvJoinByCode;
    panel.querySelectorAll("[data-acc]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); gvAccept(b.dataset.acc); }; });
    panel.querySelectorAll("[data-rej]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); gvReject(b.dataset.rej); }; });
    panel.querySelectorAll("[data-accr]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var r = b.closest(".comm-req"); gvApproveReq(r.dataset.rgid, r.dataset.ruid); }; });
    panel.querySelectorAll("[data-rejr]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var r = b.closest(".comm-req"); gvRejectReq(r.dataset.rgid, r.dataset.ruid); }; });
    panel.querySelectorAll("[data-code]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var code = b.dataset.code + ":" + gvMyUid(); try { navigator.clipboard.writeText(code); } catch (er) {} toastMsg("Davet kodu kopyalandı: " + code, "ok"); }; });
    panel.querySelectorAll(".comm-row").forEach(function (r) {
      r.onclick = function (e) { if (e.target && e.target.closest && e.target.closest("button")) return; openChatWith("g:" + r.dataset.gid); };
    });
    panel.querySelectorAll("[data-open]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); openChatWith(b.dataset.open); }; });
    panel.querySelectorAll("[data-gleave]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); gvLeave(b.dataset.gleave); }; });
    panel.querySelectorAll("[data-gdel]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); gvDeleteGroup(b.dataset.gdel); }; });
  }
  function gvLeave(gid) {
    var groups = LS.get("p2p_groups", {}) || {}, g = groups[gid]; if (!g) return false;
    var me = gvMe(), mem = Array.isArray(g.members) ? g.members.slice() : [];
    var isCreator = (String(g.creator || "") === String(me));
    var msg = isCreator ? "Grup kurucususunuz. Ayrılırsanız grup tüm üyeler için kapatılacak. Emin misiniz?" : ("\"" + (g.name || "Grup") + "\" grubundan ayrılmak istediğinize emin misiniz?");
    try { if (typeof window.confirm === "function" && !window.confirm(msg)) return false; } catch (e) {}
    var rest = mem.filter(function (m) { return String(m) !== String(me); });
    if (isCreator) {
      rest.forEach(function (m) {
        var uid = gvUidOf(m); if (!uid) return;
        gvNotify(uid, "group_dissolved", "Grup kapatıldı", '"' + (g.name || "Grup") + '" grubu kurucusunun ayrılmasıyla kapatıldı', { gid: gid, name: g.name || "Grup" }, "gdis:" + gid + ":" + uid);
      });
    } else {
      var g2 = Object.assign({}, g, { members: rest });
      rest.forEach(function (m) {
        var uid = gvUidOf(m); if (!uid) return;
        gvNotify(uid, "group_sync", "", "", { group: g2 }, "gsync:" + gid + ":" + Date.now() + ":" + uid);
        gvNotify(uid, "group_leave", "Gruptan ayrıldı", gvNick() + ' "' + (g.name || "Grup") + '" grubundan ayrıldı', { gid: gid, name: g.name || "Grup", peer: me }, "glv:" + gid + ":" + me + ":" + Date.now());
      });
    }
    delete groups[gid]; LS.set("p2p_groups", groups); gvReloadGroups();
    try { var invs = LS.get("p2p_group_invites", []) || []; LS.set("p2p_group_invites", invs.filter(function (x) { return String(x.gid) !== String(gid); })); } catch (e) {}
    try { var rq = LS.get("p2p_group_reqs", {}) || {}; delete rq[gid]; LS.set("p2p_group_reqs", rq); } catch (e) {}
    try { var mm = LS.get("p2p_messages", {}) || {}; delete mm["g:" + gid]; LS.set("p2p_messages", mm); } catch (e) {}
    try { var un = LS.get("p2p_unread", {}) || {}; delete un["g:" + gid]; LS.set("p2p_unread", un); } catch (e) {}
    if (String(window.__p2pActiveChat || "") === "g:" + gid) { try { var bb = document.getElementById("backBtn"); if (bb) bb.click(); } catch (e) {} }
    try { toastMsg(isCreator ? "Grup kapatıldı: " + (g.name || "") : "Gruptan ayrıldınız: " + (g.name || ""), "ok"); } catch (e) {}
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
    return true;
  }
  function gvDeleteGroup(gid) {
    var groups = LS.get("p2p_groups", {}) || {}, g = groups[gid]; if (!g) return false;
    if (String(g.creator || "") !== String(gvMe())) { toastMsg("Grubu yalnız kurucu silebilir", "err"); return false; }
    try { if (typeof window.confirm === "function" && !window.confirm('"' + (g.name || "Grup") + '" grubunu tamamen silmek istediğinize emin misiniz? Tüm üyeler için silinecek.')) return false; } catch (e) {}
    var others = (g.members || []).filter(function (m) { return String(m) !== String(gvMe()); });
    others.forEach(function (m) {
      var uid = gvUidOf(m); if (!uid) return;
      gvNotify(uid, "group_dissolved", "Grup silindi", '"' + (g.name || "Grup") + '" grubu kurucu tarafından silindi', { gid: gid, name: g.name || "Grup" }, "gdel:" + gid + ":" + uid);
    });
    delete groups[gid]; LS.set("p2p_groups", groups); gvReloadGroups();
    try { var invs = LS.get("p2p_group_invites", []) || []; LS.set("p2p_group_invites", invs.filter(function (x) { return String(x.gid) !== String(gid); })); } catch (e) {}
    try { var rq = LS.get("p2p_group_reqs", {}) || {}; delete rq[gid]; LS.set("p2p_group_reqs", rq); } catch (e) {}
    try { var mm = LS.get("p2p_messages", {}) || {}; delete mm["g:" + gid]; LS.set("p2p_messages", mm); } catch (e) {}
    try { var un = LS.get("p2p_unread", {}) || {}; delete un["g:" + gid]; LS.set("p2p_unread", un); } catch (e) {}
    if (String(window.__p2pActiveChat || "") === "g:" + gid) { try { var bb = document.getElementById("backBtn"); if (bb) bb.click(); } catch (e) {} }
    try { toastMsg("Grup silindi: " + (g.name || ""), "ok"); } catch (e) {}
    try { renderCommunitiesTab(); refreshBadges(); } catch (e) {}
    return true;
  }
  /* ---- grup bildirimlerini kendimiz de cekelim (tablo/okunmus durumundan bagimsiz) ---- */
  var __gvSeen = null, __gvPollAt = 0, __gvPollBusy = false;
  function gvSeenMap() { if (__gvSeen) return __gvSeen; try { __gvSeen = LS.get("p2p_group_notif_seen", {}) || {}; } catch (e) { __gvSeen = {}; } return __gvSeen; }
  function gvSeenSave() { try { LS.set("p2p_group_notif_seen", __gvSeen || {}); } catch (e) {} }
  function gvSync(force) {
    try {
      var now = Date.now();
      if (!force && now - __gvPollAt < 6000) return;
      __gvPollAt = now;
      if (__gvPollBusy) return; __gvPollBusy = true;
      if (!(window.P2PCloud && window.P2PCloud.pullNotifies)) { __gvPollBusy = false; return; }
      var seen = gvSeenMap();
      Promise.resolve(window.P2PCloud.pullNotifies(false)).then(function (rows) {
        __gvPollBusy = false;
        if (!rows || !rows.length) return;
        var toRead = [], any = false;
        rows.forEach(function (n) {
          if (!n) return;
          var k = String(n.kind || ""); if (k.indexOf("group_") !== 0) return;
          if (seen[n.id] || n.read) { if (n.id) seen[n.id] = seen[n.id] || Date.now(); return; }
          if (n.created_at && (Date.now() - new Date(n.created_at).getTime()) > 7 * 24 * 3600 * 1000) { seen[n.id] = Date.now(); return; }
          seen[n.id] = Date.now(); any = true;
          try { if (window.P2PGroupV2 && window.P2PGroupV2.onNotify) window.P2PGroupV2.onNotify(n); } catch (e) {}
          if (n.id) toRead.push(n.id);
        });
        for (var kk in seen) { if (Date.now() - (+seen[kk] || 0) > 72 * 3600 * 1000) delete seen[kk]; }
        gvSeenSave();
        if (toRead.length && window.P2PCloud.readNotifies) { try { window.P2PCloud.readNotifies(toRead); } catch (e) {} }
        if (any) { try { refreshBadges(); } catch (e) {} try { if (gvCommOpen()) renderCommunitiesTab(); } catch (e) {} }
      }).catch(function () { __gvPollBusy = false; });
    } catch (e) { __gvPollBusy = false; }
  }
  function gvRender() { try { renderCommunitiesTab(); } catch (e) {} try { refreshBadges(); } catch (e) {} }
  try { setTimeout(function () { gvSync(true); }, 2500); setInterval(function () { gvSync(); }, 12000); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) gvSync(true); }); } catch (e) {}
  var __gvInvCh = null;
  function gvInvListen() {
    try {
      if (__gvInvCh) return;
      var c = (window.P2PCloud && typeof window.P2PCloud.client === "function") ? window.P2PCloud.client() : null;
      var me = gvMyUid(); if (!c || !me) return;
      __gvInvCh = c.channel("p2p_invite:" + me, { config: { broadcast: { self: false } } });
      __gvInvCh.on("broadcast", { event: "n" }, function (m) {
        var p = m && m.payload; if (!p) return;
        if (String(p.kind || "") === "group_call") { try { if (window.P2PCallGrp && window.P2PCallGrp.onNotify) window.P2PCallGrp.onNotify({ kind: "group_call", data: p.data || {}, actor_id: p.actor_id || "", created_at: "" }); } catch (e) {} return; }
        gvOnNotify({ kind: p.kind, title: p.title, body: p.body, data: p.data, actor_id: p.actor_id });
      });
      __gvInvCh.subscribe();
    } catch (e) {}
  }
  try { setTimeout(gvInvListen, 2000); setInterval(gvInvListen, 15000); } catch (e) {}
  window.P2PGroupV2 = { invite: gvInvite, accept: gvAccept, reject: gvReject, leave: gvLeave, del: gvDeleteGroup, deleteGroup: gvDeleteGroup, onNotify: gvOnNotify, onInvite: gvOnInvite, notifyGroupMsg: gvNotifyGroupMsg, myUid: gvMyUid, uidOf: gvUidOf, peerOf: gvPeerOf, inviteState: gvOutState, outSet: gvOutSet, notify: gvNotify, sync: gvSync, render: gvRender };
  /* ===== WA-CALLS-END ===== */
  function deleteCall(id) {
    const list = LS.get(CALLS_KEY, []).filter(c => c.id !== id);
    LS.set(CALLS_KEY, list);
    toastMsg("Arama kaydı silindi", "ok");
    renderCallsTab(); refreshBadges();
  }
  function askClearCalls(n) {
    let m = $("callClearModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "callClearModal"; m.className = "modal";
      m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Tüm aramaları temizle</h2>' +
        '<button class="icon-btn" id="ccCancel2">✕</button></header><div class="sheet-body">' +
        '<p class="confirm-txt" id="ccText"></p><div class="confirm-row">' +
        '<button class="btn ghost" id="ccCancel">Vazgeç</button>' +
        '<button class="btn danger" id="ccOk">🗑️ Tümünü Sil</button></div></div></div>';
      document.body.appendChild(m);
      $("ccCancel").onclick = () => m.classList.add("hidden");
      $("ccCancel2").onclick = () => m.classList.add("hidden");
      $("ccOk").onclick = () => {
        LS.set(CALLS_KEY, []);
        LS.set("p2p_missed_unread", 0);
        m.classList.add("hidden");
        setBadge("tbMissedBadge", 0);
        toastMsg("Arama geçmişi temizlendi", "ok");
        renderCallsTab(); refreshBadges();
      };
    }
    $("ccText").textContent = "Tüm arama geçmişiniz (" + n + " kayıt) kalıcı olarak silinecek. Emin misiniz?";
    m.classList.remove("hidden");
  }
  function timeStr(ts) {
    const d = new Date(ts); const p = n => String(n).padStart(2, "0");
    const today = new Date(); const same = d.toDateString() === today.toDateString();
    return (same ? "" : p(d.getDate()) + "." + p(d.getMonth() + 1) + " ") + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* ---------- dışa açılan kancalar (app.js'ten çağrılır) ---------- */

  /* ---- sohbet listesinde izlenmemiş durum halkası ---- */
  async function decorateChatRings() {
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const all = await purgeExpired();
    const byOwner = {};
    all.forEach(x => { if (x.owner !== mine) (byOwner[x.owner] = byOwner[x.owner] || []).push(x); });
    try { LS.set("p2p_status_ring", Object.fromEntries(Object.keys(byOwner).map(k => {
      const l = byOwner[k]; return [k, { total: l.length, seen: l.filter(x => (x.views || []).some(v => v.by === mine)).length }];
    }))); } catch (e) {}
    document.querySelectorAll(".chat-item").forEach(li => {
      const cid = li.dataset.cid;
      const av = li.querySelector(".avatar");
      if (!av) return;
      const old = av.querySelector(".chat-ring"); if (old) old.remove();
      const list = byOwner[cid];
      if (!list) return;
      const seen = list.filter(x => (x.views || []).some(v => v.by === mine) || (x.viewers || []).indexOf(mine) >= 0).length;
      const svg = ringSVG(list.length, seen, 48);
      if (!svg) return;
      av.style.position = "relative";
      const wrap = document.createElement("div");
      wrap.className = "chat-ring";
      wrap.innerHTML = svg;
      wrap.style.cssText = "position:absolute;left:-4px;top:-4px;right:-4px;bottom:-4px;pointer-events:none;display:flex;align-items:center;justify-content:center";
      const sv = wrap.querySelector("svg");
      if (sv) { sv.setAttribute("width","100%"); sv.setAttribute("height","100%"); sv.style.width="100%"; sv.style.height="100%"; }
      av.appendChild(wrap);
    });
  }
  async function listMyStatuses() {
    const mine = ((LS.get("p2p_profile_v2", {}) || {}).id || "");
    const all = await purgeExpired();
    return all.filter(x => x.owner === mine).map(x => ({ id: x.id, kind: x.kind, name: x.name, ts: x.ts, expiresAt: x.expiresAt }));
  }
  async function getStatusRec(id) { const all = await purgeExpired(); return all.find(x => x.id === id) || null; }
  async function deleteStatus(id) {
    const rec = await getStatusRec(id);
    await dbDel(id);
    if (rec && typeof window.__p2pSendTo === "function") {
      const contacts = LS.get("p2p_contacts", {});
      Object.keys(contacts).forEach(cid => window.__p2pSendTo(cid, { t: "status-del", sid: id, from: rec.owner }));
    }
    refreshBadges(); renderStatusTab();
  }
  async function mergeInteraction(kind, sid, data) {
    const rec = await getStatusRec(sid); if (!rec) return;
    rec.views = rec.views || []; rec.reactions = rec.reactions || []; rec.comments = rec.comments || [];
    if (kind === "view") { if (!rec.views.some(v => v.by === data.by)) rec.views.push({ by: data.by, ts: data.ts || Date.now() }); }
    else if (kind === "react") { rec.reactions = rec.reactions.filter(r => r.by !== data.by); rec.reactions.push({ by: data.by, emoji: data.emoji, ts: data.ts || Date.now() }); }
    else if (kind === "comment") { rec.comments.push({ by: data.by, text: data.text, ts: data.ts || Date.now() }); }
    await dbPut(rec);
  }
  const renderStatusPane = renderStatusTab;
  window.P2PFeat = { renderStatusPane, decorateChatRings, logCall, refreshBadges, showTab, renderStatusTab, renderCallsTab, renderCommunitiesTab, ringSVG, purgeExpired, dbPut,
    listMyStatuses, getStatusRec, deleteStatus, mergeInteraction, openStatusInsights, REACTIONS,
    openStatusViewer, openAddStatusMenu, openTextStatus };

  /* ---------- başlatma ---------- */
  function boot() {
    injectTabBar();
    refreshBadges();
    setInterval(refreshBadges, 15000);
    setInterval(() => { decorateChatRings().catch(() => {}); }, 4000);
    setTimeout(() => { decorateChatRings().catch(() => {}); }, 1200);
    // 24 saat dolanları periyodik temizle
    setInterval(purgeExpired, 60 * 60 * 1000);
    purgeExpired();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
