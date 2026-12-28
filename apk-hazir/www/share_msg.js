/* ==========================================================
   Modül: Mesaj & medya kopyalama, içe/dışa iletme, kaydetme
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toastMsg = (m, k) => (typeof window.toast === "function" ? window.toast(m, k) : null);
  const last = () => JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}");
  let CUR = null;   // { msg, chatId }

  function ensure() {
    if ($("msgShareModal")) return;
    const m = document.createElement("div");
    m.id = "msgShareModal"; m.className = "modal hidden";
    m.innerHTML =
      '<div class="sheet glass narrow"><header class="sheet-head"><h2>Paylaş / İlet</h2>' +
      '<button class="icon-btn" id="msClose">✕</button></header><div class="sheet-body">' +
        '<div class="ms-preview" id="msPreview"></div>' +
        '<button class="btn ghost block" id="msCopy" style="margin-bottom:8px">📋 Kopyala</button>' +
        '<button class="btn primary block" id="msInside" style="margin-bottom:8px">👤 Uygulama İçi Kişi veya Gruba İlet</button>' +
        '<button class="btn ghost block" id="msOutside" style="margin-bottom:8px">📲 Başka Bir Mesajlaşma Uygulamasıyla Paylaş</button>' +
        '<button class="btn ghost block" id="msSave">💾 Yerel Dosya Olarak Kaydet</button>' +
        '<div id="msPickWrap" class="hidden"><div class="label-mini" style="margin-top:10px">Kime iletilsin?</div>' +
          '<ul class="pick-list" id="msPickList"></ul></div>' +
      '</div></div>';
    document.body.appendChild(m);
    $("msClose").onclick = () => m.classList.add("hidden");
    $("msCopy").onclick = doCopy;
    $("msInside").onclick = showPick;
    $("msOutside").onclick = doOutside;
    $("msSave").onclick = doSave;
  }
  function open(msg, chatId) {
    ensure(); CUR = { msg, chatId };
    const text = previewText(msg);
    $("msPreview").textContent = text.slice(0, 160);
    $("msPickWrap").classList.add("hidden");
    $("msgShareModal").classList.remove("hidden");
  }
  function previewText(msg) {
    if (!msg) return "";
    if (msg.type === "text") return msg.text || "";
    if (msg.type === "loc") return "📍 Canlı Konum — " + (msg.addr || "");
    return (msg.name || "Dosya");
  }
  async function doCopy() {
    const t = previewText(CUR && CUR.msg);
    try { await navigator.clipboard.writeText(t); toastMsg("Kopyalandı", "ok"); }
    catch (e) { toastMsg("Kopyalanamadı", "err"); }
  }
  function showPick() {
    const wrap = $("msPickWrap"), ul = $("msPickList");
    const contacts = JSON.parse(localStorage.getItem("p2p_contacts") || "{}");
    const groups = JSON.parse(localStorage.getItem("p2p_groups") || "{}");
    const rows = [];
    Object.keys(contacts).forEach(id => rows.push({ id, name: contacts[id].nick || id, group: false }));
    Object.keys(groups).forEach(gid => rows.push({ id: "g:" + gid, name: groups[gid].name || "Grup", group: true }));
    if (!rows.length) { ul.innerHTML = '<li class="empty-list">Kişi veya grup yok</li>'; }
    else ul.innerHTML = rows.map(r => '<li class="pick-row"><span class="nm">' + esc(r.name) + (r.group ? " 👥" : "") +
      '</span><button class="btn primary xs" data-fwd="' + esc(r.id) + '">İlet</button></li>').join("");
    ul.querySelectorAll("[data-fwd]").forEach(b => b.onclick = () => forwardTo(b.dataset.fwd));
    wrap.classList.remove("hidden");
  }
  async function forwardTo(cid) {
    const msg = CUR && CUR.msg; if (!msg) return;
    if (msg.type === "text" && window.__p2pForwardText) {
      window.__p2pForwardText(cid, msg.text || "");
      toastMsg("Mesaj iletildi", "ok");
      $("msgShareModal").classList.add("hidden");
      return;
    }
    // medya: blob'u al, dosya olarak gönder
    if (window.__p2pGetFileBlob && msg.fileId) {
      const blob = await window.__p2pGetFileBlob(msg.fileId);
      if (blob) {
        const file = new File([blob], msg.name || "dosya", { type: msg.mime || blob.type });
        if (window.__p2pSendFileTo) {
          const ok = await window.__p2pSendFileTo(cid, file);
          toastMsg(ok ? "Dosya iletildi" : "Alıcı çevrimdışı, yerel kaydedildi", ok ? "ok" : "err");
          $("msgShareModal").classList.add("hidden");
          return;
        }
      }
    }
    toastMsg("Bu öğe iletilemedi", "err");
  }
  async function doOutside() {
    const msg = CUR && CUR.msg; if (!msg) return;
    const text = previewText(msg);
    try {
      if (msg.fileId && navigator.canShare) {
        const blob = await window.__p2pGetFileBlob(msg.fileId);
        if (blob) {
          const f = new File([blob], msg.name || "dosya", { type: msg.mime || blob.type });
          if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: msg.name || "Dosya", text: text }); return; }
        }
      }
      if (navigator.share) { await navigator.share({ title: "Metodis Smart Chat", text: text }); return; }
    } catch (e) {}
    // fallback: uygulama seçenekleri
    $("msPreview").innerHTML = '<a class="share-btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text) + '">WhatsApp</a>' +
      '<a class="share-btn tg" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(location.origin) + '&text=' + encodeURIComponent(text) + '">Telegram</a>' +
      '<a class="share-btn sm" href="sms:?body=' + encodeURIComponent(text) + '">SMS</a>';
  }
  async function doSave() {
    const msg = CUR && CUR.msg; if (!msg) return;
    let blob, name;
    if (msg.type === "text") { blob = new Blob([msg.text || ""], { type: "text/plain" }); name = "mesaj.txt"; }
    else if (msg.fileId && window.__p2pGetFileBlob) {
      blob = await window.__p2pGetFileBlob(msg.fileId); name = msg.name || "dosya";
    }
    if (!blob) return toastMsg("Kaydedilecek içerik yok", "err");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1200);
    toastMsg("Cihaza kaydedildi: " + name, "ok");
  }
  window.P2PMsgShare = { open, doCopy, doSave, forwardTo, previewText };
})();
