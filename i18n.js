/* TR / EN / RU sözlükleri */
(function () {
  const dict = {
    tr: {
      profileTitle: "Profil oluştur", nickLabel: "Takma ad (Nick)", save: "Kaydet",
      myCode: "Kodum / QR", settings: "Ayarlar", copy: "Kopyala", yourId: "ID",
      connectTitle: "Bağlantı isteği gönder", targetPh: "Kullanıcı ID girin",
      send: "Gönder", scanQr: "QR Kod Okut", contacts: "Kişilerim / Bağlı Cihazlar",
      requests: "Bekleyen İstekler", selectContact: "Sohbet için bir kişi seçin.",
      removeContact: "Kişiyi Sil", block: "Engelle (Blokla)", unblock: "Engeli Kaldır",
      dropHint: "Dosyaları buraya sürükleyin veya Ctrl+V ile ekran görüntüsü yapıştırın",
      msgPh: "Mesaj yazın...", attachFile: "Dosya ekle", recordAudio: "🎤 Ses kaydı",
      stopRecord: "⏹ Durdur", blockedList: "Engellenenler", editNick: "Takma adı düzenle",
      close: "Kapat", incomingTitle: "Bağlantı isteği", accept: "Kabul Et", reject: "Reddet",
      online: "Çevrimiçi", offline: "Çevrimdışı", transferring: "Aktarılıyor", downloadBtn: "İndir",
      textCopy: "Kopyala", copied: "Kopyalandı", reqSent: "Bağlantı isteği gönderildi.",
      reqRecv: "Bağlantı isteği geldi:", accepted: "Bağlantı kabul edildi.", rejectedMsg: "İstek reddedildi.",
      notFound: "Kullanıcı bulunamadı.", selfErr: "Kendinize istek gönderemezsiniz.",
      alreadyContact: "Bu kişi zaten listenizde.", blockedErr: "Bu kullanıcı engellenmiş.",
      blockedByOther: "Bu kullanıcıya veri gönderilemez (engellenmiş).",
      removed: "Kişi silindi.", blocked: "Kullanıcı engellendi.", unblocked: "Engel kaldırıldı.",
      sentOk: "Gönderildi.", recvOk: "Dosya alındı:", noPeer: "Kişi çevrimdışı.",
      recStart: "Kayıt başladı.", recErr: "Mikrofon erişimi reddedildi.", camErr: "Kamera erişimi reddedildi.",
      scanOk: "QR okundu.", scanNone: "QR bulunamadı.", pasteOk: "Ekran görüntüsü yapıştırıldı.",
      err: "Hata", nickSaved: "Profil kaydedildi.", nickErr: "Lütfen bir takma ad girin.",
      connErr: "Bağlantı kurulamadı (ağ/TURN kontrol edin).", noRequests: "Bekleyen istek yok",
      noContacts: "Henüz kişi yok", unknown: "Bilinmeyen", reqFromNick: "Gönderen", none: "—"
    },
    en: {
      profileTitle: "Create profile", nickLabel: "Nickname", save: "Save",
      myCode: "My code / QR", settings: "Settings", copy: "Copy", yourId: "ID",
      connectTitle: "Send connection request", targetPh: "Enter user ID",
      send: "Send", scanQr: "Scan QR Code", contacts: "My contacts / Connected devices",
      requests: "Pending requests", selectContact: "Select a contact to chat.",
      removeContact: "Delete contact", block: "Block", unblock: "Unblock",
      dropHint: "Drag files here or paste a screenshot with Ctrl+V",
      msgPh: "Type a message...", attachFile: "Attach file", recordAudio: "🎤 Record audio",
      stopRecord: "⏹ Stop", blockedList: "Blocked users", editNick: "Edit nickname",
      close: "Close", incomingTitle: "Connection request", accept: "Accept", reject: "Reject",
      online: "Online", offline: "Offline", transferring: "Transferring", downloadBtn: "Download",
      textCopy: "Copy", copied: "Copied", reqSent: "Connection request sent.",
      reqRecv: "Connection request from:", accepted: "Connection accepted.", rejectedMsg: "Request rejected.",
      notFound: "User not found.", selfErr: "You cannot send a request to yourself.",
      alreadyContact: "This person is already in your list.", blockedErr: "This user is blocked.",
      blockedByOther: "Cannot send data to this user (blocked).",
      removed: "Contact deleted.", blocked: "User blocked.", unblocked: "Unblocked.",
      sentOk: "Sent.", recvOk: "File received:", noPeer: "Contact is offline.",
      recStart: "Recording started.", recErr: "Microphone access denied.", camErr: "Camera access denied.",
      scanOk: "QR scanned.", scanNone: "No QR found.", pasteOk: "Screenshot pasted.",
      err: "Error", nickSaved: "Profile saved.", nickErr: "Please enter a nickname.",
      connErr: "Connection failed (check network/TURN).", noRequests: "No pending requests",
      noContacts: "No contacts yet", unknown: "Unknown", reqFromNick: "From", none: "—"
    },
    ru: {
      profileTitle: "Создать профиль", nickLabel: "Никнейм", save: "Сохранить",
      myCode: "Мой код / QR", settings: "Настройки", copy: "Копировать", yourId: "ID",
      connectTitle: "Отправить запрос на связь", targetPh: "Введите ID пользователя",
      send: "Отправить", scanQr: "Сканировать QR", contacts: "Мои контакты / Устройства",
      requests: "Ожидающие запросы", selectContact: "Выберите контакт для чата.",
      removeContact: "Удалить контакт", block: "Заблокировать", unblock: "Разблокировать",
      dropHint: "Перетащите файлы сюда или вставьте скриншот через Ctrl+V",
      msgPh: "Введите сообщение...", attachFile: "Прикрепить файл", recordAudio: "🎤 Запись аудио",
      stopRecord: "⏹ Стоп", blockedList: "Заблокированные", editNick: "Изменить никнейм",
      close: "Закрыть", incomingTitle: "Запрос на связь", accept: "Принять", reject: "Отклонить",
      online: "В сети", offline: "Не в сети", transferring: "Передача", downloadBtn: "Скачать",
      textCopy: "Копировать", copied: "Скопировано", reqSent: "Запрос на связь отправлен.",
      reqRecv: "Запрос на связь от:", accepted: "Связь установлена.", rejectedMsg: "Запрос отклонён.",
      notFound: "Пользователь не найден.", selfErr: "Нельзя отправить запрос самому себе.",
      alreadyContact: "Этот контакт уже в списке.", blockedErr: "Этот пользователь заблокирован.",
      blockedByOther: "Нельзя отправить данные этому пользователю (заблокирован).",
      removed: "Контакт удалён.", blocked: "Пользователь заблокирован.", unblocked: "Блокировка снята.",
      sentOk: "Отправлено.", recvOk: "Файл получен:", noPeer: "Контакт не в сети.",
      recStart: "Запись начата.", recErr: "Доступ к микрофону запрещён.", camErr: "Доступ к камере запрещён.",
      scanOk: "QR считан.", scanNone: "QR не найден.", pasteOk: "Скриншот вставлен.",
      err: "Ошибка", nickSaved: "Профиль сохранён.", nickErr: "Введите никнейм.",
      connErr: "Не удалось подключиться (проверьте сеть/TURN).", noRequests: "Нет ожидающих запросов",
      noContacts: "Контактов пока нет", unknown: "Неизвестно", reqFromNick: "От", none: "—"
    },

    de: {
      profileTitle: "Profil erstellen", nickLabel: "Nickname", save: "Speichern",
      myCode: "Mein Code / QR", settings: "Einstellungen", copy: "Kopieren", yourId: "ID",
      connectTitle: "Verbindungsanfrage senden", targetPh: "Benutzer-ID eingeben",
      send: "Senden", scanQr: "QR-Code scannen", contacts: "Meine Kontakte / Geräte",
      requests: "Offene Anfragen", selectContact: "Wählen Sie einen Kontakt zum Chatten.",
      removeContact: "Kontakt löschen", block: "Blockieren", unblock: "Entsperren",
      dropHint: "Dateien hierher ziehen oder Screenshot mit Strg+V einfügen",
      msgPh: "Nachricht schreiben...", attachFile: "Datei anhängen", recordAudio: "🎤 Sprachaufnahme",
      stopRecord: "⏹ Stopp", blockedList: "Blockierte", editNick: "Nickname bearbeiten",
      close: "Schließen", incomingTitle: "Verbindungsanfrage", accept: "Annehmen", reject: "Ablehnen",
      online: "Online", offline: "Offline", transferring: "Übertragung", downloadBtn: "Herunterladen",
      textCopy: "Kopieren", copied: "Kopiert", reqSent: "Verbindungsanfrage gesendet.",
      reqRecv: "Verbindungsanfrage von:", accepted: "Verbindung angenommen.", rejectedMsg: "Anfrage abgelehnt.",
      notFound: "Benutzer nicht gefunden.", selfErr: "Sie können sich selbst keine Anfrage senden.",
      alreadyContact: "Diese Person ist bereits in Ihrer Liste.", blockedErr: "Dieser Benutzer ist blockiert.",
      blockedByOther: "Daten können nicht an diesen Benutzer gesendet werden (blockiert).",
      removed: "Kontakt gelöscht.", blocked: "Benutzer blockiert.", unblocked: "Blockierung aufgehoben.",
      sentOk: "Gesendet.", recvOk: "Datei erhalten:", noPeer: "Kontakt ist offline.",
      recStart: "Aufnahme gestartet.", recErr: "Mikrofonzugriff verweigert.", camErr: "Kamerazugriff verweigert.",
      scanOk: "QR gescannt.", scanNone: "Kein QR gefunden.", pasteOk: "Screenshot eingefügt.",
      err: "Fehler", nickSaved: "Profil gespeichert.", nickErr: "Bitte geben Sie einen Nicknamen ein.",
      connErr: "Verbindung fehlgeschlagen (Netzwerk/TURN prüfen).", noRequests: "Keine offenen Anfragen",
      noContacts: "Noch keine Kontakte", unknown: "Unbekannt", reqFromNick: "Von", none: "—",
      phoneLabel: "Telefonnummer (optional)", phoneHint: "Ihre Nummer wird mit niemandem geteilt.", start: "Loslegen"
    },

    zh: {
      profileTitle: "创建个人资料", nickLabel: "昵称", save: "保存",
      myCode: "我的代码 / 二维码", settings: "设置", copy: "复制", yourId: "ID",
      connectTitle: "发送连接请求", targetPh: "输入用户 ID",
      send: "发送", scanQr: "扫描二维码", contacts: "我的联系人 / 已连接设备",
      requests: "待处理请求", selectContact: "请选择联系人开始聊天。",
      removeContact: "删除联系人", block: "屏蔽", unblock: "取消屏蔽",
      dropHint: "将文件拖到此处，或用 Ctrl+V 粘贴截图",
      msgPh: "输入消息...", attachFile: "添加文件", recordAudio: "🎤 语音录制",
      stopRecord: "⏹ 停止", blockedList: "已屏蔽", editNick: "编辑昵称",
      close: "关闭", incomingTitle: "连接请求", accept: "接受", reject: "拒绝",
      online: "在线", offline: "离线", transferring: "传输中", downloadBtn: "下载",
      textCopy: "复制", copied: "已复制", reqSent: "连接请求已发送。",
      reqRecv: "收到连接请求：", accepted: "连接已建立。", rejectedMsg: "请求已拒绝。",
      notFound: "未找到用户。", selfErr: "不能向自己发送请求。",
      alreadyContact: "该联系人已在列表中。", blockedErr: "该用户已被屏蔽。",
      blockedByOther: "无法向该用户发送数据（已被屏蔽）。",
      removed: "联系人已删除。", blocked: "用户已屏蔽。", unblocked: "已取消屏蔽。",
      sentOk: "已发送。", recvOk: "文件已接收：", noPeer: "联系人不在线。",
      recStart: "开始录制。", recErr: "麦克风访问被拒绝。", camErr: "摄像头访问被拒绝。",
      scanOk: "二维码已识别。", scanNone: "未找到二维码。", pasteOk: "截图已粘贴。",
      err: "错误", nickSaved: "资料已保存。", nickErr: "请输入昵称。",
      connErr: "无法连接（请检查网络/TURN）。", noRequests: "没有待处理请求",
      noContacts: "暂无联系人", unknown: "未知", reqFromNick: "来自", none: "—",
      phoneLabel: "电话号码（可选）", phoneHint: "您的号码不会与任何人共享。", start: "开始"
    }
  };
  let lang = localStorage.getItem("p2p_lang") || null;
  function t(key) {
    const d = dict[lang] || dict.tr;
    return d[key] !== undefined ? d[key] : (dict.tr[key] || key);
  }
  function applyI18n(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    scope.querySelectorAll("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    document.documentElement.lang = lang || "tr";
  }
  function setLang(l) {
    if (!dict[l]) return;
    lang = l; localStorage.setItem("p2p_lang", l);
    applyI18n();
    const sel = document.getElementById("langSelect"); if (sel) sel.value = l;
    try { if (window.P2PCloud && typeof window.P2PCloud.setLang === "function") window.P2PCloud.setLang(l); } catch (e) {}
    document.dispatchEvent(new CustomEvent("langchange", { detail: l }));
  }
  window.I18N = { t, setLang, applyI18n, getLang: () => lang, hasLang: () => !!lang, dict };

  /* ---- DOM çeviri katmanı: seçili dil neyse arayüzdeki Türkçe metinler o dile çevrilir ---- */
  const UI_MAP = () => (window.P2P_UI || {});
  const origTxt = new WeakMap();
  const origAttr = new WeakMap();
  const LIVE_LANGS = { en: 1, ru: 1, de: 1, zh: 1 };
  const CACHE_KEY = "p2p_ui_live_v1";
  let liveCache = {};
  try { liveCache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") || {}; } catch (e) { liveCache = {}; }
  let liveSaveT = null;
  function liveSave() {
    if (liveSaveT) return;
    liveSaveT = setTimeout(function () {
      liveSaveT = null;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(liveCache)); } catch (e) {}
    }, 800);
  }
  function cached(lang, s) {
    const m = liveCache[lang];
    return m && m[s] !== undefined ? m[s] : null;
  }
  const liveQ = [], liveAsked = {};
  let liveBusy = 0, liveTimer = null, trAllT = null;
  function liveEligible(s) {
    if (!s || s.length < 2 || s.length > 110) return false;
    if (/https?:\/\//i.test(s)) return false;
    if (!/[\u00C0-\u024F\u0400-\u04FF\u4E00-\u9FFF A-Za-z]/.test(s)) return false;
    if (/^[\d\s.,:;!?()\[\]%+\-\/|•·]+$/.test(s)) return false;
    return true;
  }
  function liveAsk(cur, s) {
    if (!LIVE_LANGS[cur] || !liveEligible(s)) return;
    const k = cur + "\u0001" + s;
    if (liveAsked[k] || cached(cur, s)) return;
    liveAsked[k] = 1;
    liveQ.push({ lang: cur, s: s });
    if (!liveTimer) liveTimer = setTimeout(livePump, 120);
  }
  function liveGoogle(it) {
    const u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=tr&tl=" + it.lang + "&dt=t&q=" + encodeURIComponent(it.s);
    return fetch(u).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      let out = "";
      if (Array.isArray(j) && Array.isArray(j[0])) j[0].forEach(function (p) { if (p && p[0]) out += p[0]; });
      return (out || "").trim();
    });
  }
  function liveFn(it) {
    const cfg = window.P2P_CONFIG || {};
    if (!cfg.url || window.__p2pUiFnOk === false) return null;
    return fetch(String(cfg.url).replace(/\/+$/, "") + "/functions/v1/tr", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": cfg.anonKey || "", "Authorization": "Bearer " + (cfg.anonKey || "") },
      body: JSON.stringify({ q: it.s, to: it.lang, from: "tr" })
    }).then(function (r) { if (!r.ok) throw new Error("fn"); return r.json(); }).then(function (j) {
      const x = j && j.results && j.results[0];
      if (x && x.text) return String(x.text).trim();
      throw new Error("fn");
    }).catch(function () { window.__p2pUiFnOk = false; return liveGoogle(it); });
  }
  function liveOne(it) {
    const f = liveFn(it);
    return (f || liveGoogle(it)).catch(function () { return ""; });
  }
  function livePump() {
    liveTimer = null;
    while (liveBusy < 4 && liveQ.length) {
      const it = liveQ.shift();
      if (!LIVE_LANGS[it.lang] || cached(it.lang, it.s)) continue;
      liveBusy++;
      liveOne(it).then(function (out) {
        if (out && out !== it.s) {
          (liveCache[it.lang] = liveCache[it.lang] || {})[it.s] = out;
          liveSave();
          scheduleTrAll();
        }
      }).catch(function () {}).then(function () {
        liveBusy--;
        if (liveQ.length && !liveTimer) liveTimer = setTimeout(livePump, 80);
      });
    }
  }
  function scheduleTrAll() {
    if (trAllT) return;
    trAllT = setTimeout(function () { trAllT = null; trAll(); }, 300);
  }
  function uiSay(s) {
    const cur = lang || "tr";
    if (cur === "tr") return null;
    const e = UI_MAP()[s];
    if (e && e[cur]) return e[cur];
    const c = cached(cur, s);
    if (c) return c;
    liveAsk(cur, s);
    return null;
  }
  const PROTECT_SEL = "#messages,.chat-item,.call-chat-list,.pick-list,#contactMatchList,#groupMemberList,#blockedList,#schedListBody,#infoBody,#chatName,#meName,#meSlogan,#chatSub,#callTitle,#incName,#reqName,#toasts,#trFlow,#trFlowCall,.tr-flow,.tr-flow-call,#grpStage,.video-grid,.call-info";
  function protectedNode(n) {
    let el = n && n.nodeType === 1 ? n : (n && n.parentElement);
    while (el && el.nodeType === 1 && el !== document.documentElement) {
      if (el.matches && el.matches(PROTECT_SEL)) return true;
      el = el.parentElement;
    }
    return false;
  }
  function trTextNode(n) {
    const p = n.parentElement; if (!p) return;
    const tag = p.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || tag === "NOSCRIPT") return;
    if (protectedNode(p)) return;
    let o = origTxt.get(n);
    const cur = n.nodeValue;
    if (o === undefined) { o = cur; origTxt.set(n, o); }
    else if (cur !== o) {
      const k0 = o.trim(); const v0 = uiSay(k0);
      const w0 = v0 ? (o.match(/^\s*/)[0] + v0 + o.match(/\s*$/)[0]) : o;
      if (cur !== w0) { o = cur; origTxt.set(n, o); }
    }
    const key = o.trim(); if (!key) return;
    const v = uiSay(key);
    const want = v ? (o.match(/^\s*/)[0] + v + o.match(/\s*$/)[0]) : o;
    if (n.nodeValue !== want) n.nodeValue = want;
  }
  function trAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    if (protectedNode(el)) return;
    ["placeholder", "title", "aria-label"].forEach(function (a) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v === null) return;
      let m = origAttr.get(el); if (!m) { m = {}; origAttr.set(el, m); }
      if (m[a] === undefined) m[a] = v;
      else if (m[a] !== v) { const prev = uiSay(m[a].trim()); if (!prev || v !== prev) m[a] = v; }
      const cur = lang || "tr";
      const tr = cur === "tr" ? null : uiSay(m[a].trim());
      const want = tr || m[a];
      if (v !== want) el.setAttribute(a, want);
    });
  }
  function trTree(root) {
    const r = root || document.body; if (!r) return;
    if (r.nodeType === 3) { if (!protectedNode(r)) trTextNode(r); return; }
    if (!r.querySelectorAll) return;
    if (protectedNode(r)) return;
    if (r.nodeType === 1) trAttrs(r);
    try {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          if (n.nodeType === 1) {
            if (n.matches && n.matches(PROTECT_SEL)) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_SKIP;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      let n; while ((n = w.nextNode())) trTextNode(n);
    } catch (e) {}
    r.querySelectorAll("[placeholder],[title],[aria-label]").forEach(trAttrs);
  }
  let trTimer = null, trQueue = [];
  function trSoon(nodes) {
    nodes.forEach(function (n) { if (n) trQueue.push(n); });
    if (trTimer) return;
    trTimer = setTimeout(function () {
      trTimer = null; const q = trQueue.splice(0);
      try { q.forEach(function (n) { if (n.isConnected) trTree(n); }); } catch (e) {}
    }, 60);
  }
  function trAll() { try { trTree(document.body); } catch (e) {} }
  try {
    const mo = new MutationObserver(function (muts) {
      const add = [];
      muts.forEach(function (m) {
        if (m.type === "childList") m.addedNodes.forEach(function (n) { if (n.nodeType === 1 || n.nodeType === 3) add.push(n); });
        else if (m.type === "characterData" && m.target) add.push(m.target);
        else if (m.type === "attributes" && m.target && m.target.nodeType === 1) add.push(m.target);
      });
      if (add.length) trSoon(add);
    });
    const basla = function () {
      mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
      trAll();
    };
    if (document.body) basla(); else document.addEventListener("DOMContentLoaded", basla);
  } catch (e) {}
  const _setLang0 = window.I18N.setLang;
  window.I18N.setLang = function (l) { _setLang0(l); trAll(); };
  document.addEventListener("langchange", function () { setTimeout(trAll, 30); });
  window.I18N.trTree = trTree; window.I18N.trAll = trAll; window.I18N.uiSay = uiSay;

})();
