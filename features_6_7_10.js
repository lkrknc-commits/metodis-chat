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
      '<button class="tb-item active" data-tab="chats"><span class="tb-ico">💬</span><span class="tb-lbl">Sohbetler</span><span class="tb-badge hidden" id="tbChatsBadge">0</span></button>' +
      '<button class="tb-item" data-tab="status"><span class="tb-ico">⭕</span><span class="tb-lbl">Durum</span><i class="tb-dot hidden" id="tbStatusDot"></i></button>' +
      '<button class="tb-item" data-tab="calls"><span class="tb-ico">📞</span><span class="tb-lbl">Aramalar</span><span class="tb-badge red hidden" id="tbMissedBadge">0</span></button>';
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
    if (chatList) chatList.classList.toggle("hidden", !isChats);
    if (search) search.classList.toggle("hidden", !isChats);
    panel.classList.toggle("hidden", isChats);
    /* durum seridi: YALNIZ Durum sekmesinde gizle; diger sekmelerde kalsin */
    { const strip = $("stStrip"); if (strip) strip.classList.toggle("hidden", t === "status"); }
    if (t === "status") renderStatusTab();
    if (t === "calls") renderCallsTab();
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
    const total = Object.values(unread).reduce((a, b) => a + (+b || 0), 0);
    setBadge("tbChatsBadge", total);
    setBadge("tbMissedBadge", LS.get("p2p_missed_unread", 0));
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
    const showOwners = owners.filter(function (o) { return !!(names[o] && names[o].nick); });

    /* --- Yeni durum ekle: daire icinde sadece yesil + (kenar rozeti YOK) --- */
    let h = '<div class="st-section-title">Durum ekle</div>';
    h += '<div class="st-row mine" id="stMine" data-p2p-own="1">' +
      '<div class="st-avatar-wrap" style="position:relative;width:56px;height:56px;flex:none">' +
        '<div class="st-avatar st-add" data-act="addStatus" data-p2p-add="1" style="position:absolute;inset:0;border-radius:50%;background:#25d366;color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;line-height:1;font-weight:600;overflow:hidden;cursor:pointer">+</div>' +
      '</div>' +
      '<div class="st-info"><div class="st-name">Yeni durum</div>' +
      '<div class="st-sub">Metin, fotoğraf veya video ekleyin</div></div></div>';

    /* --- Diger kullanicilarin durumlari: ad + profil fotografi --- */
    h += '<div class="st-section-title">Son Güncellemeler</div>';
    if (!showOwners.length) h += '<div class="st-sub" style="padding:10px 4px">Henüz durum yok</div>';
    showOwners.forEach(function (o) {
      const list = byOwner[o] || [];
      const nm = (names[o] && names[o].nick) || "";
      const av = (names[o] && names[o].avatar) || "";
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

    panel.innerHTML = h;

    panel.querySelectorAll("[data-act='addStatus']").forEach(b => b.onclick = e => { e.stopPropagation(); openAddStatusMenu(); });
    panel.querySelectorAll("[data-act='manageStatus']").forEach(b => b.onclick = () => manageMyStatus(myItems));
    panel.querySelectorAll(".st-row[data-owner]").forEach(r => r.onclick = () => {
      const l = byOwner[r.dataset.owner] || [];
      try { if (window.StatusRow && StatusRow.markSeen) StatusRow.markSeen(l.map(x => x.id)); } catch (e1) {}
      openStatusViewer(r.dataset.owner, l);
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
          window.P2PCloud.uploadStatus({ blob: f, type: rec.kind, durationSec: rec.durationSec || 0, musicUrl: rec.musicUrl || "", caption: "" })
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
      window.P2PCloud.uploadStatus({ blob: f, type: "image", durationSec: 0, musicUrl: "", caption: "" })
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
  function openStatusViewer(owner, list) {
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
          : '<div class="sv-react">' + ["❤️", "👍", "🔥", "😂", "😍", "👏", "😮"].map(e => '<button data-emo="' + e + '">' + e + "</button>").join("") + "</div>" +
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
        window.P2PCloud.statusInsights(x.id).then(function (s2) {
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

  const REACTIONS = ["❤️", "👍", "🔥", "😂", "😍", "👏", "😮"];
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
        const s2 = await window.P2PCloud.statusInsights(x.id);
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
  function callKindIco(kind) { return kind === "video" ? "📹" : "📞"; }
  function callIcon(c) {
    const ok = !!c.answered;
    const color = ok ? "#25d366" : "#ef4444";
    const arrow = c.dir === "out" ? "↗" : "↙";
    return '<span class="call-ico" style="color:' + color + ';display:inline-flex;align-items:center;gap:3px">' +
      "<span>" + callKindIco(c.kind) + "</span>" +
      '<b class="call-arrow" style="position:static;color:' + color + '">' + arrow + "</b></span>";
  }
  function renderCallsTab() {
    const panel = $("tabPanel"); if (!panel) return;
    setBadge("tbMissedBadge", LS.get("p2p_missed_unread", 0));
    const all = LS.get(CALLS_KEY, []);
    const contacts = LS.get("p2p_contacts", {});
    const missedCount = all.filter(isMissedCall).length;
    let h = '<div class="calls-head"><div class="st-section-title">Aramalar</div>' +
      (all.length ? '<button class="btn ghost xs" id="callsClearAll">🗑️ Tümünü Temizle</button>' : "") + "</div>";
    h += '<div class="calls-filter" style="display:flex;gap:8px;padding:0 4px 8px">' +
      '<button class="btn xs call-filter-btn' + (callsFilter === "all" ? " primary" : " ghost") + '" data-cf="all">Tümü</button>' +
      '<button class="btn xs call-filter-btn' + (callsFilter === "missed" ? " primary" : " ghost") + '" data-cf="missed">Cevapsız' + (missedCount ? " (" + missedCount + ")" : "") + "</button>" +
      "</div>";
    const shown = callsFilter === "missed" ? all.filter(isMissedCall) : all;
    if (!all.length) h += '<div class="empty-list">Henüz arama yok</div>';
    else if (!shown.length) h += '<div class="empty-list">Cevapsız arama yok</div>';
    callGroup(shown).forEach(g => {
      const c = g.items[0];
      const k = contacts[c.peer] || {};
      const grpMissed = g.items.some(isMissedCall);
      const statusTxt = c.answered
        ? (c.durSec ? fmtDur(c.durSec) : "Cevaplandı")
        : (c.dir === "out" ? "Cevap verilmedi" : "Cevapsız arama");
      const dirTxt = c.dir === "out" ? "Giden" : "Gelen";
      const nameTxt = esc(k.nick || c.peer) + (g.count > 1 ? ' <span style="font-weight:600;opacity:.75">(' + g.count + ")</span>" : "");
      const okBtn = c.answered && !grpMissed;
      const btnColor = okBtn ? "#25d366" : "#ef4444";
      const ids = g.items.map(x => x.id).join(",");
      h += '<div class="call-row' + (grpMissed ? " missed" : "") + '">' +
        '<div class="avatar">' + (k.avatar ? '<img src="' + esc(k.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((k.nick || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
        '<div class="call-info"><div class="call-name">' + nameTxt + "</div>" +
        '<div class="call-meta">' + callIcon(c) + "<span>" + dirTxt + " · " + timeStr(c.ts) + "</span></div>" +
        '<div class="call-status">' + esc(statusTxt) + "</div></div>" +
        '<button class="call-del" data-del="' + esc(ids) + '" title="Bu kaydı sil">🗑️</button>' +
        '<button class="call-back" data-peer="' + esc(c.peer) + '" data-kind="' + esc(c.kind || "audio") + '" title="' + (c.kind === "video" ? "Görüntülü ara" : "Sesli ara") + '" style="color:#fff;background:' + btnColor + ';border-color:' + btnColor + '">' + callKindIco(c.kind) + "</button></div>";
    });
    panel.innerHTML = h;
    panel.querySelectorAll(".call-back").forEach(b => b.onclick = () => {
      if (window.P2PCallBack) window.P2PCallBack(b.dataset.peer, b.dataset.kind);
    });
    panel.querySelectorAll(".call-filter-btn").forEach(b => b.onclick = () => {
      callsFilter = b.dataset.cf === "missed" ? "missed" : "all";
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
  }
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
  window.P2PFeat = { renderStatusPane, decorateChatRings, logCall, refreshBadges, showTab, renderStatusTab, renderCallsTab, ringSVG, purgeExpired, dbPut,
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
