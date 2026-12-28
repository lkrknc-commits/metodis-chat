/* ==========================================================
   Modül: Davet Et (Madde 5)
   - 📲 Davet Et butonu (üst menü)
   - Rehber: navigator.contacts (destekliyorsa) | .vcf dosyası | manuel numara
   - Tümünü Seç + tekli checkbox
   - SHA-256 eşleştirme → "Uygulamada — İstek Gönder"
   - Seçilenlere toplu sms: daveti
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  
  const INVITE_URL = "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/metodis.apk/download/metodis.apk";
  function myUsername() {
    try { const p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); return p.username || (JSON.parse(localStorage.getItem("p2p_account") || "{}")).username || ""; }
    catch (e) { return ""; }
  }
  function inviteText() {
    const u = myUsername();
    return "Merhaba! Seni Metodis Smart Chat uygulamasına davet ediyorum. Uygulamayı buradan indir: " + INVITE_URL +
      (u ? " — İndirdikten sonra beni şu kullanıcı adı ile aratıp arkadaş olarak ekleyebilirsin: @" + u : "");
  }
  const INVITE_TEXT = inviteText();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : alert(m));

  /* ---- telefon normalizasyonu ---- */
  function normPhone(raw) {
    const digits = String(raw || "").replace(/[^0-9+]/g, "");
    const d = digits.replace(/[^0-9]/g, "");
    return d.length >= 6 ? digits : "";
  }
  /* ---- SHA-256 (uygulama kimlik algoritmasıyla aynı: "p2psmartchat:v2:" + rakamlar) ---- */
  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  /* ---- vCard (.vcf) ayrıştırma: FN + TEL satırları ---- */
  function parseVcf(text) {
    const out = [];
    // satır katlaması (folding) düzelt
    const unfolded = String(text || "").replace(/\r?\n[ \t]/g, "");
    const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
    cards.forEach(card => {
      let name = "";
      const tels = [];
      card.split(/\r?\n/).forEach(line => {
        const idx = line.indexOf(":"); if (idx < 0) return;
        const key = line.slice(0, idx).toUpperCase(), val = line.slice(idx + 1).trim();
        if (key === "FN" || key.indexOf("FN;") === 0) name = name || val;
        else if (key === "N" || key.indexOf("N;") === 0) name = name || val.replace(/;/g, " ").trim();
        else if (key === "TEL" || key.indexOf("TEL;") === 0) tels.push(val);
      });
      tels.forEach(t => { const n = normPhone(t); if (n) out.push({ name: name || n, phone: n }); });
    });
    return out;
  }

  /* ---- kişi listesi (tekilleştirilmiş) ---- */
  let entries = [];          // { name, phone, hash, onApp, appId, known, checked }
  let sourceLabel = "";

  async function buildEntries(list, label) {
    const seen = new Set(); const out = [];
    for (const it of list) {
      const phone = normPhone(it.phone); if (!phone || seen.has(phone)) continue;
      seen.add(phone);
      let onApp = false, appId = "", known = false;
      try {
        // uygulama kimliği: phoneToId ile aynı SHA-256 tabanlı algoritma (app.js'te window.P2PContacts.matchContacts)
        // Supabase match_contacts (sunucu tarafı HMAC eşleştirme)
        if (window.P2PCloud && window.P2PCloud.configured() && window.P2PCloud.matchContacts) {
          try {
            const cr = await window.P2PCloud.matchContacts([phone]);
            if (cr && cr.length && cr[0].user_id) { onApp = true; appId = cr[0].user_id; }
          } catch (e) {}
        }
        if (!onApp && window.P2PContacts && window.P2PContacts.matchContacts) {
          const r = await window.P2PContacts.matchContacts([phone]);
          if (r.onApp.length) { onApp = true; appId = r.onApp[0].id; known = !!r.onApp[0].known; }
        }
      } catch (e) {}
      out.push({ name: it.name || phone, phone, hash: "", onApp, appId, known, checked: false });
    }
    entries = out; sourceLabel = label || "";
    render();
  }

  /* ---- arayüz ---- */
  function ensureModal() {
    if ($("inviteModal")) return;
    const wrap = document.createElement("div");
    wrap.id = "inviteModal"; wrap.className = "modal hidden";
    wrap.innerHTML =
      '<div class="sheet glass wide">' +
        '<header class="sheet-head"><h2>📲 Rehber &amp; Davet</h2><button class="icon-btn" id="inviteClose">✕</button></header>' +
        '<div class="sheet-body">' +
          '<div class="invite-src">' +
            '<button class="btn ghost xs" id="invNative">📇 Cihaz rehberi</button>' +
            '<label class="btn ghost xs invite-file">📄 .vcf yükle<input type="file" id="invVcf" accept=".vcf,text/vcard,text/x-vcard" hidden></label>' +
          '</div>' +
          '<label class="field"><span>Manuel numaralar (satır veya virgülle)</span>' +
            '<textarea id="invManual" rows="3" placeholder="+90 5xx xxx xx xx"></textarea></label>' +
          '<button class="btn ghost block" id="invManualBtn">Numaraları ekle</button>' +
          '<div class="inv-toolbar"><label class="inv-all"><input type="checkbox" id="invSelectAll"> Tümünü Seç</label>' +
            '<span class="muted" id="invCount">0 kişi</span></div>' +
          '<ul class="pick-list inv-list" id="invList"></ul>' +
          '<div class="confirm-row">' +
            '<button class="btn primary" id="invSmsBtn">Seçilenlere SMS Daveti Gönder</button>' +
          '</div>' +
          '<p class="hint" id="invHint"></p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    $("inviteClose").onclick = close;
    $("invNative").onclick = nativeContacts;
    $("invVcf").onchange = onVcf;
    $("invManualBtn").onclick = onManual;
    $("invSelectAll").onchange = e => { entries.forEach(x => x.checked = e.target.checked); render(); };
    $("invSmsBtn").onclick = sendSms;
  }
  function open() { ensureModal(); $("inviteModal").classList.remove("hidden"); render(); }
  function close() { const m = $("inviteModal"); if (m) m.classList.add("hidden"); }

  function render() {
    const ul = $("invList"); if (!ul) return;
    ul.innerHTML = "";
    entries.forEach((x, i) => {
      const li = document.createElement("li");
      li.className = "inv-row";
      li.innerHTML =
        '<input type="checkbox" class="inv-cb" data-i="' + i + '" ' + (x.checked ? "checked" : "") + ' style="width:20px;height:20px;flex-shrink:0;">' +
        '<div class="inv-info"><div class="inv-name">' + esc(x.name) + '</div><div class="inv-phone">' + esc(x.phone) + "</div></div>" +
        (x.onApp
          ? (x.known ? '<span class="inv-tag">Kişi</span>' : '<button class="btn primary xs" data-req="' + i + '">Uygulamada — İstek Gönder</button>')
          : '<span class="inv-tag muted">Uygulamada yok</span>');
      ul.appendChild(li);
    });
    ul.querySelectorAll(".inv-cb").forEach(cb => cb.onchange = e => { entries[+cb.dataset.i].checked = e.target.checked; updateCount(); });
    ul.querySelectorAll("[data-req]").forEach(b => b.onclick = () => {
      const x = entries[+b.dataset.req];
      if (x && x.appId && window.P2PContacts && window.P2PContacts.requestById) window.P2PContacts.requestById(x.appId);
      else toastMsg("İstek gönderilemedi", "err");
    });
    const all = $("invSelectAll"); if (all) all.checked = entries.length > 0 && entries.every(x => x.checked);
    updateCount();
  }
  function updateCount() {
    const c = $("invCount"); if (c) c.textContent = entries.length + " kişi · " + entries.filter(x => x.checked).length + " seçili";
  }

  /* ---- kaynaklar ---- */
  async function nativeContacts() {
    if (!("contacts" in navigator) || !navigator.contacts || !navigator.contacts.select) {
      // Android WebView'de rehber API'si yok: hata yerine .vcf / manuel giriş seçeneklerine yönlendir
      const hint = $("invHint"); if (hint) hint.textContent = "Cihaz rehberi kapalı. Üstten .vcf dosyası seçebilir veya numaraları yazabilirsiniz.";
      return false;
    }
    try {
      const picked = await navigator.contacts.select(["name", "tel"], { multiple: true });
      const list = [];
      picked.forEach(c => (c.tel || []).forEach(t => list.push({ name: (c.name || [])[0] || "", phone: t })));
      await buildEntries(list, "rehber");
    } catch (e) { toastMsg("Rehber açılamadı", "err"); }
  }
  function onVcf(e) {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => { await buildEntries(parseVcf(reader.result), "vcf"); toastMsg(entries.length + " numara yüklendi", "ok"); };
    reader.readAsText(file);
  }
  async function onManual() {
    const raw = $("invManual").value || "";
    const list = raw.split(/[\n,;]+/).map(x => ({ phone: x.trim() })).filter(x => normPhone(x.phone));
    if (!list.length) return toastMsg("Geçerli numara girin", "err");
    // mevcut listeye ekle (tekrarları at)
    const merged = entries.map(x => ({ name: x.name, phone: x.phone, checked: x.checked }))
      .concat(list.map(x => ({ name: x.phone, phone: x.phone })));
    await buildEntries(merged, "manuel");
    $("invManual").value = "";
  }

  /* ---- toplu sms: daveti ---- */
  function sendSms() {
    const sel = entries.filter(x => x.checked);
    if (!sel.length) return toastMsg("En az bir kişi seçin", "err");
    const phones = sel.map(x => x.phone).join(",");
    // iOS/Android: sms:+90..,+90..?body=…  (çoklu alıcı desteği cihaza göre değişir)
    const href = "sms:" + phones + "?body=" + encodeURIComponent(inviteText());
    window.__lastSms = href;
    // Android WebView + web: iki yöntem birden denenir
    try { window.location.href = href; } catch (e) { try { window.open(href, "_system"); } catch (e2) {} }
    $("invHint").textContent = "SMS uygulaması açılıyor. Cihazınız çoklu alıcıyı desteklemiyorsa tek tek gönderin.";
  }

  /* ---- üst menüye 📲 Davet Et butonu ---- */
  function injectButton() {
    if ($("inviteBtn")) return;
    const side = document.querySelector(".sidebar");
    if (!side) return;
    const b = document.createElement("button");
    b.id = "inviteBtn"; b.type = "button"; b.className = "invite-top"; b.title = "Davet Et";
    b.textContent = "📲 Davet Et";
    b.addEventListener("click", openShare);
    // Üst bar altında, ayrı ve her zaman görünür bir satır: hiçbir öğenin altında kalmaz
    const row = document.createElement("div");
    row.id = "inviteRow"; row.className = "invite-row";
    row.appendChild(b);
    const head = side.querySelector(".side-head");
    if (head && head.parentNode) head.parentNode.insertBefore(row, head.nextSibling);
    else side.insertBefore(row, side.firstChild);
  }

  /* ---- Madde 2: cihaz paylaşım menüsü + uygulama seçici ---- */
  function ensureShare() {
    if ($("shareModal")) return;
    const m = document.createElement("div");
    m.id = "shareModal"; m.className = "modal hidden";
    m.innerHTML =
      '<div class="sheet glass narrow"><header class="sheet-head"><h2>Davet Et</h2>' +
      '<button class="icon-btn" id="shareClose">✕</button></header><div class="sheet-body">' +
        '<p class="confirm-txt" id="sharePreview"></p>' +
        '<button class="btn primary block" id="shareNative">↗ Cihazda Paylaş</button>' +
        '<div class="share-grid">' +
          '<a class="share-btn wa" id="shareWa" target="_blank" rel="noopener">WhatsApp</a>' +
          '<a class="share-btn tg" id="shareTg" target="_blank" rel="noopener">Telegram</a>' +
          '<a class="share-btn sm" id="shareSms">SMS</a>' +
          '<button class="share-btn cp" id="shareCopy">Metni Kopyala</button>' +
        '</div>' +
        '<hr class="soft"><button class="btn ghost block" id="shareToList">📇 Rehberden kişi seçerek gönder</button>' +
      '</div></div>';
    document.body.appendChild(m);
    $("shareClose").onclick = () => m.classList.add("hidden");
    $("shareToList").onclick = () => { m.classList.add("hidden"); open(); };
    $("shareNative").onclick = doNativeShare;
    $("shareSms").onclick = () => {
      const href = "sms:?body=" + encodeURIComponent(inviteText());
      window.__lastSms = href;
      try { window.location.href = href; } catch (e) { try { window.open(href, "_system"); } catch (e2) {} }
    };
    $("shareCopy").onclick = async () => {
      try { await navigator.clipboard.writeText(inviteText()); toastMsg("Davet metni kopyalandı", "ok"); }
      catch (e) { toastMsg("Kopyalanamadı", "err"); }
    };
  }
  function openShare() {
    ensureShare();
    const txt = inviteText();
    $("sharePreview").textContent = txt;
    $("shareWa").href = "https://wa.me/?text=" + encodeURIComponent(txt);
    $("shareTg").href = "https://t.me/share/url?url=" + encodeURIComponent(INVITE_URL) + "&text=" + encodeURIComponent(txt);
    $("shareNative").classList.toggle("hidden", !(navigator.share));
    $("shareModal").classList.remove("hidden");
  }
  async function doNativeShare() {
    const txt = inviteText();
    try {
      await navigator.share({ title: "Metodis Smart Chat", text: txt, url: INVITE_URL });
      $("shareModal").classList.add("hidden");
    } catch (e) { $("shareModal").classList.remove("hidden"); }
  }
  window.P2PShare = { open: openShare, inviteText, inviteTextFor: inviteText };

  window.P2PInvite = { open, openShare, close, inviteText: () => inviteText(), parseVcf, normPhone, sha256Hex, INVITE_URL, INVITE_TEXT };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", injectButton);
  else injectButton();
})();
