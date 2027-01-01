// t-report-v3-chatmenubtn

// t-disable-location: location sharing/UI removed
window.__P2P_DISABLE_LOCATION__ = true;


/* ses kaydı: dusuk bit hizli (Opus ~24 kbps) sıkıştırma; desteklenmezse varsayılan */
window.__mkRec = window.__mkRec || function (stream) {
  try {
    var t = (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) ? "audio/webm;codecs=opus" : "";
    return t ? new MediaRecorder(stream, { mimeType: t, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
  } catch (e) { return new MediaRecorder(stream); }
};

/* ============================================================
   P2P Smart Chat — PeerJS / WebRTC çok kullanıcılı istemci
   (WhatsApp Web sadeliği + Zoom toplantı odası + akıllı mesajlar)
   ============================================================ */
(function () {
  "use strict";

  
// t-relay-v1-realtime-debounce
let _p2pRelayLastRealtimeAt = 0;
function _p2pRelayMarkRealtime(){ _p2pRelayLastRealtimeAt = Date.now(); }
function _p2pRelayRecentlyRealtime(ms=1500){ return (Date.now() - _p2pRelayLastRealtimeAt) < ms; }

/* ---------------- sabitler ---------------- */
  const CHUNK = 64 * 1024;
  const PREFIX = "p2ptransfer-v1-";
  /* --- cihaz kimliği: aynı hesap birden çok cihazda açılabilsin diye --- */
  const DEV = (function () {
    try {
      let d = localStorage.getItem("p2p_device_key");
      if (!d || !/^d[a-z0-9]{5,12}$/.test(d)) {
        d = "d" + Math.random().toString(36).slice(2, 8);
        localStorage.setItem("p2p_device_key", d);
      }
      return d;
    } catch (e) { return "d" + Math.random().toString(36).slice(2, 8); }
  })();
  let DEVKEY = DEV;
  window.__p2pDeviceKey = DEV;
  const ICE = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
      // farklı şehir/NAT için TURN ekleyin:
      // { urls: "turn:turn.sunucunuz.com:3478", username: "u", credential: "p" }
    ]
  };
  const IDCHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  /* ---------------- kısayol / yardımcı ---------------- */
  const $ = id => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtSize = n => !n ? "0 B" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB"
    : n < 1073741824 ? (n / 1048576).toFixed(1) + " MB" : (n / 1073741824).toFixed(2) + " GB";
  const pad2 = n => String(n).padStart(2, "0");
  const hhmm = ts => { const d = new Date(ts); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); };
  const dayLabel = ts => {
    const d = new Date(ts), n = new Date();
    const sameDay = d.toDateString() === n.toDateString();
    if (sameDay) return hhmm(ts);
    const y = new Date(n.getTime() - 864e5);
    if (d.toDateString() === y.toDateString()) return "Dün";
    return pad2(d.getDate()) + "." + pad2(d.getMonth() + 1) + "." + String(d.getFullYear()).slice(2);
  };
  const fmtDT = ts => {
    const d = new Date(ts);
    return pad2(d.getDate()) + "." + pad2(d.getMonth() + 1) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  };

  /* ---------------- ek dil sözlüğü (TR/EN/RU) ---------------- */
  const EXTRA = {
    start: ["Başla", "Start", "Начать"],
    myQr: ["QR Kodum", "My QR", "Мой QR"],
    searchPh: ["Sohbetlerde ara", "Search chats", "Поиск чатов"],
    emptyHint: ["Uçtan uca, sunucusuz mesajlaşma. Bir sohbet seçin ya da yeni bir kişi ekleyin.",
      "Serverless peer-to-peer messaging. Pick a chat or add a new contact.",
      "Прямой обмен без сервера. Выберите чат или добавьте контакт."],
    phoneLabel: ["Telefon numarası", "Phone number", "Номер телефона"],
    phoneHint: ["Numaranız kimseyle paylaşılmaz; yalnızca QR kodunuz ve kimliğiniz üretilir.",
      "Your number is never shared; only your QR code and identity are derived from it.",
      "Номер не передаётся никому — из него создаётся только QR и ваш ID."],
    sloganLabel: ["Durum yazısı / Slogan", "Status / Slogan", "Статус / Слоган"],
    statusLabel: ["Anlık durum", "Live status", "Текущий статус"],
    themeLabel: ["Tema", "Theme", "Тема"],
    liveLoc: ["Canlı Konumumu Paylaş", "Share my live location", "Делиться геопозицией"],
    liveLocHint: ["Konumunuz 15–20 saniyede bir ekli kişilerle güncellenir.",
      "Your location updates every 15–20 seconds for your contacts.",
      "Ваше местоположение обновляется каждые 15–20 секунд."],
    soundMsg: ["Mesaj Alma Sesi", "Message sound", "Звук сообщения"],
    soundCall: ["Sesli Arama Zil Sesi", "Voice call ringtone", "Рингтон звонка"],
    soundVideo: ["Görüntülü Arama Zil Sesi", "Video call ringtone", "Рингтон видеозвонка"],
    addContact: ["Yeni Kişi Ekle", "Add contact", "Добавить контакт"],
    newGroup: ["Yeni Grup Kur", "New group", "Новая группа"],
    online: ["çevrimiçi", "online", "в сети"],
    offline: ["çevrimdışı", "offline", "не в сети"],
    sOnline: ["Müsait", "Available", "Доступен"],
    sBusy: ["Yoğun", "Busy", "Занят"],
    sOccupied: ["Meşgul", "Occupied", "Не отвлекать"],
    sDnd: ["Rahatsız Etmeyin", "Do not disturb", "Не беспокоить"],
    sent: ["Gönderildi", "Sent", "Отправлено"],
    pending: ["Bağlantı bekleniyor", "Waiting for peer", "Ожидание"],
    recvFile: ["Dosya alındı", "File received", "Файл получен"],
    sendFail: ["Kişi çevrimdışı — mesaj iletilemedi", "Contact offline — not delivered", "Контакт не в сети"],
    downloading: ["Hazırlanıyor…", "Preparing…", "Подготовка…"],
    reqSent: ["Bağlantı isteği gönderildi", "Connection request sent", "Запрос отправлен"],
    accepted: ["Bağlantı kabul edildi", "Connection accepted", "Связь установлена"],
    rejected: ["İstek reddedildi", "Request rejected", "Запрос отклонён"],
    notFound: ["Kullanıcı bulunamadı", "User not found", "Пользователь не найден"],
    already: ["Bu kişi zaten listenizde", "Already in your contacts", "Уже в контактах"],
    selfErr: ["Kendinize istek gönderemezsiniz", "You cannot add yourself", "Нельзя добавить себя"],
    onlineOnly: ["Kişi çevrimiçi değil", "Contact is offline", "Контакт не в сети"],
    noChats: ["Henüz sohbet yok.<br>＋ ile yeni kişi ekleyin.", "No chats yet.<br>Add someone with ＋.", "Пока нет чатов.<br>Добавьте контакт через ＋."],
    grpCreated: ["Grup oluşturuldu", "Group created", "Группа создана"],
    grpMin: ["En az 2 kişi seçin", "Pick at least 2 people", "Выберите минимум 2 человек"],
    pinSaved: ["PIN kaydedildi", "PIN saved", "PIN сохранён"],
    pinBad: ["PIN 4 haneli olmalı", "PIN must be 4 digits", "PIN должен быть 4 цифры"],
    pinWrong: ["Hatalı PIN", "Wrong PIN", "Неверный PIN"],
    locOn: ["Konum paylaşımı açık", "Location sharing on", "Геопозиция включена"],
    locOff: ["Konum paylaşımı kapalı", "Location sharing off", "Геопозиция выключена"],
    locDenied: ["Konum izni verilmedi", "Location permission denied", "Доступ к геопозиции запрещён"],
    locConfirm: ["Anlık konumunuzu ekli kişilerle paylaşmak istediğinize emin misiniz? Konumunuz her 15–20 saniyede bir güncellenecektir.",
      "Do you want to share your live location with your contacts? It will update every 15–20 seconds.",
      "Делиться геопозицией с контактами? Обновление каждые 15–20 секунд."],
    schedOk: ["Mesaj zamanlandı", "Message scheduled", "Сообщение запланировано"],
    schedNone: ["Zamanlanmış mesaj yok", "No scheduled messages", "Нет запланированных"],
    schedFired: ["Zamanlanmış mesaj gönderildi", "Scheduled message sent", "Запланировано отправлено"],
    callIn: ["Gelen arama", "Incoming call", "Входящий звонок"],
    calling: ["Aranıyor…", "Calling…", "Вызов…"],
    callEnd: ["Görüşme sonlandı", "Call ended", "Звонок завершён"],
    busy: ["Meşgul", "Busy", "Занято"],
    camDenied: ["Kamera/mikrofon izni verilmedi", "Camera/mic denied", "Нет доступа к камере/микрофону"],
    micOff: ["Mikrofon kapalı", "Mic off", "Микрофон выключен"],
    shareOn: ["Ekran paylaşımı açık", "Screen sharing on", "Демонстрация экрана"],
    shareOff: ["Ekran paylaşımı kapalı", "Screen sharing off", "Демонстрация остановлена"],
    recStart: ["Kayıt başladı", "Recording started", "Запись началась"],
    recDenied: ["Mikrofon erişimi reddedildi", "Microphone denied", "Нет доступа к микрофону"],
    camErr: ["Kamera erişimi reddedildi", "Camera denied", "Нет доступа к камере"],
    scanOk: ["QR okundu", "QR scanned", "QR считан"],
    scanNone: ["QR bulunamadı", "No QR found", "QR не найден"],
    copied: ["Kopyalandı", "Copied", "Скопировано"],
    removed: ["Listeden silindi", "Removed", "Удалено"],
    blocked: ["Engellendi", "Blocked", "Заблокирован"],
    unblock: ["Engeli kaldır", "Unblock", "Разблокировать"],
    cleared: ["Sohbet temizlendi", "Chat cleared", "Чат очищен"],
    wipe: ["Tüm veriler silinecek. Emin misiniz?", "All data will be deleted. Are you sure?", "Все данные будут удалены. Продолжить?"],
    pinLabel: ["PIN girerek kilidi açın", "Enter PIN to unlock", "Введите PIN"],
    noName: ["Adsız", "No name", "Без имени"],
    typeMsg: ["Mesaj yazın…", "Type a message…", "Введите сообщение…"],
    timeBad: ["Geçmiş bir zaman seçtiniz", "Pick a future time", "Выберите будущее время"],
    dndOn: ["Rahatsız Etmeyin modu açık", "Do not disturb is on", "Режим «не беспокоить»"],
    leave: ["Gruptan ayrıl", "Leave group", "Покинуть группу"],
    addMember: ["Üye ekle", "Add member", "Добавить участника"],
    mapOpen: ["Haritada göster", "Show map", "Показать карту"],
    gmap: ["Google Haritalar", "Google Maps", "Google Карты"],
    ymap: ["Yandex Haritalar", "Yandex Maps", "Яндекс Карты"],
    locNone: ["Konum paylaşmıyor", "Not sharing location", "Не делится геопозицией"],
    files: ["Belgeler", "Documents", "Документы"],
    images: ["Görseller", "Images", "Изображения"],
    audioT: ["Ses Kayıtları", "Voice", "Аудио"],
    members: ["Üyeler", "Members", "Участники"],
    qrNeed: ["QR için telefon numaranızı girin", "Enter a phone number to get your QR", "Введите номер для QR"]
  };
  try {
    Object.keys(EXTRA).forEach(k => {
      I18N.dict.tr[k] = EXTRA[k][0];
      I18N.dict.en[k] = EXTRA[k][1];
      I18N.dict.ru[k] = EXTRA[k][2] || EXTRA[k][1];
    });
  } catch (e) {}
  const T = k => {
    const lang = (window.I18N && I18N.getLang()) || "tr";
    const d = I18N.dict;
    return (d[lang] && d[lang][k]) || (d.en && d.en[k]) || (d.tr && d.tr[k]) || k;
  };
  /* eksik anahtarlarda mevcut metni koruyan applyI18n */
  if (window.I18N) {
    I18N.applyI18n = function (root) {
      const scope = root || document;
      $$("[data-i18n]", scope).forEach(el => { const v = T(el.dataset.i18n); if (v && v !== el.dataset.i18n) el.textContent = v; });
      $$("[data-i18n-ph]", scope).forEach(el => { const v = T(el.dataset.i18nPh); if (v && v !== el.dataset.i18nPh) el.placeholder = v; });
      $$("[data-i18n-title]", scope).forEach(el => { const v = T(el.dataset.i18nTitle); if (v && v !== el.dataset.i18nTitle) el.title = v; });
      document.documentElement.lang = I18N.getLang() || "tr";
    };
  }

  /* ---------------- durum ---------------- */
  let P = load("p2p_profile_v2", null);              // {id,nick,avatar,slogan,status,phone,shareLoc,pin,autoLock,sounds,theme}
  if (!P && load("p2p_profile_v1", null)) {
    const old = load("p2p_profile_v1", {});
    P = { id: old.id, nick: old.nick, avatar: "", slogan: "", status: "available", phone: "",
      shareLoc: false, pin: "", autoLock: false, sounds: { msg: "crystal", call: "corporate", video: "meeting" } };
    save("p2p_profile_v2", P);
  }
  /* telefon numarasi phone_verify.js tarafindan kaydedilince bellekteki P'yi de guncelle */
  window.addEventListener("p2p-phone-set", function (ev) {
    try {
      const ph = (ev && ev.detail && ev.detail.phone) || "";
      if (!ph || !P) return;
      P.phone = ph;
      save("p2p_profile_v2", P);
      const pe = $("profPhone");
      if (pe) { pe.value = ph; if (window.__p2pAdminRole) { pe.readOnly = false; pe.removeAttribute("readonly"); } else { pe.readOnly = true; pe.setAttribute("readonly", "readonly"); } }
      paintProfileUI();
    } catch (e) {}
  });
  let contacts = load("p2p_contacts", {});

// __P2P_name_resolver_v1
// Local rehber adı (contacts[id].nick) asla buluttan overwrite edilmesin.
// Buluttan gelen profil adı/nick ikinci satır için contacts[id].pname alanına yazılır.
function __setProfileName(cid, pname){
  try{
    if(!cid || !pname) return;
    if(!contacts[cid]) contacts[cid] = { id: cid };
    var v = String(pname||"").trim();
    if(!v) return;
    contacts[cid].pname = v;
    try { save("p2p_contacts", contacts); } catch(e) {}
  }catch(e){}
}
function __displayName(cid){
  try{
    var c = contacts[cid] || {};
    var title = (c.nick && String(c.nick).trim()) ? String(c.nick).trim() : (c.pname && String(c.pname).trim()) ? String(c.pname).trim() : cid;
    var sub = (c.pname && String(c.pname).trim()) ? String(c.pname).trim() : "";
    if(sub && sub === title) sub = "";
    return { title: title, sub: sub };
  }catch(e){ return { title: cid, sub: "" }; }
}


// === t-block-v1-helpers ===
async function blockStateWith(id){
  try{
    if (!window.P2PCloud || !P2PCloud.blockState) return { iBlock:false, theyBlock:false };
    return await P2PCloud.blockState(id);
  }catch(e){ return { iBlock:false, theyBlock:false }; }
}
function toastBlocked(msg){
  try{ if (typeof toast === 'function') toast(msg || 'Engellendi', 'err'); else alert(msg || 'Engellendi'); }
  catch(e){}
}
async function ensureNotBlocked(id, ctx){
  var st = await blockStateWith(id);
  if (st && (st.i_block || st.theyBlock || st.they_block)){
    var tb = !!(st.theyBlock || st.they_block);
    if (ctx === 'call') toastBlocked(st.iBlock || st.i_block ? 'Bu kişiyi engellediniz. Arama yapılamaz.' : 'Bu kişi sizi engelledi. Arama yapılamaz.');
    else toastBlocked(st.iBlock || st.i_block ? 'Bu kişiyi engellediniz. Mesaj gönderilemez.' : 'Bu kişi sizi engelledi. Mesaj gönderilemez.');
    return false;
  }
  return true;
}
// === /t-block-v1-helpers ===

  let groups = load("p2p_groups", {});
  window.__p2pReloadGroups = function () { try { var g = load("p2p_groups", {}) || {}; Object.keys(groups).forEach(function (k) { if (!g[k]) delete groups[k]; }); Object.keys(g).forEach(function (k) { groups[k] = g[k]; }); } catch (e) {} };
  let blocked = load("p2p_blocked", {});
  let blockedRemote = load("p2p_blocked_remote", {});
  let msgs = load("p2p_messages", {});
  let sched = load("p2p_scheduled", {});
  let unread = load("p2p_unread", {});
  let meta = load("p2p_meta", { theme: "dark", muted: {} });

  const S = {
    peer: null, conns: {}, peers: {}, byPeer: {}, reqs: [], activeChat: null, replyTo: null, recents: [],
    inc: {}, locked: false, locTimer: null, search: "", typing: {}, groupPick: new Set(),
    avatarTemp: null, groupAvatarTemp: null, pendingReq: null, lastAct: Date.now(), pinBuf: ""
  };
  const msg = cid => (msgs[cid] = msgs[cid] || []);
  // Per-account, device-local replay barrier. Keep only event identifiers and times.
  function delKey(){return 'metodis_deleted_v1:'+String(P && P.id || '');}
  function deletion(cid){return load(delKey(),{})[cid] || {};}
  function sohbetKeyBul(uid){try{if(!uid)return uid;if(contacts[uid])return uid;for(const k in contacts){if(contacts[k]&&String(contacts[k].profileId||'')===String(uid))return k;}}catch(e){}return uid;}
  function delAlias(cid){try{const c=contacts[cid]||{};if(c.profileId)return String(c.profileId);}catch(e){}
    try{const l=msgs[cid]||[];for(const m of l){for(const v of [m.senderId,m.profileId,m.from]){if(v&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v)))return String(v);}}}catch(e){}
    return null;}

  /* --- SOHBET SILME (yalniz sohbet; kisi kaydi contacts korunur) --- */
  function chatClearKey(){ return 'metodis_chatclear_v1:' + String(P && P.id || ''); }
  function chatClearedAt(cid){ try { const b = load(chatClearKey(), {}); return Number(b[String(cid)] || 0) || 0; } catch (e) { return 0; } }
  

// === t-clear-v1-helper ===
function clearChatMenuAction(cid){
  try {
    // mark cleared timestamp so UI hides old messages
    const cut = Date.now();
    const k = "p2p_chat_cleared_v1";
    let mp = {};
    try { mp = JSON.parse(localStorage.getItem(k) || "{}"); } catch(e) {}
    mp[cid] = cut;
    try { localStorage.setItem(k, JSON.stringify(mp)); } catch(e) {}
    // also drop local msgs array if exists
    try { if (typeof msgs === 'object' && msgs && msgs[cid]) { msgs[cid] = []; save('p2p_msgs', msgs); } } catch(e) {}
    try { if (typeof unread === 'object' && unread) { unread[cid] = 0; save('p2p_unread', unread); } } catch(e) {}
    try { if (typeof paintChatList === 'function') paintChatList(); } catch(e) {}
    try { if (S && S.activeChat === cid) { try{ $('messages').innerHTML=''; }catch(e){} } } catch(e) {}
  } catch(e) {}
}
// === /t-clear-v1-helper ===

function chatClearedCut(cid){ try { var c = chatClearedAt(cid); var cc = contacts[cid] || {}; if (cc.profileId) c = Math.max(c, chatClearedAt(String(cc.profileId))); return c; } catch (e) { return 0; } }
  function markChatCleared(cid){ try { const k = chatClearKey(), b = load(k, {}); var now = Date.now();
      try { var l = msgs[cid] || []; for (var i = 0; i < l.length; i++) { var t = Number(l[i] && l[i].ts) || 0; if (t > now && t < now + 86400000) now = t; } } catch (e1) {}
      b[String(cid)] = now; var cc = contacts[cid] || {}; if (cc.profileId) b[String(cc.profileId)] = now;
      localStorage.setItem(k, JSON.stringify(b)); } catch (e) {} }
  function unmarkChatCleared(cid){ try { const k = chatClearKey(), b = load(k, {}); delete b[String(cid)]; localStorage.setItem(k, JSON.stringify(b)); } catch (e) {} }

  /* --- SILINEN SOHBET BIR DAHA GERI GELMESIN --- */
  function chatDelKey(){ return 'metodis_chatdel_v1:' + String(P && P.id || ''); }
  function chatDeleted(cid){ try { var b = load(chatDelKey(), {}); var c = contacts[cid] || {}; return !!(b[String(cid)] || (c.profileId && b[String(c.profileId)])); } catch (e) { return false; } }
  function markChatDeleted(cid){ try { var k = chatDelKey(), b = load(k, {}); b[String(cid)] = Date.now(); var c = contacts[cid] || {}; if (c.profileId) b[String(c.profileId)] = Date.now(); localStorage.setItem(k, JSON.stringify(b)); } catch (e) {} }
  function unmarkChatDeleted(cid){ try { var k = chatDelKey(), b = load(k, {}); delete b[String(cid)]; var c = contacts[cid] || {}; if (c.profileId) delete b[String(c.profileId)]; localStorage.setItem(k, JSON.stringify(b)); } catch (e) {} }

  /* --- SOHBET BAZLI BILDIRIM SESSIZE ALMA --- */
  function chatMuteKey(){ return 'metodis_chatmute_v1:' + String(P && P.id || ''); }
  function chatMuteMap(){ try { return load(chatMuteKey(), {}); } catch (e) { return {}; } }
  function chatMuteSave(b){ try { localStorage.setItem(chatMuteKey(), JSON.stringify(b || {})); } catch (e) {} }
  function chatMuteKeys(cid){ var o = [String(cid)]; try { var cc = contacts[cid] || {}; if (cc.profileId) o.push(String(cc.profileId)); if (cid && cid.indexOf('g:') === 0) o = [String(cid)]; } catch (e) {} return o; }
  function isChatMuted(cid){ try { if (!cid) return false; var b = chatMuteMap(); var ks = chatMuteKeys(cid); for (var i = 0; i < ks.length; i++) { if (b[ks[i]]) return true; } return false; } catch (e) { return false; } }
  function setChatMuted(cid, on){ try { var b = chatMuteMap(), ks = chatMuteKeys(cid); for (var i = 0; i < ks.length; i++) { if (on) b[ks[i]] = Date.now(); else delete b[ks[i]]; } chatMuteSave(b); return !!on; } catch (e) { return false; } }
  function toggleChatMuted(cid){ var n = !isChatMuted(cid); setChatMuted(cid, n); return n; }
  window.__p2pChatMuted = function (cid) { return isChatMuted(cid); };
  window.__p2pChatMutedPush = function (d) {
    try {
      if (!d) return false;
      var seen = {};
      function chk(v) {
        if (v == null) return false;
        v = String(v).trim(); if (!v || seen[v]) return false; seen[v] = 1;
        if (isChatMuted(v)) return true;
        if (v.indexOf("g:") === 0) { if (isChatMuted(v.slice(2))) return true; }
        else if (isChatMuted("g:" + v)) return true;
        return false;
      }
      function scan(obj, depth) {
        if (obj == null || depth > 3) return false;
        if (typeof obj === "string") { try { var pj = JSON.parse(obj); if (pj && typeof pj === "object") return scan(pj, depth + 1); } catch (e) {} return false; }
        if (typeof obj !== "object") return false;
        var ks = ["sender_id","senderId","actor_id","actorId","from","chatId","chat_id","cid","peer","gid","groupId","group_id","room"];
        for (var i = 0; i < ks.length; i++) if (chk(obj[ks[i]])) return true;
        var kd = String(obj.kind || obj.group_kind || obj.type || "");
        if (kd) {
          var pipe = kd.indexOf("|"), head = pipe > 0 ? kd.slice(0, pipe) : kd;
          if (chk(head)) return true;
          if (pipe > 0) { try { var em = JSON.parse(decodeURIComponent(kd.slice(pipe + 1))); if (em && typeof em === "object") { if (chk(em.gid || em.group_id || em.id)) return true; } } catch (e) {} }
        }
        var ck = String(obj.client_key || obj.clientKey || "");
        if (ck) {
          if (chk(ck)) return true;
          var segs = ck.split(":"); for (var sq = 0; sq < segs.length; sq++) if (chk(segs[sq])) return true;
          var mm = ck.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig);
          if (mm) for (var j = 0; j < mm.length; j++) if (chk(mm[j])) return true;
        }
        var subs = [obj.data, obj.extra, obj.payload];
        for (var q = 0; q < subs.length; q++) if (subs[q] && subs[q] !== obj && scan(subs[q], depth + 1)) return true;
        return false;
      }
      return scan(d, 0);
    } catch (e) {}
    return false;
  };
  function forgetEvents(cid,items,all){const book=load(delKey(),{}), e=book[cid]||{ids:{}};
    if(all)e.before=Date.now(); for(const m of items||[])for(const id of [m.id,m.cloudId])if(id)e.ids['$'+id]=1;
    book[cid]=e;
    const al=delAlias(cid); if(al&&al!==cid){const e2=book[al]||{ids:{}}; if(all&&e.before&&(!e2.before||e.before>e2.before))e2.before=e.before; for(const k in e.ids)e2.ids[k]=e.ids[k]; book[al]=e2;}
    localStorage.setItem(delKey(),JSON.stringify(book));}
  function silenced(e,t,ids){if(!e)return false;return !!((e.before && t && t<=e.before)||ids.some(id=>id&&e.ids&&e.ids['$'+id]));}
  function suppressed(cid,ts,...ids){try{if(chatDeleted(cid))return true;}catch(e){}const t=Number(ts)||Date.parse(ts);const book=load(delKey(),{});
    if(silenced(book[cid],t,ids))return true;
    try{const _cl=chatClearedCut(cid);if(_cl&&t&&t<=_cl)return true;}catch(e){}
    try{const c=contacts[cid];if(c&&c.profileId&&silenced(book[String(c.profileId)],t,ids))return true;}catch(e){}
    for(const id of ids){if(!id)continue;const tag='$'+id;for(const k in book){const e=book[k];if(e&&e.ids&&e.ids[tag])return true;}}
    return false;}
  for(const [cid,list] of Object.entries(msgs))if(Array.isArray(list))msgs[cid]=list.filter(m=>!suppressed(cid,m.ts,m.id,m.cloudId));
  

  async function ensureBlockState(cid){
    try{
      const id = String(cid||'');
      if(!id || id.indexOf('g:')===0) return { iBlock:false, theyBlock:false };
      const now = Date.now();
      const cur = blockedRemote[id] || {};
      if(cur && cur.ts && (now-cur.ts) < 60*1000) return { iBlock:!!cur.iBlock, theyBlock:!!cur.theyBlock };
      if(window.P2PCloud && typeof window.P2PCloud.blockState==='function'){
        const st = await window.P2PCloud.blockState(id);
        blockedRemote[id] = { iBlock: !!(st&&st.iBlock), theyBlock: !!(st&&st.theyBlock), ts: now };
        save('p2p_blocked_remote', blockedRemote);
        return { iBlock: blockedRemote[id].iBlock, theyBlock: blockedRemote[id].theyBlock };
      }
    }catch(e){}
    return { iBlock:false, theyBlock:false };
  }
  function isTheyBlockedMe(cid){
    try{ const v = blockedRemote[String(cid||'')]||{}; return !!v.theyBlock; }catch(e){ return false; }
  }
function isBlocked(...ids){
    try{
      for(const v of ids){ if(!v) continue; const s=String(v);
        if(blocked[s]) return true;
        for(const k in blocked){ const b=blocked[k]||{}; if(String(b.id||'')===s || String(b.profileId||'')===s) return true; }
        const c=contacts[s]; if(c && c.profileId && blocked[String(c.profileId)]) return true;
        for(const k in contacts){ const cc=contacts[k]||{}; if(cc.profileId && String(cc.profileId)===s && blocked[k]) return true; }
      }
    }catch(e){}
    return false;
  }
  try{ window.__p2pIsBlocked = isBlocked; }catch(e){}
  window.__metodisEraseChat=cid=>{if(!cid)return;removeChat(cid);};
  const saveAll = () => { save("p2p_messages", msgs); save("p2p_contacts", contacts); save("p2p_groups", groups); save("p2p_unread", unread); };

  /* ---------------- bildirim ---------------- */
  function __p2pLocDisabled(){ try{ return !!window.__P2P_DISABLE_LOCATION__; }catch(e){ return true; } }

function toast(text, kind) {
    const el = document.createElement("div");
    el.className = "toast " + (kind || "");
    el.textContent = text;
    $("toasts").appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = ".3s"; setTimeout(() => el.remove(), 320); }, 3200);
  }


// t-online-popup-v1: in-app popup when a recipient becomes online AND there are pending relay rows
const __p2pOnlineSeen = {};
async function checkOnlinePopupsOnce() {
  try {
    if (!(window.P2PCloud && window.P2PCloud.configured && window.P2PCloud.configured())) return;
    const pm = (window.P2PCloud.presenceMap && window.P2PCloud.presenceMap()) || {};
    const ids = Object.keys(pm || {});
    for (const uid of ids) {
      const nowOnline = !!pm[uid];
      const prev = __p2pOnlineSeen[uid];
      __p2pOnlineSeen[uid] = nowOnline;
      if (!nowOnline || prev === true) continue; // only on transition offline->online
      const cnt = await (window.P2PCloud.pendingCountFor ? window.P2PCloud.pendingCountFor(uid) : Promise.resolve(0));
      if (cnt > 0) {
        // try to resolve display name
        let nm = '';
        try { nm = (contacts && contacts[uid] && (contacts[uid].name || contacts[uid].nick || contacts[uid].username)) || ''; } catch(e) {}
        toast((nm ? (nm + ' ') : '') + 'çevrimiçi (bekleyen: ' + cnt + ')');
      }
    }
  } catch (e) {}
}
  function copyText(s) {
    const ok = () => toast(T("copied"), "ok");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(ok, () => fb());
    else fb();
    function fb() { const ta = document.createElement("textarea"); ta.value = s; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); ok(); } catch (e) {} ta.remove(); }
  }

  /* ---------------- IndexedDB (dosya kalıcılığı) ---------------- */
  const DB = {
    db: null,
    open() {
      return new Promise(res => {
        if (DB.db) return res(DB.db);
        if (!window.indexedDB) return res(null);
        let r; try { r = indexedDB.open("p2p_files_v1", 1); } catch (e) { return res(null); }
        r.onupgradeneeded = e => { const d = e.target.result; if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "id" }); };
        r.onsuccess = () => { DB.db = r.result; res(DB.db); };
        r.onerror = () => res(null);
      });
    },
    async put(rec) { const db = await DB.open(); if (!db) return false; return new Promise(r => { const tx = db.transaction("files", "readwrite"); tx.objectStore("files").put(rec); tx.oncomplete = () => r(true); tx.onerror = () => r(false); }); },
    async get(id) { const db = await DB.open(); if (!db) return null; return new Promise(r => { const tx = db.transaction("files", "readonly"); const q = tx.objectStore("files").get(id); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); },
    async del(id) { const db = await DB.open(); if (!db) return; const tx = db.transaction("files", "readwrite"); tx.objectStore("files").delete(id); },
    async byChat(cid) {
      const db = await DB.open(); if (!db) return [];
      return new Promise(r => { const tx = db.transaction("files", "readonly"); const q = tx.objectStore("files").getAll(); q.onsuccess = () => r((q.result || []).filter(f => f.chatId === cid)); q.onerror = () => r([]); });
    }
  };
  const URLS = new Map();
  async function fileRec(fid, fallback) {
    if (URLS.has(fid)) return URLS.get(fid);
    const rec = (await DB.get(fid)) || fallback;
    if (rec && rec.blob) { const u = URL.createObjectURL(rec.blob); URLS.set(fid, u); return rec; }
    return null;
  }
  const TRYDL = new Set();
  function applyFileUrl(el, url, rec) {
    if (!el || !url) return;
    if (el.tagName === "A") { el.href = url; if (rec && rec.name) el.download = rec.name; }
    else if (el.dataset.slot === "1") el.src = url;
  }
  function fileIsGroup(fid) {
    for (const k in msgs) if (k.indexOf("g:") === 0 && (msgs[k] || []).some(x => x.fileId === fid)) return true;
    return false;
  }
  async function cloudFetchFile(fid, path) {
    if (!path || TRYDL.has(fid)) return false;
    if (!(window.P2PCloud && P2PCloud.chatMediaUrl)) return false;
    TRYDL.add(fid);
    try {
      const url = await P2PCloud.chatMediaUrl(path);
      if (!url) { TRYDL.delete(fid); return false; }
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("http " + resp.status);
      const blob = await resp.blob();
      if (!blob || !blob.size) throw new Error("empty");
      const rec = { id: fid, name: "", size: blob.size, mime: blob.type || "application/octet-stream", blob: blob, ts: Date.now() };
      S.recents.push(rec); if (S.recents.length > 40) S.recents.shift();
      URLS.set(fid, URL.createObjectURL(blob));
      try { await DB.put(rec); } catch (e) {}
      try { if (!fileIsGroup(fid) && P2PCloud.deleteChatMedia) P2PCloud.deleteChatMedia(path); } catch (e) {}
      return true;
    } catch (e) { TRYDL.delete(fid); return false; }
  }
  async function hydrate(root) {
    const nodes = $$("[data-fid]", root || document);
    for (const el of nodes) {
      const fid = el.dataset.fid;
      const rec = await fileRec(fid, S.recents.find(r => r.id === fid));
      if (rec) { applyFileUrl(el, URLS.get(fid), rec); continue; }
      const mp = el.dataset.mp;
      if (!mp) continue;
      const ok = await cloudFetchFile(fid, mp);
      if (!ok) continue;
      const u = URLS.get(fid);
      if (u) $$('[data-fid="' + fid + '"]').forEach(e2 => applyFileUrl(e2, u, null));
    }
  }
  async function storeFile(rec) {
    S.recents.push(rec); if (S.recents.length > 40) S.recents.shift();
    URLS.set(rec.id, URL.createObjectURL(rec.blob));
    await DB.put(rec);
  }

  /* ---------------- ses motoru ---------------- */
  const SND = {
    ctx: null,
    ac() { if (!SND.ctx) { try { SND.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } } if (SND.ctx.state === "suspended") SND.ctx.resume(); return SND.ctx; },
    tone(freq, at, dur, type, gain, glideTo) {
      const ac = SND.ac(); if (!ac) return;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, ac.currentTime + at);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, ac.currentTime + at + dur);
      g.gain.setValueAtTime(0.0001, ac.currentTime + at);
      g.gain.exponentialRampToValueAtTime(gain == null ? 0.18 : gain, ac.currentTime + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + at + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(ac.currentTime + at); o.stop(ac.currentTime + at + dur + 0.05);
    },
    msg(name) {
      if (P && P.status === "dnd") return;
      if (name === "silent") return;
      if (name === "drop") { SND.tone(760, 0, .18, "sine", .16, 420); SND.tone(380, .06, .26, "sine", .09); }
      else if (name === "ping") { SND.tone(1180, 0, .10, "triangle", .14); SND.tone(1560, .10, .14, "triangle", .10); }
      else { SND.tone(880, 0, .12, "sine", .13); SND.tone(1174, .09, .14, "sine", .11); SND.tone(1568, .18, .26, "sine", .10); }
    },
    ring(kind, on) {
      clearInterval(SND._t); SND._t = null;
      if (!on) return;
      if (P && P.status === "dnd") return;
      const which = kind === "video" ? (P.sounds && P.sounds.video) : (P.sounds && P.sounds.call);
      if (which === "silent") return;
      const beat = () => {
        if (kind === "video") {
          if (which === "sapphire") { [880, 1174, 1568, 1174].forEach((f, i) => SND.tone(f, i * .17, .5, "sine", .10)); }
          else if (which === "dynamic") { [660, 880, 1100, 1320].forEach((f, i) => SND.tone(f, i * .1, .22, "triangle", .11)); }
          else { [523, 784].forEach((f, i) => SND.tone(f, i * .22, .55, "sine", .11)); SND.tone(1046, .5, .5, "sine", .08); }
        } else {
          if (which === "wave") { for (let i = 0; i < 6; i++) SND.tone(i % 2 ? 660 : 880, i * .16, .13, "sawtooth", .06); }
          else if (which === "minimal") { SND.tone(523, 0, .45, "sine", .13); SND.tone(659, .5, .45, "sine", .11); }
          else { for (let i = 0; i < 8; i++) { SND.tone(440, i * .12, .1, "sine", .09); SND.tone(480, i * .12, .1, "sine", .09); } }
        }
      };
      beat();
      SND._t = setInterval(beat, kind === "video" ? 2400 : 2200);
    }
  };

  /* ---------------- tema & durum ---------------- */
  const STATUS = {
    available: { label: "sOnline", color: "green", dot: "#34d399" },
    busy: { label: "sBusy", color: "yellow", dot: "#fbbf24" },
    occupied: { label: "sOccupied", color: "orange", dot: "#fb923c" },
    dnd: { label: "sDnd", color: "red", dot: "#f87171" }
  };
  function applyTheme(th) {
    meta.theme = th; save("p2p_meta", meta);
    document.documentElement.dataset.theme = th; document.body.dataset.theme = th;
    const tm = document.querySelector('meta[name="theme-color"]');
    if (tm) tm.setAttribute("content", th === "dark" ? "#0b1220" : "#f7f9fc");
    $$("#themeSeg button").forEach(b => b.classList.toggle("on", b.dataset.themeVal === th));
  }
  const st = k => STATUS[k] || STATUS.available;

  function avatarHTML(src, name, cls) {
    if (src) return '<img src="' + esc(src) + '" alt="">';
    const init = (name || "?").trim().slice(0, 1).toUpperCase() || "?";
    return '<div class="avatar-fallback">' + esc(init) + "</div>";
  }
  function paintPfp(imgEl, src, name) {
    if (!imgEl) return;
    const box = imgEl.parentElement; if (!box) return;
    let fb = box.querySelector(".avatar-fallback[data-fb]");
    if (src) { imgEl.src = src; imgEl.style.display = "block"; if (fb) fb.remove(); }
    else {
      imgEl.removeAttribute("src"); imgEl.style.display = "none";
      if (!fb) { fb = document.createElement("div"); fb.className = "avatar-fallback"; fb.setAttribute("data-fb", "1"); box.insertBefore(fb, imgEl); }
      fb.textContent = (name || "?").trim().slice(0, 1).toUpperCase() || "?";
    }
  }
  function setAvatar(imgEl, src, name) {
    if (!imgEl) return;
    if (src) { imgEl.src = src; imgEl.style.display = "block"; }
    else { imgEl.removeAttribute("src"); imgEl.style.display = "none"; }
  }
  function paintAvatar(box, src, name) {
    if (src) box.innerHTML = '<img src="' + esc(src) + '" alt="">';
    else box.innerHTML = '<div class="avatar-fallback">' + esc((name || "?").slice(0, 1).toUpperCase()) + "</div>";
  }

  /* ---------------- kimlik / QR ---------------- */
  function randId(n) { const a = new Uint8Array(n || 10); crypto.getRandomValues(a); return Array.from(a, b => IDCHARS[b % 32]).join(""); }
  async function phoneToId(phone) {
    const norm = String(phone || "").replace(/[^0-9]/g, "");
    if (norm.length < 6) return null;
    let bytes = null;
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("p2psmartchat:v2:" + norm));
      bytes = new Uint8Array(buf);
    } catch (e) { bytes = null; }
    if (!bytes) {
      let out = "", h = 2166136261 ^ norm.length;
      for (let i = 0; i < norm.length; i++) { h ^= norm.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      for (let i = 0; i < 14; i++) { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; out += IDCHARS[h % 32]; }
      return out;
    }
    let out = ""; for (let i = 0; i < 14; i++) out += IDCHARS[bytes[i] % 32];
    return out;
  }
  function qrUrl(text, size) {
    if (!text || !window.QRCode) return "";
    const tmp = document.createElement("div");
    try { new QRCode(tmp, { text, width: size, height: size, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { return ""; }
    const cv = tmp.querySelector("canvas");
    if (cv) { try { return cv.toDataURL("image/png"); } catch (e) {} }
    const im = tmp.querySelector("img");
    return im ? im.src : "";
  }
  function renderQR() {
    const payload = P && P.id ? "P2PS:" + P.id : "";
    const url = P && P.phone ? qrUrl(payload, 320) : "";
    const box = $("qrBox"), big = $("qrBoxBig");
    if (box) box.innerHTML = url ? '<img src="' + url + '" alt="QR">' : '<div class="qr-empty">' + esc(T("qrNeed")) + "</div>";
    if (big) big.innerHTML = url ? '<img src="' + url + '" alt="QR">' : '<div class="qr-empty">' + esc(T("qrNeed")) + "</div>";
    if ($("myIdText")) $("myIdText").textContent = P ? P.id : "—";
    if ($("qrIdText")) $("qrIdText").textContent = P ? P.id : "—";
  }

  /* ---------------- ağ ---------------- */
  function startPeer() {
    if (!P || !P.id) return;
    if (typeof Peer === "undefined") { setNet(false); toast("PeerJS yüklenemedi (internet/CDN erişimi)", "err"); return; }
    if (S.peer) { try { S.peer.destroy(); } catch (e) {} S.peer = null; }
    S.conns = {}; S.peers = {}; S.byPeer = {};
    const pr = new Peer(peerIdFor(P.id, DEVKEY), { config: ICE, debug: 1 });
    S.peer = pr;
    window.__p2pPeer = pr;
    pr.on("open", () => { setNet(true); registerDevice(); renderAll(); });
    pr.on("connection", c => attachConn(c));
    pr.on("call", c => onMediaCall(c));
    pr.on("error", err => {
      console.warn("peer error", err);
      setNet(false);
      if (err.type === "unavailable-id") {
        if (!S.idRetry) {
          S.idRetry = true;
          DEVKEY = DEV + "t" + Math.random().toString(36).slice(2, 4);
          setTimeout(() => { try { startPeer(); } catch (e) {} }, 400);
          return;
        }
        toast("Bu cihaz kimliği kullanımda — sayfayı yenileyin", "err");
      }
      else if (err.type === "peer-unavailable") { /* hedef yok */ }
      else if (err.type === "network") { /* peerjs bulutu kapali olabilir; mesajlar/bulut aramalari calisir, toast gosterme */ try { console.warn("peerjs ag yok (bulut yedegi aktif)"); } catch (e) {} }
      else toast("Bağlantı hatası: " + (err.type || err), "err");
    });
    pr.on("disconnected", () => { setNet(false); try { pr.reconnect(); } catch (e) {} });
  }
  function setNet(ok) {
    const d = $("netDot");
    if (d) d.classList.toggle("on", !!ok);
    try { paintNetBadge(); } catch (e) {}
  }
  /* peer kimliği = p2ptransfer-v1-<userId>~<deviceKey> */
  function peerIdFor(uid, dev) { return PREFIX + uid + "_" + (dev || DEVKEY); }
  function curPeerId() { return (S.peer && S.peer.id) || peerIdFor(P.id, DEVKEY); }
  function uidOf(key) {
    let k = String(key || "");
    if (k.indexOf(PREFIX) === 0) k = k.slice(PREFIX.length);
    let i = k.indexOf("_"); if (i < 0) i = k.indexOf("~");
    return i > 0 ? k.slice(0, i) : k;
  }
  const DEVCACHE = {};
  function devicesFor(uid) {
    const e = DEVCACHE[uid];
    if (e && Date.now() - e.ts < 20000) return e.list;
    if (!e) DEVCACHE[uid] = { ts: Date.now(), list: [] };
    if (window.P2PCloud && window.P2PCloud.devicePeers) {
      window.P2PCloud.devicePeers(uid).then(list => {
        DEVCACHE[uid] = { ts: Date.now(), list: list || [] };
      }).catch(() => {});
    }
    return (DEVCACHE[uid] || { list: [] }).list;
  }
  async function devicesForFresh(uid) {
    const e = DEVCACHE[uid];
    if (e && Date.now() - e.ts < 15000 && e.list && e.list.length) return e.list;
    if (window.P2PCloud && window.P2PCloud.devicePeers) {
      try {
        const list = (await window.P2PCloud.devicePeers(uid)) || [];
        DEVCACHE[uid] = { ts: Date.now(), list: list };
        return list;
      } catch (e2) {}
    }
    return (DEVCACHE[uid] || { list: [] }).list || [];
  }
  function firstOpenPeer(rid) {
    const m = (S.peers || {})[rid]; if (!m) return null;
    const ks = Object.keys(m);
    for (let i = 0; i < ks.length; i++) { const c = m[ks[i]]; if (c && c.open) return c; }
    return null;
  }
  function peerIdOf(uid) {
    if (CALL.peerOf && CALL.peerOf[uid]) return CALL.peerOf[uid];
    const c = firstOpenPeer(uid);
    if (c && c.peer) return c.peer;
    const list = devicesFor(uid);
    if (list && list.length) return list[0];
    return PREFIX + uid;
  }
  function openPeer(peerId) {
    if (!S.peer || !S.peer.open || !peerId) return null;
    if (peerId === curPeerId()) return null;
    const ex = S.byPeer[peerId];
    if (ex && (ex.open || !ex._dead)) return ex;
    const c = S.peer.connect(peerId, { reliable: true, serialization: "json" });
    attachConn(c);
    return c;
  }
  function sendToPeer(peerId, obj) {
    if (!peerId) return false;
    const c = S.byPeer[peerId];
    if (c && c.open) { try { c.send(obj); return true; } catch (e) {} }
    return false;
  }
  function registerDevice() {
    const push = () => {
      try {
        if (window.P2PCloud && window.P2PCloud.deviceRegister) {
          window.P2PCloud.deviceRegister({ deviceKey: DEVKEY, peerId: peerIdFor(P.id, DEVKEY), label: deviceLabel() });
        }
      } catch (e) {}
    };
    push();
    clearInterval(S.devTimer);
    S.devTimer = setInterval(push, 45000);
  }
  function deviceLabel() {
    try {
      const ua = navigator.userAgent || "";
      if (/Android/i.test(ua)) return "Android";
      if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
      if (/Windows/i.test(ua)) return "Windows";
      if (/Mac/i.test(ua)) return "Mac";
      return "Web";
    } catch (e) { return "Web"; }
  }
  const cloudOn = id => !!(window.__p2pCloudOnline && window.__p2pCloudOnline[id]);
  const online = id => !!(S.conns[id] && S.conns[id].open) || cloudOn(id);
  /* bulut 'cevrimici' bilgisi aramayi engellememeli */
  const reachable = id => !!id && id !== P.id;
  let deletedIds = {};
  try { deletedIds = JSON.parse(localStorage.getItem("p2p_deleted_ids") || "{}") || {}; } catch (e) {}
  function isDeletedId(id) { return !!(id && deletedIds[id]); }
  function isDeletedContact(cid) { if (!cid) return false; if (isDeletedId(cid)) return true; var c = contacts[cid]; return !!(c && c.profileId && isDeletedId(c.profileId)); }
  function markDeletedId(id) { if (!id) return; deletedIds[id] = 1; try { save("p2p_deleted_ids", deletedIds); } catch (e) {} }
  window.P2PMask = {
    isBlocked: function (id) { return !!(id && blocked[id]); },
    isDeleted: function (id) { return isDeletedId(id); },
    markDeleted: function (id) { markDeletedId(id); },
    name: function (id, fb) { if (id && blocked[id]) return "Blocked user"; if (isDeletedId(id)) return "Silinen hesap"; return fb == null ? "" : fb; },
    avatar: function (id, fb) { if (id && blocked[id]) return "icons/deleted.png"; if (isDeletedId(id)) return "icons/deleted.png"; return fb == null ? "" : fb; }
  };
  const profOf = id => contacts[id] || { id, nick: (id || "").slice(0, 6), status: "available" };

  function attachConn(conn) {
    const rid = uidOf(conn.peer);
    const drop = () => {
      conn._dead = true;
      if (S.byPeer[conn.peer] === conn) delete S.byPeer[conn.peer];
      const m = S.peers[rid];
      if (m && m[conn.peer] === conn) delete m[conn.peer];
      if (S.conns[rid] === conn) {
        const alt = firstOpenPeer(rid);
        if (alt) S.conns[rid] = alt; else delete S.conns[rid];
      }
      renderAll();
    };
    conn.on("open", () => {
      if (isBlocked(rid)) { try { conn.send({ t: "blocked" }); } catch (e) {} conn.close(); return; }
      S.byPeer[conn.peer] = conn;
      S.peers[rid] = S.peers[rid] || {};
      S.peers[rid][conn.peer] = conn;
      S.conns[rid] = conn;
      if (contacts[rid]) {
        try { conn.send(helloPacket()); } catch (e) {}
      }
      renderAll();
    });
    conn.on("data", d => { try { onData(rid, conn, d); } catch (e) { console.warn(e); } });
    conn.on("close", drop);
    conn.on("error", drop);
  }
  function connectTo(id) {
    if (!S.peer || !S.peer.open) return null;
    const alive = firstOpenPeer(id);
    if (alive) return alive;
    const list = devicesFor(id);
    const target = (list && list.length && list[0] !== curPeerId()) ? list[0] : PREFIX + id;
    const c = S.peer.connect(target, { reliable: true, serialization: "json" });
    attachConn(c);
    return c;
  }
  // Durum medyası P2P ile bağlı kişilere aktarılır (sunucu yok); alıcı 24 sa IndexedDB önbelleğine yazar.
  // Durum medyası 64 KB parçalar halinde gönderilir (WebRTC mesaj limitini aşmamak için).
  async function sha256Plain(t) {
    try {
      const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
      return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
    } catch (e) { return ""; }
  }
  const STATUS_CHUNK = 16 * 1024;          // 16 KB parça (video dahil)
  const STATUS_BACKPRESSURE = 256 * 1024;  // bufferedAmount eşiği
  // fotoğrafı gönderim öncesi sıkıştır (max 1080px, WebP/JPEG 0.72)
  async function compressStatusImage(blob) {
    try {
      if (!blob || !String(blob.type).startsWith("image/")) return blob;
      const bmp = await createImageBitmap(blob);
      const max = 1080;
      const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
      const out = await new Promise(res => cv.toBlob(res, "image/webp", 0.72));
      return (out && out.size < blob.size) ? out : (await new Promise(res => cv.toBlob(res, "image/jpeg", 0.72))) || blob;
    } catch (e) { return blob; }
  }
  function waitDrain(conn, limit) {
    return new Promise(res => {
      const check = () => {
        try { if (!conn || !conn.open) return res(false); if ((conn.dataChannel && conn.dataChannel.bufferedAmount || 0) < limit) return res(true); } catch (e) { return res(true); }
        setTimeout(check, 60);
      };
      check();
    });
  }
  async function sendStatusChunked(id, rec) {
    const srcBlob = rec.kind === "image" ? await compressStatusImage(rec.blob) : rec.blob;
    const buf = new Uint8Array(await srcBlob.arrayBuffer());
    const total = Math.max(1, Math.ceil(buf.length / STATUS_CHUNK));
    const tid = "st-" + rec.id;
    const ident = await myIdentity();
    if (!sendTo(id, Object.assign({ t: "status-start", tid, sid: rec.id, owner: rec.owner || ident.peerId,
        kind: rec.kind, mime: rec.mime, name: rec.name, ts: rec.ts, expiresAt: rec.expiresAt, total, size: buf.length }, ident))) return false;
    for (let i = 0; i < total; i++) {
      const slice = buf.subarray(i * STATUS_CHUNK, Math.min((i + 1) * STATUS_CHUNK, buf.length));
      // base64: ikili veriyi JSON içinde güvenle taşır
      let bin = ""; for (let k = 0; k < slice.length; k++) bin += String.fromCharCode(slice[k]);
      if (!sendTo(id, { t: "status-chunk", tid, i, data: btoa(bin) })) return false;
      // backpressure: kanal tamponu 256 KB üstüne çıkarsa bekle
      await waitDrain(S.conns[id], STATUS_BACKPRESSURE);
    }
    return sendTo(id, { t: "status-end", tid });
  }
  // ---- durum senkronizasyonu: bağlantı kurulunca özet + eksikleri çek ----
  function myStatusList() {
    try { return (window.P2PFeat && window.P2PFeat.listMyStatuses) ? window.P2PFeat.listMyStatuses() : []; }
    catch (e) { return []; }
  }
  function haveStatus(id) {
    try { return (window.P2PFeat && window.P2PFeat.getStatusRec) ? window.P2PFeat.getStatusRec(id) : null; }
    catch (e) { return null; }
  }
  async function onStatusHello(rid, d) {
    const theirs = d.items || [];
    const mine = (await myStatusList()) || [];
    sendTo(rid, { t: "status-hello-ack", items: mine });
    for (const it of theirs) { if (!(await haveStatus(it.id))) sendTo(rid, { t: "status-get", sid: it.id }); }
  }
  async function onStatusHelloAck(rid, d) {
    const theirs = d.items || [];
    const mine = (await myStatusList()) || [];
    const theirIds = theirs.map(x => x.id);
    // bende olmayanları iste
    for (const it of theirs) { if (!(await haveStatus(it.id))) sendTo(rid, { t: "status-get", sid: it.id }); }
    // onlarda olmayan benim durumlarımı gönder
    for (const it of mine) {
      if (theirIds.indexOf(it.id) < 0) {
        const rec = await haveStatus(it.id);
        if (rec) sendStatusChunked(rid, rec).catch(() => {});
      }
    }
  }
  const STATUS_HELLO_DONE = {};
  window.P2PConnect = function (id) { try { requestConnect(id); return true; } catch (e) { return false; } };
  window.__p2pStatusHello = function (rid) {
    if (STATUS_HELLO_DONE[rid]) return;
    STATUS_HELLO_DONE[rid] = true;
    Promise.resolve(myStatusList()).then(mine => {
      myIdentity().then(ident => {
        sendTo(rid, Object.assign({ t: "status-sync", items: mine || [] }, ident));
        sendTo(rid, Object.assign({ t: "status-hello", items: mine || [] }, ident));
      });
    }).catch(() => {});
  };
  window.__p2pSendStatus = function (rid, rec) { return sendStatusChunked(rid, rec); };
  window.__p2pBroadcastStatus = function (rec) {
    Object.keys(contacts).filter(id => online(id)).forEach(id => { sendStatusChunked(id, rec).catch(() => {}); });
  };
  // alıcı: parçaları topla, bitince IndexedDB'ye yaz
  const STATUS_IN = {};
  function onStatusChunk(rid, d) {
    if (d.t === "status-start") { STATUS_IN[d.tid] = Object.assign({ rid, parts: [], got: 0 }, d); return; }
    const inc = STATUS_IN[d.tid]; if (!inc) return;
    if (d.t === "status-chunk") {
      const bin = atob(d.data), u = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
      inc.parts[d.i] = u; inc.got++;
      return;
    }
    if (d.t === "status-end") {
      delete STATUS_IN[d.tid];
      if (inc.got !== inc.total) return;             // eksik parça: kaydetme
      const blob = new Blob(inc.parts, { type: inc.mime });
      storeIncomingStatus(inc, blob);
    }
  }
  // gönderen peer kimliğini yerel kişi kimliğine eşle (peerId / emailHash / username)
  function resolveOwnerId(rid, meta) {
    const m = (meta || {});
    // 1) doğrudan bağlantı kimliği
    if (rid && contacts[rid]) return rid;
    // 2) 5 kimlik alanının herhangi biri tutarsa eşleştir
    const cands = [m.peerId, m.owner, m.ownerPeer].filter(Boolean);
    for (const c of cands) if (contacts[c]) return c;
    if (m.emailHash) {
      const k = Object.keys(contacts).find(x => (contacts[x].emailHash || "") === m.emailHash);
      if (k) return k;
    }
    if (m.username) {
      const u = String(m.username).toLowerCase();
      const k = Object.keys(contacts).find(x => String(contacts[x].username || "").toLowerCase() === u);
      if (k) return k;
    }
    if (m.phoneHash) {
      const k = Object.keys(contacts).find(x => (contacts[x].phoneHash || "") === m.phoneHash);
      if (k) return k;
    }
    if (m.displayName) {
      const n = String(m.displayName).toLowerCase();
      const k = Object.keys(contacts).find(x => String(contacts[x].nick || "").toLowerCase() === n);
      if (k) return k;
    }
    return (m.owner || m.peerId || rid);
  }
  async function myIdentity() {
    const id = (P && P.id) || "";
    let eHash = "", pHash = "";
    try { if (P.email) eHash = await sha256Plain("p2psmartchat:mail:" + String(P.email).toLowerCase()); } catch (e) {}
    try { if (P.phone) pHash = await sha256Plain("p2psmartchat:v2:" + String(P.phone).replace(/[^0-9]/g, "")); } catch (e) {}
    return { peerId: id, owner: id, ownerPeer: id, emailHash: eHash, phoneHash: pHash,
      username: (P && P.username) || "", displayName: (P && P.nick) || "" };
  }
  async function storeIncomingStatus(inc, blob) {
    if (!window.P2PFeat) return;
    const ownerId = resolveOwnerId(inc.rid, inc);
    try {
      await window.P2PFeat.dbPut({ id: inc.sid, owner: ownerId, ownerPeer: inc.owner || inc.rid, kind: inc.kind, blob, mime: inc.mime, name: inc.name,
        ts: inc.ts, expiresAt: inc.expiresAt || (Date.now() + 24 * 3600 * 1000), viewers: [], reactions: [], comments: [] });
      if (window.P2PFeat.renderStatusPane) window.P2PFeat.renderStatusPane();
      else if (window.P2PFeat.renderStatusTab) window.P2PFeat.renderStatusTab();
      if (window.P2PFeat.refreshBadges) window.P2PFeat.refreshBadges();
      if (window.P2PFeat.decorateChatRings) window.P2PFeat.decorateChatRings();
      toast("Yeni durum: " + ((contacts[ownerId] || {}).nick || "Arkadaş"), "ok");
    } catch (e) { console.warn("status store", e); }
  }
  window.__p2pSendTo = function (id, obj) { return sendTo(id, obj); };
  // Metni başka bir sohbete ilet (P2P + yerel kayıt)
  window.__p2pForwardText = function (cid, text) {
    if (!cid || !text) return false;
    const mid = uid(), ts = Date.now();
    pushMsg(cid, { id: mid, me: true, type: "text", text, ts });
    saveAll();
    const packet = { t: "text", mid, text, ts, reply: null, ttl: 0 };
    let recips = chatRecipients(cid).filter(online);
    if (cid.indexOf("g:") === 0) {
      const g = groups[cid.slice(2)];
      recips = (g ? g.members : []).filter(m => m !== P.id);
      recips.forEach(m => sendTo(m, Object.assign({ gid: g.id }, packet)));
    } else recips.forEach(r => sendTo(r, packet));
    if (S.activeChat === cid) renderMessages();
    renderChatList();
    return true;
  };
  // IndexedDB'den dosya blob'u
  window.__p2pGetFileBlob = function (fid) {
    return new Promise(res => {
      try {
        const r = indexedDB.open("p2p_files_v1", 1);
        r.onsuccess = () => {
          try {
            const q = r.result.transaction("files", "readonly").objectStore("files").get(fid);
            q.onsuccess = () => res(q.result ? q.result.blob : null);
            q.onerror = () => res(null);
          } catch (e) { res(null); }
        };
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  };
  window.__p2pCallStream = function () { return CALL.stream || null; };
  window.__p2pCallChatId = function () { return CALL.chatId || ""; };
  window.__p2pIsGroupCreator = function () {
    const cid = CALL.chatId || ""; if (cid.indexOf("g:") !== 0) return false;
    const g = groups[cid.slice(2)]; return !!(g && isGroupCreator(g, P.id));
  };
  window.__p2pBroadcast = function (obj) { try { broadcast(obj); return true; } catch (e) { return false; } };
  try { window.__p2pMsgs = msgs; } catch (e) {}
  window.__p2pEnsureConnForGroup = function (arr) { try { ensureConnForGroup(arr); return true; } catch (e) { return false; } };
  window.__p2pPlayMsgSound = function () { try { SND.msg(P.sounds && P.sounds.msg); return true; } catch (e) { return false; } };
  window.__p2pGroupPushMsg = function (o) {
    try {
      o = o || {}; if (!o.gid || !o.text) return false;
      var cid = "g:" + o.gid, arr = (window.__p2pMsgs ? window.__p2pMsgs[cid] : null) || [];
      if (o.mid) { for (var i = 0; i < arr.length; i++) if (String(arr[i] && arr[i].id) === String(o.mid)) return false; }
      pushMsg(cid, { id: o.mid || uid(), me: false, senderId: o.fromPeer || "", senderName: o.fromNick || "", type: "text", text: o.text, ts: o.ts || Date.now() });
      try { if (S.activeChat !== cid && !isChatMuted(cid)) SND.msg(P.sounds && P.sounds.msg); } catch (e) {}
      return true;
    } catch (e) { return false; }
  };
  window.__p2pCallPeers = function () { return Object.keys(CALL.calls || {}); };
  function sendTo(id, obj) {
    try { if (arguments[1] && arguments[1].t === "gmsg" && window.P2PGroupV2 && P2PGroupV2.notifyGroupMsg) P2PGroupV2.notifyGroupMsg(arguments[0], arguments[1]); } catch (e) {}
    if (!id) return false;
    var sent = false;
    var m = S.peers[id];
    if (m) {
      Object.keys(m).forEach(function (pid) {
        var c = m[pid];
        if (c && c.open) { try { c.send(obj); sent = true; } catch (e) {} }
      });
    }
    if (!sent) {
      var c2 = S.conns[id];
      if (c2 && c2.open) { try { c2.send(obj); sent = true; } catch (e) {} }
    }
    /* canli kanal yoksa: baglanti kur, acilinca gonder */
    if (!sent && S.peer && S.peer.open && id !== P.id) {
      var ts = [];
      try { if (typeof callTargetFor === "function") ts = callTargetFor(id); } catch (e) { ts = []; }
      if (!Array.isArray(ts)) ts = ts ? [ts] : [];
      ts = ts.filter(Boolean);
      if (!ts.length) { try { ts = [PREFIX + id]; } catch (e) { ts = []; } }
      try { if (typeof devicesFor === "function") { var _dvl = devicesFor(id) || []; for (var _dvi = 0; _dvi < _dvl.length; _dvi++) { var _dvt = _dvl[_dvi]; if (_dvt && ts.indexOf(_dvt) < 0) ts.push(_dvt); } } } catch (e) {}
      try { var _pfx = PREFIX + id; if (ts.indexOf(_pfx) < 0) ts.push(_pfx); } catch (e) {}
      ts.forEach(function (t) {
        if (sent) return;
        var c = (S.byPeer && S.byPeer[t]) || null;
        if (!c) {
          try {
            c = S.peer.connect(t, { reliable: true, serialization: "json" });
            if (typeof attachConn === "function") attachConn(c);
          } catch (e) { c = null; }
        }
        if (!c) return;
        if (c.open) { try { c.send(obj); sent = true; } catch (e) {} return; }
        try { c.on("open", function () { try { c.send(obj); } catch (e) {} }); sent = true; } catch (e) {}
      });
    }
    return sent;
  }
  function helloPacket() {
    return { t: "hello", id: P.id, nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status };
  }
  function broadcast(obj, except) {
    Object.keys(S.conns).forEach(id => { if (id !== except) sendTo(id, obj); });
  }

  /* ---------------- protokol ---------------- */
  function onData(rid, conn, d) {
    if (!d || typeof d !== "object") return;
    switch (d.t) {
      case "req": {
        if (isBlocked(rid)) { try { conn.send({ t: "blocked" }); } catch (e) {} try { conn.close(); } catch (e) {} return; }
        if (contacts[rid]) { conn.send(Object.assign({}, helloPacket(), { t: "accept" })); return; }
        if (!S.reqs.find(r => r.id === rid)) {
          const item = { id: rid, nick: d.nick || T("noName"), avatar: d.avatar || "", slogan: d.slogan || "", conn, ts: Date.now() };
          S.reqs.push(item);
          // popup açılmadan ÖNCE kalıcı "Gelen Teklifler" listesine yaz
          if (window.P2PDiscover) { try { window.P2PDiscover.onIncomingReq(rid, { username: d.username || "", name: item.nick, avatar: item.avatar }); } catch (e) {} }
          else showReq(item);
          renderAll();
        }
        break;
      }
      case "accept": {
        if (isBlocked(rid)) break;
        contacts[rid] = { id: rid, nick: d.nick || T("noName"), avatar: d.avatar || "", slogan: d.slogan || "", status: d.status || "available", ts: Date.now() };
        save("p2p_contacts", contacts);
        toast(T("accepted"), "ok");
        renderAll();
        break;
      }
      case "reject": toast(T("rejected"), "err"); break;
      case "blocked": toast("Bu kullanıcı sizi engelledi", "err"); try { conn.close(); } catch (e) {} break;
      case "hello": case "prof": {
        if (isBlocked(rid)) break;
        if (!contacts[rid]) break;
        if (d.nick) __setProfileName(rid, d.nick);
        contacts[rid].avatar = d.avatar || "";
        contacts[rid].slogan = d.slogan || "";
        contacts[rid].status = d.status || contacts[rid].status || "available";
        contacts[rid].seen = Date.now();
        save("p2p_contacts", contacts);
        try { window.__p2pStatusHello(rid); } catch (e) {}
        renderAll();
        break;
      }
      case "idchg": {
        if (d.oldId && contacts[d.oldId]) { contacts[d.newId] = Object.assign(contacts[d.oldId], { id: d.newId }); delete contacts[d.oldId]; }
        save("p2p_contacts", contacts); renderAll();
        break;
      }
      case "text": recvText(rid, d); break;
      case "delete_msg": {
        // yalnızca gönderen (kişi veya grup üyesi) silebilir: mesajı gönderen kişiye ait olmalı
        const cid = d.gid ? "g:" + d.gid : rid;
        const l = msgs[cid] || [];
        const m = l.find(x => x.id === d.mid);
        // yalnızca mesajın gerçek göndereni silebilir (senderId ile doğrulanır)
        if (m && !m.me && m.senderId === rid) {
          m.deleted = true; m.text = ""; m.type = "text"; m.name = "";
          saveAll(); if (S.activeChat === cid) renderMessages();
        }
        break;
      }
      case "pin": {
        const list = msgs[d.gid ? "g:" + d.gid : rid] || [];
        const m = list.find(x => x.id === d.mid); if (m) { m.pinned = !!d.on; saveAll(); if (S.activeChat === (d.gid ? "g:" + d.gid : rid)) renderMessages(); }
        break;
      }
      case "react": {
        const rcid = d.gid ? "g:" + d.gid : rid;
        const rl = msgs[rcid] || [];
        const rm = rl.find(z => z.id === d.mid);
        if (rm) { reactSet(rm, rid, d.emoji || ""); saveAll(); if (S.activeChat === rcid) renderMessages(); }
        break;
      }
      case "typing": if (isBlocked(rid)) break; S.typing[rid] = Date.now(); if (S.activeChat === rid) renderTyping(); break;
      case "loc": if (contacts[rid]) { contacts[rid].loc = { lat: d.lat, lng: d.lng, addr: d.addr, ts: d.ts }; save("p2p_contacts", contacts); renderAll(); if (S.activeChat === rid) renderChatHead(); } break;
      case "gcreate": {
        const had = !!groups[d.gid];
        if (!had && groups[d.gid]) {}
        groups[d.gid] = { id: d.gid, name: d.name, avatar: d.avatar || "", members: d.members || [], created: d.ts || Date.now(),
          creator: d.creator || (groups[d.gid] && groups[d.gid].creator) || rid, admins: d.admins || (groups[d.gid] && groups[d.gid].admins) || [] };
        save("p2p_groups", groups); ensureConnForGroup(d.members);
        if (!had) {
          // gruba ilk kez eklenirken gizlilik bildirimi
          if (window.P2PGroupConsent) window.P2PGroupConsent(d.name);
          else toast("Gruba eklendiniz: " + d.name, "ok");
        }
        if (S.activeChat === "g:" + d.gid) renderChatHead();
        renderAll();
        break;
      }
      case "gmsg": recvGroup(rid, d); break;
      case "read": onRead(rid, d); break;
      case "status-reply": onStatusReply(rid, d); break;
      case "status-start": case "status-chunk": case "status-end": onStatusChunk(rid, d); break;
      case "status-hello": case "status-sync": onStatusHello(rid, d); break;
      case "status-sync-items": onStatusHello(rid, d); break;
      case "status-hello-ack": onStatusHelloAck(rid, d); break;
      case "status-get": {
        (async () => {
          const rec = await haveStatus(d.sid);
          if (rec) sendStatusChunked(rid, rec).catch(() => {});
        })();
        break;
      }
      case "status-del": {
        (async () => {
          const rec = await haveStatus(d.sid);
          if (rec && rec.owner !== P.id && window.P2PFeat) { await window.P2PFeat.dbPut(Object.assign({}, rec)); }
          if (window.P2PFeat && window.P2PFeat.purgeExpired) { window.P2PFeat.purgeExpired(); window.P2PFeat.renderStatusTab(); }
        })();
        break;
      }
      case "status-view": case "status-react": case "status-comment": {
        if (window.P2PFeat && window.P2PFeat.mergeInteraction) {
          const kind = d.t === "status-view" ? "view" : d.t === "status-react" ? "react" : "comment";
          window.P2PFeat.mergeInteraction(kind, d.sid, { by: d.from || rid, emoji: d.emoji, text: d.text, ts: d.ts });
        }
        break;
      }
      case "cancel-req": {
        if (window.P2PDiscover && window.P2PDiscover.onCancelReq) window.P2PDiscover.onCancelReq(rid);
        break;
      }
      case "loc-stop": {
        const cid = d.gid ? "g:" + d.gid : rid;
        const l = msgs[cid] || [];
        const m = l.find(z => z.id === d.mid);
        if (m) { m.live = false; m.stoppedAt = d.ts; saveAll(); if (S.activeChat === cid) renderMessages(); }
        break;
      }
      case "loc-card": {
        const cid = d.gid ? "g:" + d.gid : rid;
        if(suppressed(cid, d.ts, d.mid)) break;
        const list = msgs[cid] = msgs[cid] || [];
        let m = list.find(x => x.id === d.mid);
        if (!m) { m = { id: d.mid, me: false, senderId: rid, type: "loc", live: true, ts: d.ts || Date.now(), liveUntil: d.liveUntil }; list.push(m); }
        if (d.once) { m.once = true; m.live = false; }
        m.lat = d.lat; m.lng = d.lng; m.addr = d.addr; if (!d.once) m.live = Date.now() < (d.liveUntil || 0);
        saveAll(); if (S.activeChat === cid) renderMessages();
        break;
      }
      case "ginv": try { if (window.P2PGroupV2 && P2PGroupV2.onInvite) P2PGroupV2.onInvite(d, rid); } catch (e) {} break;
      case "gkick": onGroupKick(rid, d); break;
      case "grole": onGroupRole(rid, d); break;
      case "fstart": S.inc[d.tid] = { from: rid, meta: d, parts: [], got: 0 }; break;
      case "fchunk": { const i = S.inc[d.tid]; if (!i) return; i.parts[d.i] = d.data; i.got++; if (S.activeChat === (i.meta.chatId || rid)) progressBar(d.tid, i.got, i.meta.total, i.meta.name); break; }
      case "fend": finFile(rid, d); break;
      case "call": onIncomingCall(rid, d); break;
      case "call-ok": onCallAccepted(rid, d); break;
      case "call-no": if (CALL.on) toast(T("busy"), "err"); break;
      case "call-end": if (CALL.on && CALL.cid === d.cid) endCall(false); break;
      case "call-roster": onRoster(rid, d); break;
      case "call-chat": if (d.cid === CALL.cid) addCallChat(d.name, d.text, false); break;
      case "call-hand": if (d.cid === CALL.cid) setHand(d.from, d.on, d.name); break;
      default: if (window.P2PExt) { try { window.P2PExt(d.t, rid, d); } catch (e) {} } break;
    }
  }

  /* ---------------- kişi ekleme ---------------- */
  async function addByPhone(phone) {
    if (!phone) return;
    const target = await phoneToId(phone);
    if (!target) return toast("Geçerli bir telefon numarası girin", "err");
    if (target === P.id) return toast(T("selfErr"), "err");
    if (contacts[target]) return toast(T("already"), "err");
    requestConnect(target);
  }
  /* ---- Madde 11: rehber eşleştirme (SHA-256 hash) + SMS davet ---- */
  const INVITE_URL = "https://github.com/lkrknc-commits/metodis-chat/releases/latest/download/metodis.apk";
  async function hashPhone(phone) {
    const norm = String(phone || "").replace(/[^0-9]/g, "");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("p2psmartchat:v2:" + norm));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  // rehberdeki numaraları hash'le; uygulamayı kullananları (kimliği eşleşenleri) listele, diğerlerine SMS daveti
  async function matchContacts(phones) {
    const out = { onApp: [], invite: [] };
    for (const raw of phones) {
      const norm = String(raw || "").replace(/[^0-9]/g, ""); if (norm.length < 6) continue;
      const id = await phoneToId(raw);
      if (id && id !== P.id) out.onApp.push({ phone: raw, id, known: !!contacts[id] });
      else if (id === P.id) continue;
      else out.invite.push({ phone: raw });
    }
    return out;
  }
  function smsInviteHref(phone) {
    const body = "P2P Smart Chat'i indir: " + INVITE_URL;
    return "sms:" + String(phone).replace(/\s/g, "") + "?body=" + encodeURIComponent(body);
  }
  // Rehber API yoksa (Android WebView dahil) manuel numara girişi / yapıştırma kutusu göster
  function showManualPhoneBox() {
    const box = $("manualPhoneBox"); if (!box) return;
    box.classList.remove("hidden");
    $("manualPhoneInput").focus();
  }
  async function runManualPhones() {
    const raw = ($("manualPhoneInput").value || "");
    const phones = raw.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
    if (!phones.length) return toast("En az bir numara girin", "err");
    renderContactMatches(await matchContacts(phones), null);
  }
  async function importContacts() {
    /* Capacitor APK: Rehber ekranini ac (toplu okuma + eslestirme + SMS daveti) */
    try {
      if (window.P2PRehber && typeof window.P2PRehber.ac === "function" &&
          window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Contacts) {
        try { closeModal("addContactModal"); } catch (e) {}
        window.P2PRehber.ac();
        return;
      }
    } catch (e) {}
    if (!("contacts" in navigator) || !navigator.contacts || !navigator.contacts.select) return showManualPhoneBox();
    try {
      const picked = await navigator.contacts.select(["tel", "name"], { multiple: true });
      const phones = picked.flatMap(c => c.tel || []);
      renderContactMatches(await matchContacts(phones), picked);
    } catch (e) { showManualPhoneBox(); }
  }
  function renderContactMatches(res, picked) {
    const box = $("contactMatchList"); if (!box) return;
    box.innerHTML = "";
    res.onApp.forEach(r => {
      const li = document.createElement("li"); li.className = "pick-row";
      li.innerHTML = '<span class="nm">' + esc(r.phone) + (r.known ? " (zaten kişi)" : "") + '</span>' +
        (r.known ? "" : '<button class="btn primary xs">Ekle</button>');
      const b = li.querySelector("button"); if (b) b.onclick = () => requestConnect(r.id);
      box.appendChild(li);
    });
    res.invite.forEach(r => {
      const li = document.createElement("li"); li.className = "pick-row";
      li.innerHTML = '<span class="nm">' + esc(r.phone) + "</span>" +
        '<a class="btn ghost xs" href="' + esc(smsInviteHref(r.phone)) + '">📲 SMS ile Davet Et</a>';
      box.appendChild(li);
    });
    if (!res.onApp.length && !res.invite.length) box.innerHTML = '<li class="empty-list">Eşleşen kişi yok</li>';
  }
  window.P2PContacts = { matchContacts, smsInviteHref, importContacts, runManualPhones, INVITE_URL,
    requestById: id => requestConnect(id) };

  function requestConnect(id) {
    if (!S.peer || !S.peer.open) return toast("Ağ hazır değil", "err");
    try { if (window.P2PDiscover && window.P2PDiscover.recordOutgoing) window.P2PDiscover.recordOutgoing(id); } catch (e) {}
    const c = S.peer.connect(PREFIX + id, { reliable: true, serialization: "json" });
    let done = false;
    const timer = setTimeout(() => { if (!done) { toast(T("notFound"), "err"); try { c.close(); } catch (e) {} } }, 15000);
    c.on("open", () => {
      done = true; clearTimeout(timer);
      try { setTimeout(() => window.__p2pStatusHello(id), 900); } catch (e) {}
      if (!S.conns[id]) attachConn(c);
      S.conns[id] = c;
      c.send({ t: "req", id: P.id, nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status });
      toast(T("reqSent"), "ok");
    });
    c.on("error", () => { clearTimeout(timer); toast(T("notFound"), "err"); });
  }
  function showReq(r) { S.pendingReq = r; $("reqName").textContent = r.nick; paintAvatar($("reqAvatar"), r.avatar, r.nick); openModal("incomingReqModal"); }

  /* ---------------- sohbet listesi ---------------- */
  function chatListArr() {
    const out = [];
    Object.keys(contacts).forEach(id => {
      const c = contacts[id], list = (msgs[id] || []).filter(m => !suppressed(id, m.ts, m.id, m.cloudId)), last = list[list.length - 1];
      const _cl = chatClearedCut(id);
      if (_cl && (!last || (Number(last.ts) || 0) <= _cl)) return; /* sohbet silindi: kisi durur, yeni mesaj gelince sohbet yeniden gorunur */
      const _del = isDeletedContact(id);
      out.push({ chatId: id, name: _del ? "Silinen hesap" : (c.nick || id), avatar: _del ? "icons/deleted.png" : c.avatar, isGroup: false, ts: last ? last.ts : (c.ts || 0),
        preview: last ? previewOf(last) : "Yeni sohbet", unread: unread[id] || 0, online: _del ? false : online(id), status: c.status });
    });
    /* Engellenen kişiler: "Blocked user" satırı olarak listede kalır */
    Object.keys(blocked).forEach(id => {
      const b = blocked[id] || {};
      out.push({ chatId: id, name: (blocked[id] && (blocked[id].nick || blocked[id].id)) || id, avatar: "icons/deleted.png", isGroup: false, ts: b.ts || 0,
        preview: "Engellendi", unread: 0, online: false, status: "available", blocked: true });
    });
    /* Gruplar yalnızca Topluluklar sekmesinde görünür (Sohbetler listesine eklenmez). */
    // çevrimiçi kişiler her zaman en üstte; sonra son etkinliğe göre
    return out.sort((a, b) => (b.online === true) - (a.online === true) || b.ts - a.ts);
  }
  function previewOf(m) {
    if (m.type === "file") return (m.mime || "").startsWith("image/") ? "📷 Fotoğraf" : (m.mime || "").startsWith("audio/") ? "🎤 Ses kaydı" : "📎 " + m.name;
    return (m.me ? "Siz: " : "") + (m.text || "").slice(0, 60);
  }
  // durum halkası (senkron, dasharray tabanlı)
  function statusRingHTML(total, seen) {
    total = Math.max(1, Math.min(10, total || 1));
    const size = 54, r = size / 2 - 3, cx = size / 2, cy = size / 2;
    const circ = 2 * Math.PI * r;
    const seg = circ / total, gap = total === 1 ? 0 : Math.min(circ * 0.06, 6);
    let parts = "";
    for (let i = 0; i < total; i++) {
      const color = i < (seen || 0) ? "#8b96a8" : "#25d366";
      if (total === 1) { parts += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="3"/>'; continue; }
      parts += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="3" ' +
        'stroke-linecap="round" stroke-dasharray="' + Math.max(1, seg - gap).toFixed(2) + ' ' + circ.toFixed(2) + '" ' +
        'transform="rotate(' + (-90 + i * (360 / total)).toFixed(2) + ' ' + cx + ' ' + cy + ')"/>';
    }
    return '<div class="chat-ring" style="position:absolute;inset:-3px;width:calc(100% + 6px);height:calc(100% + 6px);pointer-events:none">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '" width="100%" height="100%">' + parts + "</svg></div>";
  }
  function renderChatList() {
    const ul = $("chatList"); if (!ul) return;
    let arr = chatListArr();
    const q = S.search.trim().toLowerCase();
    if (q) arr = arr.filter(c => (c.name || "").toLowerCase().includes(q) || (c.preview || "").toLowerCase().includes(q) ||
      (c.isGroup && (groups[c.chatId.slice(2)] || { members: [] }).members.some(mid => ((profOf(mid).nick || "") + "").toLowerCase().includes(q))));
    ul.innerHTML = "";
    if (!arr.length) { ul.innerHTML = '<li class="empty-list">' + T("noChats") + "</li>"; return; }
    arr.forEach(c => {
      const li = document.createElement("li");
      li.className = "chat-item" + (S.activeChat === c.chatId ? " active" : "");
      li.dataset.cid = c.chatId;
      const s = c.isGroup ? null : st(c.status);
      const _pst = (window.__p2pCloudState || {})[c.chatId] || (c.online ? "on" : "off");
      const _pcol = _pst === "busy" ? "#ef4444" : _pst === "bg" ? "#f59e0b" : _pst === "on" ? "#34d399" : "#6b7a93";
      if (c.blocked) {
        li.classList.add("chat-blocked");
        li.innerHTML =
          '<div class="avatar blk-av">' + blockedAvatarHTML() + "</div>" +
          '<div class="body"><div class="top-line"><span class="name">Blocked user</span>' +
          '<span class="time">' + (c.ts ? dayLabel(c.ts) : "") + "</span></div>" +
          '<div class="top-line"><span class="preview">Engellendi</span></div></div>';
        li.addEventListener("click", () => openBlockedProfile(c.chatId));
        ul.appendChild(li);
        return;
      }
      li.innerHTML =
        '<div class="avatar">' + (c.avatar ? '<img src="' + esc(c.avatar) + '" alt="">' : '<div class="avatar-fallback">' + esc((c.name || "?").slice(0, 1).toUpperCase()) + "</div>") +
        (c.isGroup ? "" : '<i class="chat-dot" style="background:' + _pcol + '"></i>') + "</div>" +
        '<div class="body"><div class="top-line"><span class="name">' + esc(c.name) + (c.isGroup ? " 👥" : "") + "</span>" +
        '<span class="time">' + (c.ts ? dayLabel(c.ts) : "") + "</span></div>" +
        '<div class="top-line"><span class="preview">' + esc(c.preview) + "</span>" +
        (c.unread ? '<span class="badge">' + (c.unread > 99 ? "99+" : c.unread) + "</span>" : "") + "</div></div>";
      // izlenmemiş durum varsa avatar etrafına kesik halka
      try {
        const ringMap = JSON.parse(localStorage.getItem("p2p_status_ring") || "{}");
        const info = ringMap[c.chatId];
        if (info && info.total && li.querySelector(".avatar")) {
          li.querySelector(".avatar").insertAdjacentHTML("beforeend", statusRingHTML(info.total, info.seen));
        }
      } catch (e) {}
      li.addEventListener("click", () => openChat(c.chatId));
      ul.appendChild(li);
    });
    // durum halkalarını listeye uygula (features modülü)
    try { if (window.P2PFeat && window.P2PFeat.decorateChatRings) window.P2PFeat.decorateChatRings(); } catch (e) {}
  }

  /* ---------------- sohbet açma ---------------- */
  function chatMeta(cid) {
    if (cid.indexOf("g:") === 0) {
      const g = groups[cid.slice(2)];
      return g ? { name: g.name, avatar: g.avatar, isGroup: true, members: g.members } : { name: "Grup", isGroup: true, members: [] };
    }
    const c = contacts[cid] || { id: cid, status: "available" };
    var __ad = String(c.nick || "").trim();
    if (!__ad || __ad === cid || /^[0-9a-f]{8,}$/i.test(__ad.replace(/-/g, "")) || __ad === "Bir kişi") {
      __ad = "Kişi";
      try { if (typeof kimlikDoldur === "function") setTimeout(function () { try { kimlikDoldur(cid, {}, c.profileId); } catch (e0) {} }, 0); } catch (e1) {}
    }
    return { name: __ad, avatar: c.avatar, isGroup: false, members: [cid], status: c.status, loc: c.loc, slogan: c.slogan };
  }
  function openChat(cid) {
    if (blocked[cid]) { openBlockedProfile(cid); return; }
    if (isDeletedContact(cid)) { openDeletedProfile(); return; }
    try { if (String(cid||'').indexOf('g:')===0) ensureConnForGroup((groups[String(cid).slice(2)]||{}).members||[]); } catch (e) {}
    try { window.__p2pActiveChat = cid; var _aIds = [String(cid)]; try { var _ac = (typeof contacts === "object" && contacts && contacts[cid]) || {}; var _ak = ["profileId","profile_id","uid","peerUid","pid"]; for (var _ai=0;_ai<_ak.length;_ai++){ var _av=_ac[_ak[_ai]]; if(_av) _aIds.push(String(_av)); } } catch (e2) {} window.__p2pActiveChatIds = _aIds; } catch (e) {}
    S.activeChat = cid; S.replyTo = null; hideReply();
    try { chatSearchReset(); } catch (e) {}
    unread[cid] = 0; save("p2p_unread", unread);
    try { if (window.P2PRefreshBadge) setTimeout(window.P2PRefreshBadge, 300); } catch (e) {}
    markRead(cid);
    $("emptyState").classList.add("hidden"); $("chatView").classList.remove("hidden");
    $("chatPane").classList.add("mobile-open");
    const m = chatMeta(cid);
    renderChatHead(); renderMessages(); renderSchedStrip(); renderChatList();
    try { var _mb = $("messages"); if (_mb) { _mb.__pinOn = true; pinBottom(_mb); setTimeout(function () { try { _mb.__pinOn = true; pinBottom(_mb); } catch (e) {} }, 380); } } catch (e) {}
    if (!m.isGroup && !online(cid)) connectTo(cid);
    setTimeout(() => $("msgInput").focus(), 80);
  }
  /* grup/sohbet doğrudan açma köprüsü (features openChatWith kullanır) */
  try {
    window.__p2pOpenChat = function (cid) {
      cid = String(cid || "");
      if (!cid) return false;
      try { var _cb = document.querySelector('#tabBar [data-tab="chats"]'); if (_cb && !_cb.classList.contains("active")) _cb.click(); } catch (e) {}
      try { openChat(cid); return S.activeChat === cid; } catch (e) { return false; }
    };
  } catch (e) {}
  // Okundu: sohbet açıkken karşı tarafın mesajlarını okundu işaretle, gönderene bildir
  function markRead(cid) {
    if (!P || P.presence === "invisible") return;   // görünmez modda okundu bilgisi gönderilmez
    const list = msgs[cid] || []; const ids = [];
    list.forEach(x => { if (!x.me && !x.readSent) { x.readSent = true; ids.push(x.id); } });
    if (!ids.length) return;
    saveAll();
    if (cid.indexOf("g:") === 0) return;            // grupta okundu bilgisi şimdilik yalnızca kişi sohbetinde
    sendTo(cid, { t: "read", ids: ids });
  }
  // alıcıda: durum medyasını IndexedDB'ye 24 saatlik süreyle kaydet
  // durum sahibi: izleyen/reaksiyon/yorum → sohbette durum alıntılı mesaj
  /* ---------- durum tepkisi: sohbette durum karti ---------- */
  function scEnsureCSS() {
    if (document.getElementById("scCardCss")) return;
    var s = document.createElement("style"); s.id = "scCardCss";
    s.textContent =
      ".scard{max-width:250px;border-radius:14px;overflow:hidden;background:rgba(255,255,255,.05);border:1px solid rgba(120,150,200,.28)}" +
      ".scard .scard-media{display:block;width:100%;max-height:300px;object-fit:cover;background:#0b1220}" +
      ".scard .scard-ph{padding:26px 12px;text-align:center;color:#9aa9c2;font-size:13px}" +
      ".scard .scard-text{padding:12px;font-size:14px;line-height:1.35;color:#e8eefb;white-space:pre-wrap}" +
      ".scard .scard-cap{padding:8px 10px;font-size:12.5px;color:#cfe0f7;border-top:1px solid rgba(120,150,200,.18)}" +
      ".scard .scard-foot{padding:7px 10px;font-size:11.5px;font-weight:650;color:#8fd0ff;background:rgba(80,150,255,.10);border-top:1px solid rgba(120,150,200,.18)}" +
      ".scard .scard-cmt{padding:8px 10px;font-size:13px;color:#e8eefb;border-top:1px solid rgba(120,150,200,.18)}" +
      ".scard .scard-dead{display:flex;align-items:center;gap:10px;padding:14px 12px}" +
      ".scard .scard-dead-ico{font-size:22px;opacity:.75}" +
      ".scard .scard-dead b{display:block;font-size:13px;color:#cfe0f7}" +
      ".scard .scard-dead span{display:block;font-size:11.5px;color:#8b96a8;margin-top:2px}" +
      ".msg-row.sc-jump .bubble{outline:2px solid #4da3ff;outline-offset:2px;box-shadow:0 0 0 4px rgba(77,163,255,.20);border-radius:14px}" +
      "#scBanner{position:fixed;left:12px;right:12px;top:12px;z-index:9998;display:flex;gap:10px;align-items:center;padding:11px 13px;border-radius:14px;background:#16233a;border:1px solid rgba(120,150,200,.4);box-shadow:0 12px 30px rgba(0,0,0,.5);cursor:pointer}" +
      "#scBanner .scb-ico{font-size:19px}#scBanner .scb-txt{flex:1;min-width:0}" +
      "#scBanner .scb-txt b{display:block;font-size:13px;color:#eaf2ff}" +
      "#scBanner .scb-txt span{display:block;font-size:11.8px;color:#9fb2cc;margin-top:2px}";
    document.head.appendChild(s);
  }
  /* --- durum karti: imzali URL cozumle + gonderen adi --- */
  function scSign(cid, m) {
    try {
      if (!m || m.type !== "status" || !m.sc) return;
      var st = m.sc;
      if (st.url || !st.path) return;
      if (!(window.P2PCloud && window.P2PCloud.signedUrl)) return;
      if (!cid) { try { cid = S.activeChat || ""; } catch (e0) { cid = ""; } }
      st._try = (st._try || 0) + 1;
      if (st._try > 3) return;
      window.P2PCloud.signedUrl(st.path).then(function (u) {
        if (!u) return;
        st.url = u;
        try { saveAll(); } catch (e1) {}
        try { if (cid && S.activeChat === cid) renderMessages(); } catch (e2) {}
      }).catch(function () {});
    } catch (e) {}
  }
  function scContactName(cid, d, n) {
    try {
      d = d || {};
      var nick = d.nick || d.name || "";
      if (!nick && n && n.title) {
        var t = String(n.title).trim();
        if (t && t !== "Bir kişi" && !/^[0-9a-f]{6,}$/i.test(t.replace(/-/g, ""))) nick = t;
      }
      if (!nick && !d.avatar && !d.username) return;
      var c = contacts[cid] || { id: cid };
      var cur = c.nick || "";
      if (nick && (!cur || cur === cid || cur === "Bir kişi" || cur === "Kişi" || /^[a-f0-9-]{8,}$/i.test(cur))) c.nick = nick;
      if(d.username) c.username=d.username;
      if (d.avatar) c.avatar = d.avatar;
      contacts[cid] = c;
      try { save("p2p_contacts", contacts); } catch (e1) {}
    } catch (e) {}
  }


  /* ---- push/kuyruk: eksik profil kimligini ve adini tamamla ----
     Sohbet anahtari (cid) ile profil UUID'si ayni sey olmak zorunda degil.
     Bu yardimci: 1) contacts[cid].profileId alanini doldurur,
     2) ad/fotograf yoksa ya da yerine UUID yaziliyorsa buluttan ceker. */
  function uuidMu(x){ return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(x||"").trim()); }
  /* profilesByIds: {uuid: profil} haritasi dondurur (cloud.js satir 258).
     Eski kod dizi saniyordu; bu yuzden ad/avatar hic gelmiyordu. */
  function profilTek(rows, aranan) {
    try {
      if (!rows) return null;
      var key = String(aranan || "").trim();
      if (Array.isArray(rows)) {
        for (var i = 0; i < rows.length; i++) { var q = rows[i]; if (q && (!key || String(q.id) === key)) return q; }
        return key ? null : (rows[0] || null);
      }
      if (rows.data) {
        var d = rows.data;
        if (Array.isArray(d)) {
          for (var j = 0; j < d.length; j++) { var w = d[j]; if (w && (!key || String(w.id) === key)) return w; }
          return key ? null : (d[0] || null);
        }
        if (d && typeof d === "object") return d;
      }
      if (typeof rows === "object") {
        if (key && rows[key]) return rows[key];
        var ks = Object.keys(rows); if (!ks.length) return null;
        if (key) return null;
        for (var m = 0; m < ks.length; m++) { var v = rows[ks[m]]; if (v && typeof v === "object") return v; }
      }
    } catch (e) {}
    return null;
  }
  function kimlikDoldur(cid, kaynak, ipucu) {
    try {
      if (!cid) return;
      kaynak = kaynak || {};
      var c = contacts[cid] || (contacts[cid] = { id: cid });
      var pid = ipucu || kaynak.sender_id || kaynak.profileId || kaynak.actor_id || kaynak.from || kaynak.uid || c.profileId || "";
      pid = String(pid || "").trim();
      /* cid kendisi bir UUID ise ve ayri profil yoksa cid profildir */
      if (!pid && uuidMu(cid)) pid = cid;
      if (pid && uuidMu(pid) && c.profileId !== pid) { c.profileId = pid; }
      var nick = String(c.nick || "").trim();
      var eksik = !nick || nick === cid || /^[0-9a-f-]{8,}$/i.test(nick) || nick === "Bir kişi" || nick === "Kişi";
      if (!eksik && c.avatar) return;
      var CL = window.P2PCloud;
      if (!CL || typeof CL.profilesByIds !== "function") return;
      var aranan = [];
      if (pid) aranan.push(pid);
      if (uuidMu(kaynak.sender_id) && aranan.indexOf(kaynak.sender_id) < 0) aranan.push(kaynak.sender_id);
      if (!aranan.length) return;
      Promise.resolve(CL.profilesByIds(aranan)).then(function (rows) {
        try { if (window.P2PMask && (!rows || (Array.isArray(rows) && !rows.length))) window.P2PMask.markDeleted(aranan[0]); } catch (eD) {}
        try { if (!rows || (Array.isArray(rows) && !rows.length)) markDeletedId(cid); } catch (eD2) {}
        var r = profilTek(rows, pid) || {};
        var cc = contacts[cid] || (contacts[cid] = { id: cid });
        var ad = r.full_name || r.nick || r.username || "";
        if (ad && (!cc.nick || cc.nick === cid || /^[0-9a-f-]{8,}$/i.test(String(cc.nick)))) cc.nick = ad;
        if (r.username) cc.username = cc.username || r.username;
        if (r.avatar_url) cc.avatar = r.avatar_url;
        if (r.id) cc.profileId = cc.profileId || r.id;
        contacts[cid] = cc;
        try { save("p2p_contacts", contacts); } catch (e1) {}
        try { renderAll(); if (S.activeChat === cid) { renderChatHead && renderChatHead(); renderMessages(); } } catch (e2) {}
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---- push/kuyruk: profil UUID'sini sohbet anahtarina cevir ---- */
  function profilAnahtari(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    try { if (contacts[s]) return s; } catch (e) {}
    try {
      for (var k in contacts) {
        var c = contacts[k] || {};
        if (c.profileId && String(c.profileId) === s) return k;
      }
    } catch (e) {}
    return s;
  }
  function profilDoldur(cid, d) {
    try {
      d = d || {};
      var c = contacts[cid];
      var eksik = !c || !c.nick || c.nick === cid || /^[a-f0-9-]{8,}$/i.test(c.nick);
      var pid = d.profileId || d.actor_id || d.from || d.sender_id || (c && c.profileId) || "";
      if (!eksik || !pid) return;
      var CL = window.P2PCloud;
      if (!CL || typeof CL.profilesByIds !== "function") return;
      Promise.resolve(CL.profilesByIds([pid])).then(function (rows) {
        var r = profilTek(rows, pid);
        if (!r) return;
        var cc = contacts[cid] || { id: cid };
        var nick = r.nick || r.full_name || r.username || "";
        if (nick && (!cc.nick || cc.nick === cid || /^[a-f0-9-]{8,}$/i.test(cc.nick))) cc.nick = nick;
        if (r.username) cc.username = r.username;
        if (r.avatar_url && !cc.avatar) cc.avatar = r.avatar_url;
        cc.profileId = cc.profileId || pid;
        contacts[cid] = cc;
        try { save("p2p_contacts", contacts); } catch (e) {}
        try { renderChatList(); } catch (e) {}
        try { if (S.activeChat === cid) renderChatHead(); } catch (e) {}
      }).catch(function () {});
    } catch (e) {}
  }

  function statusCardHTML(x) {
    scEnsureCSS();
    var sc = x.sc || {}, sr = x.sr || {};
    var exp = sc.exp || 0, dead = exp > 0 && exp <= Date.now();
    var h = '<div class="scard" data-scard="1">';
    if (dead) {
      h += '<div class="scard-dead"><div class="scard-dead-ico">\uD83D\uDD53</div><div><b>S\u00fcresi dolmu\u015f durum</b><span>24 saat sonra kald\u0131r\u0131ld\u0131</span></div></div>';
    } else if (sc.kind === "video" && sc.url) {
      h += '<video class="scard-media" src="' + esc(sc.url) + '" controls playsinline preload="metadata"></video>';
    } else if (sc.url) {
      h += '<img class="scard-media" src="' + esc(sc.url) + '" alt="">';
    } else if (sc.text) {
      h += '<div class="scard-text">' + esc(sc.text) + '</div>';
    } else if (sc.path) {
      h += '<div class="scard-ph">\u23F3 Durum y\u00FCkleniyor\u2026</div>';
      try { setTimeout(function () { try { scSign("", x); } catch (eS) {} }, 0); } catch (eS2) {}
    } else {
      h += '<div class="scard-ph">\uD83D\uDDBC Durum</div>';
    }
    if (!dead && sc.kind !== "text" && sc.text) h += '<div class="scard-cap">' + esc(sc.text) + '</div>';
    h += '<div class="scard-foot">Durumunuza ' + (sr.emoji ? 'tepki ' + esc(sr.emoji) : 'yorum') + '</div>';
    if (sr.text) h += '<div class="scard-cmt">\uD83D\uDCAC ' + esc(sr.text) + '</div>';
    return h + '</div>';
  }
  function scMiss(cid) {
    try {
      if (!cid || S.activeChat !== cid) return;
      var box = $("messages"); if (!box) return;
      if (box.querySelector(".sc-miss")) return;
      var w = document.createElement("div"); w.className = "msg-row sc-miss";
      w.innerHTML = '<div class="bubble" style="opacity:.9"><b>Durum tepkisi yüklenemedi</b>' +
        '<div style="font-size:12px;opacity:.8;margin-top:4px">Bildirim geldi ama içerik sunucudan alınamadı. Dokun → yenile.</div></div>';
      w.onclick = function () {
        try { w.remove(); } catch (e) {}
        try { if (window.__p2pPullQueue) window.__p2pPullQueue(); } catch (e) {}
        try { if (window.__p2pPullNotif) window.__p2pPullNotif({ all: true }); } catch (e) {}
        setTimeout(function () { try { if (window.__p2pPullNotif) window.__p2pPullNotif({ all: true }); } catch (e) {} }, 800);
      };
      box.appendChild(w); box.scrollTop = box.scrollHeight;
      // Otomatik kurtarma: kuyruk/bildirim senkronu gecikmisse beklemeden cek.
      setTimeout(function () {
        try { if (window.__p2pPullQueue) window.__p2pPullQueue(); } catch (e) {}
        try { if (window.__p2pPullNotif) window.__p2pPullNotif({ all: true }); } catch (e) {}
      }, 350);
      setTimeout(function () {
        try { if (window.__p2pPullNotif) window.__p2pPullNotif({ all: true }); } catch (e) {}
      }, 1600);
    } catch (e) {}
  }
  function jumpToStatusMsg(cid, mid, who) {
    cid = cid ? String(cid).trim() : "";
    who = who ? String(who).trim() : "";
    if (!cid) { try { var ib = document.querySelector('[data-tab="inbox"], #tabInbox'); if (ib) ib.click(); } catch (e) {} return; }
    /* 1) isim: push basligi -> kayit -> profil. Ham uid ASLA basliga yazilmaz */
    var __okName = function (v) {
      v = String(v || "").trim();
      if (!v || v === "Bir kişi") return false;
      if (/^[0-9a-f]{6,}$/i.test(v.replace(/-/g, ""))) return false;
      return true;
    };
    if (!contacts[cid]) {
      contacts[cid] = { id: cid, nick: __okName(who) ? who : "", username: "", avatar: "" };
      try { save("p2p_contacts", contacts); } catch (e) {}
    } else if (__okName(who) && (!__okName((contacts[cid]&&contacts[cid].pname)||'') || (contacts[cid]&&contacts[cid].pname) === contacts[cid].id)) {
    __setProfileName(cid, who);
  } else if (!__okName(contacts[cid].nick)) {
      try { delete contacts[cid].nick; save("p2p_contacts", contacts); } catch (e) {}
    }
    if (!contacts[cid].full) {
      try {
        if (window.P2PCloud && window.P2PCloud.profilesByIds) {
          var pr = window.P2PCloud.profilesByIds([cid]);
          if (pr && pr.then) pr.then(function (map) {
            var p = map && map[cid];
            if (!p) return;
            const ct=contacts[cid] || (contacts[cid]={id:cid});
            if(p.full_name || p.username) __setProfileName(ct.id||cid, p.full_name || ('@'+p.username));
            if(p.username) ct.username=p.username;
            if(p.avatar_url) ct.avatar=p.avatar_url;
            save("p2p_contacts", contacts);
            try { renderChatList(); } catch (e) {}
            try { if (S.activeChat === cid) renderChatHead(); } catch (e) {}
          }).catch(function () {});
        }
      } catch (e) {}
    }
    /* 2) sohbeti ac — dogrudan dene */
    document.querySelector('#tabBar [data-tab="chats"]:not(.active)')?.click();
    var opened = false;
    try { openChat(cid); opened = (S.activeChat === cid); } catch (e) { opened = false; }
    /* 2b) yedek: openChat patlarsa gorunumu yine de ac */
    if (!opened) {
      try {
        S.activeChat = cid; S.replyTo = null;
        var es = $("emptyState"); if (es) es.classList.add("hidden");
        var cv = $("chatView"); if (cv) cv.classList.remove("hidden");
        var cp = $("chatPane"); if (cp) cp.classList.add("mobile-open");
        renderChatHead(); renderMessages(); renderChatList();
        opened = true;
      } catch (e) {}
    }
    /* 3) kuyrugu bosalt (mesaj yoksa gelsin) */
    try { if (window.__p2pPullQueue) window.__p2pPullQueue(); } catch (e) {}
    /* 4) mesaji bul ve vurgula */
    var tries = 0;
    (function look() {
      var row = null;
      try { if (mid) row = document.querySelector('#messages .msg-row[data-mid="' + mid + '"]'); } catch (e) {}
      if (S.activeChat !== cid) return;
      if (!row && !mid) {
        try { var c0 = document.querySelector("#messages .scard"); if (c0) row = (c0.closest && c0.closest(".msg-row")) || c0.parentElement || c0; } catch (e) {}
      }
      if (row) {
        try { if (row.scrollIntoView) row.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
        row.classList.add("sc-jump");
        setTimeout(function () { row.classList.remove("sc-jump"); }, 2800);
        return;
      }
      if (++tries < 20) return setTimeout(look, 400);
      try { var any = document.querySelector("#messages .scard"); if (any && !mid) { try { if (any.scrollIntoView) any.scrollIntoView({ block: "center" }); } catch (e0) {} return; } } catch (e1) {}
      try { scMiss(cid); } catch (e) {}
    })();
  }
  /* Sohbet anahtari secimi: elde birden fazla kimlik varsa, contacts icinde
     GERCEKTEN var olan anahtari tercih et. Boylece profil UUID'si sohbet
     anahtari gibi kullanilmaz. */
  function sohbetAnahtari(q, cid) {
    try {
      q = q || {};
      var cands = [q.chatId, q.cid, q.peer, cid, q.sender_id, q.senderId, q.from, q.actor_id];
      for (var i = 0; i < cands.length; i++) {
        var v = String(cands[i] || "").trim(); if (!v) continue;
        var k = profilAnahtari(v); if (contacts[k]) return k;
      }
      for (var j = 0; j < cands.length; j++) { var v2 = String(cands[j] || "").trim(); if (v2) return profilAnahtari(v2); }
    } catch (e) {}
    return cid || "";
  }
  // Resolve the persisted reaction, not a synthetic card made from the push title.
  let statusTapEpoch=0;
  /* tepki kaydinin FIILEN bulundugu sohbeti bulur; bildirimdeki kimlige guvenmez */
  function tepkiSohbeti(q) {
    try {
      q = q || {};
      var sid = String(q.sid || "").trim();
      var emo = String(q.emoji || q.text || "").trim();
      var best = null;
      var ks = Object.keys(msgs || {});
      for (var i = 0; i < ks.length; i++) {
        var k = ks[i], arr = msgs[k] || [];
        for (var j = 0; j < arr.length; j++) {
          var m = arr[j];
          if (!m || m.type !== "status" || !m.sc) continue;
          if (sid && String(m.sc.sid || "").trim() === sid) return { key: k, msg: m };
          if (!best && emo) {
            var sr = m.sr || {};
            var e2 = String(sr.emoji || sr.text || "").trim();
            if (e2 && e2 === emo && (m.ts || 0) > Date.now() - 30 * 60 * 1000) best = { key: k, msg: m };
          }
        }
      }
      return best;
    } catch (e) { return null; }
  }
  async function resolveStatusTap(cid,ref,title,d,epoch) {
    for(let i=0;!document.getElementById('appScreen')?.classList.contains('active') && i<120;i++){if(epoch!==statusTapEpoch)return;await new Promise(r=>setTimeout(r,250));}
    if(epoch!==statusTapEpoch||!document.getElementById('appScreen')?.classList.contains('active'))return;
    let cl=window.P2PCloud; const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
    let q=d.sid ? d : null, sender=q && sohbetAnahtari(q,cid), key=ref, pid=q && (q.profileId||q.sender_id);
    if (q && q.sid) { try { const _tf = tepkiSohbeti(q); if (_tf) { sender = _tf.key; key = _tf.msg.id; if (!q.path && !q.url && _tf.msg.sc) q = Object.assign({}, _tf.msg.sc, q); } } catch (e) {} }
    if ((!q || !q.sid) && (d.emoji || d.text)) { try { const _tf2 = tepkiSohbeti({ emoji: d.emoji || d.text }); if (_tf2) { q = Object.assign({}, (_tf2.msg.sc || {}), (_tf2.msg.sr || {}), { cap: (_tf2.msg.sc || {}).text }); sender = _tf2.key; key = _tf2.msg.id; } } catch (e) {} }
    if(ref && cid && !d._reactionTap && !q){const normal=(msgs[cid]||[]).find(r=>r.type!=='status'&&(r.id===ref||r.cloudId===ref));if(normal){jumpToStatusMsg(cid,normal.id,title);return;}}
    if(ref && (!q || !q.sid)) {
      for(const id of Object.keys(msgs)){const saved=msgs[id].find(x=>!x.me && x.type==='status' && x.sc && (x.id===ref||x.cloudId===ref));
        if(saved && saved.sc.sid && (saved.sr?.emoji||saved.sr?.text) && (saved.sc.url||saved.sc.path||saved.sc.text)) {q=Object.assign({},saved.sc,saved.sr,{cap:saved.sc.text,ts:saved.ts});sender=id;key=saved.id;break;}}
    }
    if (!q || !(q.url||q.path||q.cap) || !(q.text||q.emoji)) {
      // Prefer an exact persisted message / notification id. Never select a person's latest status.
      for(let attempt=0;attempt<7 && epoch===statusTapEpoch;attempt++) {
        try {
          cl=window.P2PCloud; let c=cl && cl.client(), u=c && await cl.currentUser();
          if(c && u && ref){
            const read=(table,owner,col)=>c.from(table).select('*').eq(owner,u.id).eq(col,ref).limit(1).maybeSingle();
            const tasks=[read('messages','recipient_id','client_msg_id'),read('p2p_notifications','user_id','client_key')];
            if(ref && String(ref).length<160) tasks.push(read('messages','recipient_id','id'),read('p2p_notifications','user_id','id'));
            const results=await Promise.all(tasks.map(t=>Promise.resolve(t).catch(()=>({data:null})))); if(results.some(x=>x.data && x.data.recipient_id && !x.data.meta?.sc && (x.data.id===ref || x.data.client_msg_id===ref) && !d._reactionTap)){const raw=results.map(x=>x.data).find(x=>x?.recipient_id);if(raw&&!suppressed(raw.sender_id,raw.created_at,raw.id,raw.client_msg_id))jumpToStatusMsg(raw.sender_id,raw.client_msg_id||ref,title);return;} const r=results.map(x=>x.data).find(x=>x && ((x.meta&&x.meta.sc&&x.meta.sc.sid)||(x.data&&x.data.sid)));
            if(r){q=Object.assign({},r.meta?r.meta.sc:r.data);sender=r.sender_id||r.actor_id;pid=q.profileId||sender;d._rowId=r.id;key=r.client_msg_id||r.client_key||key;if(!q.emoji&&!q.text)q.text=r.body||'';break;}
          }
        } catch (_) {}
        if(attempt===6 || (!d._reactionTap && !d.message_id && !uuid.test(ref)))break;
        await new Promise(ok=>setTimeout(ok,450*(attempt+1)));
      }
    }
    if(epoch!==statusTapEpoch)return;
    /* sender profil UUID'si olabilir; sohbet anahtari olarak KULLANILMAZ. */
    if(sender){ const _sn=profilAnahtari(sender); if(_sn) sender=_sn; }
    if(!sender && cid) sender=profilAnahtari(cid);
    /* UUID -> peer: profil UUID'si sohbet anahtari DEGILDIR. contacts'ta eslesme
       yoksa cihaz kaydindan gercek peer kimligi alinir; sahte sohbet acilmaz. */
    try{
      var _uuidRe=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
      if(sender && !contacts[sender] && _uuidRe.test(String(sender)) && cl && typeof cl.devicePeers==='function'){
        var _peers=await cl.devicePeers(String(sender)); var _sel='';
        for(var _pi=0;_pi<(_peers||[]).length;_pi++){ if(contacts[_peers[_pi]]){_sel=_peers[_pi];break;} }
        if(!_sel && _peers && _peers.length) _sel=_peers[0];
        if(_sel){
          sender=_sel;
          contacts[_sel]=contacts[_sel]||{id:_sel};
          contacts[_sel].profileId=String(pid||'')||String(contacts[_sel].profileId||'');
          try{save("p2p_contacts",contacts);}catch(_e1){}
          try{renderChatList();}catch(_e2){}
          window.__metodisTapStage='Peer kimligi eslendi';
        }
      }
    }catch(_e0){}
    /* FCM gonderici fonksiyonu repoda yok; data alani bos gelebilir.
       Bu durumda bildirim metni sunucudaki p2p_notifications satirindan kurtarilir. */
    if((!q || !q.sid || !sender) && cl && cl.client && cl.currentUser){
      try{
        var _cc = cl.client(), _uu = await cl.currentUser();
        if(_uu){
          var _nr = await _cc.from('p2p_notifications').select('*').eq('user_id', _uu.id).eq('read', false).order('created_at', {ascending:false}).limit(12);
          var _ns = (_nr && _nr.data) || [];
          var _row = null;
          for(var _i=0;_i<_ns.length;_i++){var _dd=(_ns[_i]&&_ns[_i].data)||{};if(_dd&&_dd.sid&&(_dd.emoji||_dd.text)){_row={row:_ns[_i],dd:_dd};break;}}
          if(_row){var _p=_row.dd;
            q={sid:_p.sid,kind:_p.kind||'image',mime:_p.mime||'',cap:_p.cap||'',exp:Number(_p.exp)||0,path:_p.path||'',url:_p.url||'',text:_p.text||'',emoji:_p.emoji||'',ts:Number(_p.ts)||Date.parse(_row.row.created_at)||Date.now(),nick:_p.nick||'',username:_p.username||'',avatar:_p.avatar||'',profileId:_p.profileId||_p.from||_row.row.actor_id};
            sender=profilAnahtari(_p.from||_row.row.actor_id||cid)||sender;
            pid=q.profileId; key=_row.row.client_key||key; d._rowId=_row.row.id; d.sid=_p.sid;
            window.__metodisTapStage='Sunucu bildiriminden kuruldu';
          }
        }
      }catch(_kx){}
    }
    if(!q && d.sid && sender && (d.emoji||d.text||d._noticeBody)){
      q={sid:d.sid,kind:d.kind||'image',mime:d.mime||'',cap:d.cap||d.caption||'',exp:d.exp||0,path:d.path||'',url:d.url||'',text:d.text||d._noticeBody||'',emoji:d.emoji||'',ts:d.ts||Date.now()};
      window.__metodisTapStage='Kart bildirimden kuruldu';
    }
    if(!q || !sender || !q.sid || !(q.text||q.emoji||d._noticeBody)) {
      if(!d._reactionTap && cid) { jumpToStatusMsg(cid,ref,title);return; }
      window.__metodisTapStage='Eşleşen kayıt bulunamadı'; toast('Durum tepkisi bulunamadı; medya ve gönderen bilgisi eksik.','warn');return;
    }
    if(!q.text&&!q.emoji) q.text=d._noticeBody;
    sender=profilAnahtari(sender);
    if(sender)try{profilDoldur(sender,d);}catch(_){};
    key=(/^sc:/.test(key||'') && key) || (q.ts && 'sc:'+q.sid+':'+q.ts) || key;
    if(!key || suppressed(sender,q.ts,key,ref,d._rowId))return;
    const list=msgs[sender]||(msgs[sender]=[]);let rec=list.find(x=>x.id===key);
    if(!rec){rec={id:key,ts:Number(q.ts)||Date.now(),me:false,senderId:sender};list.push(rec);}
    rec.type='status';rec.sc=Object.assign(rec.sc||{},{sid:q.sid,kind:q.kind||'image',mime:q.mime||'',text:q.cap||'',exp:Number(q.exp)||Date.parse(q.exp)||0,path:q.path||'',url:q.url||''});
    rec.sr={text:q.text===q.emoji?'':(q.text||''),emoji:q.emoji||''};
    if(d._rowId)rec.cloudId=d._rowId;
    if((!q.nick || !q.avatar || !rec.sc.path && !rec.sc.url) && cl && cl.client){try {
      const db=cl.client(), profile=pid||sender;
      const [p,s]=await Promise.all([
        db.from('profiles').select('id,full_name,username,avatar_url').eq('id',profile).maybeSingle(),
        (!rec.sc.path && !rec.sc.url && uuid.test(q.sid)) ? db.from('statuses').select('id,media_type,media_path,caption,expires_at').eq('id',q.sid).maybeSingle():Promise.resolve({data:null})]);
      if(p.data){__setProfileName(sender, p.data.full_name || (p.data.username?('@'+p.data.username):''));q.username=p.data.username||q.username;q.avatar=p.data.avatar_url||q.avatar;}
      if(s.data){rec.sc.path=s.data.media_path;rec.sc.kind=s.data.media_type||rec.sc.kind;rec.sc.text=s.data.caption||rec.sc.text;rec.sc.exp=Date.parse(s.data.expires_at)||rec.sc.exp;}
    }catch(_){} }
    if(epoch!==statusTapEpoch || suppressed(sender,q.ts,key,ref,d._rowId))return;
    window.__metodisTapStage='Kayıt bulundu';
    if(q.username) __setProfileName(sender, '@'+q.username);
    if(q.nick && contacts[sender] && /^(bilinmeyen|unknown|metodis(?: chat)?$)/i.test(contacts[sender].nick||''))__setProfileName(sender, q.nick);
    scContactName(sender,q,null);saveAll();jumpToStatusMsg(sender,key,q.nick||q.username||'');scSign(sender,rec);
    // Re-sign expiring storage links without discarding a working URL on failure.
    if(rec.sc.path && rec.sc.url && cl && (!rec.sc.exp || rec.sc.exp>Date.now()))try {const signed=await cl.signedUrl(rec.sc.path);if(signed && signed!==rec.sc.url){rec.sc.url=signed;saveAll();if(S.activeChat===sender)renderMessages();}} catch(_){}
  }
  window.__p2pOpenChatMsg=function(c,m,w,d){d=d||{};const epoch=++statusTapEpoch;
    if((m && d._noticeBody!==undefined) || d._reactionTap || d.message_id || d.sid || /^sc:/.test(m||'') || (m && !c) || /^[0-9a-f-]{36}$/i.test(m||'')){
      resolveStatusTap(c,m,w,d,epoch).catch(()=>toast('Bildirim alınamadı','warn'));return true;
    }
    jumpToStatusMsg(c,m,w);return true;
  };
  function statusReplyBanner(cid, sr, mid) {
    try {
      scEnsureCSS();
      var old = document.getElementById("scBanner"); if (old) old.remove();
      var who = (contacts[cid] && contacts[cid].nick) || "";
      var el = document.createElement("div"); el.id = "scBanner";
      el.innerHTML = '<div class="scb-ico">\uD83D\uDCAC</div><div class="scb-txt">' + (who ? '<b>' + esc(who) + '</b>' : '') + '<span>' +
        (sr && sr.emoji ? 'durumunuza tepki verdi ' + esc(sr.emoji) : 'durumunuza yorum yapt\u0131') + '</span></div>';
      el.onclick = function () { try { el.remove(); jumpToStatusMsg(cid, mid); } catch (e) {} };
      document.body.appendChild(el);
      setTimeout(function () { var e2 = document.getElementById("scBanner"); if (e2) e2.remove(); }, 12000);
    } catch (e) {}
  }
  function onStatusReply(rid, d) {
    d = d && typeof d === "object" ? d : {};
    /* Keep the conversation peer ID distinct from the profile UUID. On push,
       the payload may carry both; profileId is for profile lookup, not chat key. */
    const cid = sohbetAnahtari(d, profilAnahtari(String(rid || "").trim()));
    if (cid) { try { profilDoldur(cid, d); kimlikDoldur(cid, d, d.profileId || d.sender_id || d.from || d.actor_id); } catch (e0) {} }
    if (!cid) return;
    if(suppressed(cid,d.ts,"sc:"+d.sid+":"+d.ts))return;
    const nick = d.nick || d.name || (d.username ? "@" + d.username : "");
    try {
      if (nick || d.avatar || d.username || d.profileId) {
        contacts[cid] = contacts[cid] || { id: cid };
        if (nick && (!contacts[cid].pname || contacts[cid].pname === cid || contacts[cid].pname === "Kişi" || contacts[cid].pname === "Bir kişi")) __setProfileName(cid, nick);
        if (d.username) contacts[cid].username = d.username;
        if (d.avatar) contacts[cid].avatar = d.avatar;
        if (d.profileId) contacts[cid].profileId = d.profileId;
        try { save("p2p_contacts", contacts); } catch (e1) {}
        try { renderChatList(); } catch (e2) {}
        try { if (S.activeChat === cid) renderChatHead(); } catch (e3) {}
      }
    } catch (e0) {}
    const text = d.text && d.text.length ? d.text : "";
    const snap = { sid: d.sid || "", kind: d.kind || "image", mime: d.mime || "",
      text: d.cap || "", exp: d.exp || 0, path: d.path || "", url: d.url || "" };
    if (!snap.exp) snap.exp = (d.ts || Date.now()) + 86400000;
    const sr = { emoji: d.emoji || "", text: text };
    const mid = "sc:" + (snap.sid || "") + ":" + (d.ts || Date.now());
    const mrec = { id: mid, me: false, senderId: cid, type: "status", ts: d.ts || Date.now(), sc: snap, sr: sr };
    const _dupe = (msgs[cid] || []).some(function (x) { return x && x.id === mid; });
    if (!_dupe) pushMsg(cid, mrec);
    if (snap.path && !snap.url) {
      try {
        if (window.P2PCloud && window.P2PCloud.signedUrl) {
          window.P2PCloud.signedUrl(snap.path).then(function (u) {
            if (!u) return; snap.url = u; saveAll(); if (S.activeChat === cid) renderMessages();
          }).catch(function () {});
        }
      } catch (e) {}
    }
    if (S.activeChat !== cid) { SND.msg(P.sounds && P.sounds.msg); statusReplyBanner(cid, sr, mrec.id); }
    renderAll();
  }
  function onRead(rid, d) {
    const list = msgs[rid] || [];
    let changed = false;
    list.forEach(x => { if (x.me && !x.read && (d.ids || []).indexOf(x.id) >= 0) { x.read = true; changed = true; } });
    if (changed) { saveAll(); if (S.activeChat === rid) renderMessages(); }
  }
  function closeChat() {
    S.activeChat = null; try { window.__p2pActiveChat=""; window.__p2pActiveChatIds=[]; } catch (e) {}
    $("chatView").classList.add("hidden"); $("emptyState").classList.remove("hidden");
    $("chatPane").classList.remove("mobile-open");
  }
  function renderChatHead() {
    const cid = S.activeChat; if (!cid) return;
    const m = chatMeta(cid);
    const sm = st(m.status || "available");
    paintPfp($("chatAvatar"), m.avatar, m.name);
    $("chatName").textContent = m.name;

// __P2P_chatSubProfileNick_v2
try{
  var di = __displayName(cid);
  if(di && di.sub){
    var elSub = $("chatSub");
    if(elSub){
      var cur = String(elSub.textContent||"").trim();
      elSub.textContent = cur ? (di.sub + " · " + cur) : di.sub;
    }
  }
}catch(e){}

    let sub = "";
    if (m.isGroup) {
      sub = m.members.length + " üye · " + m.members.filter(online).length + " çevrimiçi";
    } else {
      var _pstt = (window.__p2pCloudState || {})[cid];
      if (!_pstt) _pstt = online(cid) ? "on" : "off";
      var _ptxt = _pstt === "busy" ? "Meşgul" : _pstt === "bg" ? "Beklemede" : _pstt === "on" ? "Müsait" : "Çevrimdışı";
      sub = '<span class="' + (_pstt !== "off" ? "online" : "") + '">' + (_pstt !== "off" ? "● " : "○ ") + _ptxt + "</span>";
      if (m.slogan) sub += ' · <i style="opacity:.75">' + esc(m.slogan) + "</i>";
    }
    $("chatSub").innerHTML = sub;
    const dot = $("chatStatusDot");
    if (dot) {
      dot.style.background = m.isGroup ? (m.members.some(online) ? "#34d399" : "#6b7a93")
        : (_pstt === "busy" ? "#ef4444" : _pstt === "bg" ? "#f59e0b" : _pstt === "on" ? "#34d399" : "#6b7a93");
      dot.style.display = "block";
    }
    $("chatAvatarBtn").onclick = () => m.isGroup ? renderGroupMgr(cid) : openInfo(cid);
  }

  /* ---------------- mesaj çizimi ---------------- */
  function renderMessages() {
    const cid = S.activeChat, box = $("messages"); if (!cid || !box) return;
    const list = (msgs[cid] || []).filter(m => !m.expiresAt || m.expiresAt > Date.now()).sort((x,y)=>x.ts-y.ts);
    const m = chatMeta(cid);
    box.innerHTML = "";
    list.forEach(x => box.appendChild(bubble(x, m)));
    if (S.typing[cid] && Date.now() - S.typing[cid] < 4000) {
      const t = document.createElement("div"); t.className = "msg-row"; t.innerHTML = '<div class="bubble"><div class="typing"><i></i><i></i><i></i></div></div>';
      box.appendChild(t);
    }
    box.__pinOn = true;
    box.scrollTop = box.scrollHeight;
    try { pinBottom(box); } catch (e) {}
    try { Promise.resolve(hydrate(box)).then(function () { try { pinBottom(box); } catch (e) {} }); } catch (e) {}
    try { csApply(true); } catch (e) {}
  }
  function renderTyping() { renderMessages(); setTimeout(() => { if (S.typing[Object.keys(S.typing)[0]]) renderMessages(); }, 4200); }

  /* ---------------- mesaj reaksiyonlari ---------------- */
  var QUICK_REACTS = ["👍","❤️","😂","🙏"];
  var REACT_LIST = ["👍", "👎", "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔", "❣️", "💕", "💞", "💓", "💗", "💖", "💘", "💝", "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "🙃", "😉", "😌", "😍", "🥰", "😘", "😗", "😙", "😚", "😋", "😛", "😝", "😜", "🤪", "🤨", "🧐", "🤓", "😎", "🥸", "🤩", "🥳", "😏", "😒", "😞", "😔", "😟", "😕", "🙁", "☹️", "😣", "😖", "😫", "😩", "🥺", "😢", "😭", "😤", "😠", "😡", "🤬", "🤯", "😳", "🥵", "🥶", "😱", "😨", "😰", "😥", "😓", "🤗", "🤔", "🤭", "🤫", "🤥", "😶", "😐", "😑", "😬", "🙄", "😯", "😦", "😧", "😮", "😲", "🥱", "😴", "🤤", "😪", "😵", "🤐", "🥴", "🤢", "🤮", "🤧", "😷", "🤒", "🤕", "🤕", "🙏", "👏", "🫶", "🤝", "💪", "👊", "✊", "👌", "🤌", "🤏", "✌️", "🤞", "🤟", "🤘", "🤙", "👈", "👉", "👆", "👇", "☝️", "✋", "🤚", "🖐️", "🖖", "👋", "🙌", "👐", "🤲", "🔥", "✨", "🎉", "🎊", "💯", "✅", "❌", "⭐", "🌟", "💫", "💥", "💦", "💨", "🎈", "🎁", "🏆", "🥇", "🎯", "❤️\u200d🔥", "💬", "💭", "👀", "🧠", "💩", "💀", "👻", "🤖", "🎃", "🍀", "🌹", "🌷", "🌻", "🌸", "💐", "🎵", "🎶", "📌", "⚡", "💡", "🔔", "🔕", "🌈", "☀️"];
  function reactSet(x, key, emoji) {
    x.reacts = x.reacts || {};
    Object.keys(x.reacts).forEach(function (k) {
      var arr = x.reacts[k] || [], i = arr.indexOf(key);
      if (i > -1) arr.splice(i, 1);
      if (!arr.length) delete x.reacts[k];
    });
    if (emoji) { (x.reacts[emoji] = x.reacts[emoji] || []).push(key); }
    if (!Object.keys(x.reacts).length) delete x.reacts;
  }
  function applyReaction(x, emoji) {
    if (!x || !emoji) return;
    var cid = S.activeChat; if (!cid) return;
    x.reacts = x.reacts || {};
    var mine = (x.reacts[emoji] || []).indexOf("me") >= 0;
    var next = mine ? "" : emoji;
    reactSet(x, "me", next);
    saveAll(); renderMessages();
    try {
      if (cid.indexOf("g:") === 0) {
        var g = groups[cid.slice(2)];
        if (g) (g.members || []).forEach(function (m) { if (m !== P.id) sendTo(m, { t: "react", gid: g.id, mid: x.id, emoji: next, ts: Date.now() }); });
      } else sendTo(cid, { t: "react", mid: x.id, emoji: next, ts: Date.now() });
    } catch (e) {}
  }
  function reactPillsHTML(r) {
    var h = '<div class="msg-reacts">';
    Object.keys(r).forEach(function (k) {
      var n = (r[k] || []).length; if (!n) return;
      h += '<span class="react-pill" data-react="' + k + '">' + k + (n > 1 ? '<b>' + n + '</b>' : '') + '</span>';
    });
    return h + '</div>';
  }
  function reactCss() {
    if (document.getElementById("reactCss")) return;
    var st = document.createElement("style"); st.id = "reactCss";
    st.textContent = ".msg-reacts{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 0}"
      + ".react-pill{display:inline-flex;align-items:center;gap:3px;background:rgba(0,0,0,.28);border:1px solid var(--stroke,#2a3a55);border-radius:12px;padding:1px 7px;font-size:15px;line-height:22px;cursor:pointer}"
      + ".react-pill b{font-size:11px;color:var(--fg-dim,#9fb0c8)}"
      + ".msg-actions button[data-act='react']{font-size:15px;line-height:1}"
      + ".msg-actions button[data-act='react-more']{font-weight:700;color:#22c55e;font-size:16px}"
      + ".react-picker-mask{position:fixed;inset:0;background:rgba(0,0,0,.48);z-index:9999;display:flex;align-items:flex-end}"
      + ".react-picker{background:var(--surface,#111a2c);color:var(--fg,#e6edf7);width:100%;max-height:55vh;border-radius:18px 18px 0 0;padding:10px 10px 16px;box-shadow:0 -8px 30px rgba(0,0,0,.55);display:flex;flex-direction:column}"
      + ".rp-head{display:flex;justify-content:space-between;align-items:center;padding:2px 6px 8px;font-size:14px}"
      + ".rp-close{background:none;border:0;color:var(--fg,#e6edf7);font-size:18px;cursor:pointer}"
      + ".rp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;overflow-y:auto;padding:2px}"
      + ".rp-e{font-size:26px;min-height:44px;border:0;background:transparent;border-radius:10px;cursor:pointer}"
      + ".rp-e:active{background:rgba(255,255,255,.14)}";
    document.head.appendChild(st);
  }
  function openReactPicker(x) {
    reactCss();
    var old = document.getElementById("reactPicker"); if (old) old.remove();
    var el = document.createElement("div"); el.id = "reactPicker"; el.className = "react-picker-mask";
    var h = '<div class="react-picker"><div class="rp-head"><b>Reaksiyon seç</b><button type="button" class="rp-close">✕</button></div><div class="rp-grid">';
    REACT_LIST.forEach(function (e) { h += '<button type="button" class="rp-e" data-e="' + e + '">' + e + '</button>'; });
    el.innerHTML = h + '</div></div>';
    document.body.appendChild(el);
    el.addEventListener("click", function (ev) {
      if (ev.target === el || ev.target.closest(".rp-close")) { el.remove(); return; }
      var bt = ev.target.closest(".rp-e");
      if (bt) { var e2 = bt.getAttribute("data-e"); el.remove(); applyReaction(x, e2); }
    });
  }
  /* ---------------- mesaj menüsü: yalnız uzun basma ---------------- */
  function closeAllMsgMenus() {
    document.querySelectorAll(".bubble.menu-open").forEach(function (el) { el.classList.remove("menu-open"); });
  }
  function openMsgMenu(b) {
    document.querySelectorAll(".bubble.menu-open").forEach(function (el) { if (el !== b) el.classList.remove("menu-open"); });
    b.classList.add("menu-open");
    b.__lpFired = Date.now();
  }
  if (!window.__msgMenuDoc) {
    window.__msgMenuDoc = true;
    document.addEventListener("touchstart", function (e) { if (!e.target.closest || !e.target.closest(".bubble.menu-open")) closeAllMsgMenus(); }, { passive: true, capture: true });
    document.addEventListener("mousedown", function (e) { if (!e.target.closest || !e.target.closest(".bubble.menu-open")) closeAllMsgMenus(); });
  }
  /* ---------------- mesaj çizimi ---------------- */
  function bubble(x, cm) {
    const row = document.createElement("div");
    row.className = "msg-row" + (x.me ? " me" : "") + (x.pinned ? " pinned-row" : "");
    row.dataset.mid = x.id;
    const b = document.createElement("div");
    b.className = "bubble" + (x.pinned ? " pinned" : "");
    let h = "";
    if (cm.isGroup && !x.me) h += '<div class="sender">' + esc(x.senderName || "Üye") + "</div>";
    if (x.reply) h += '<div class="quote"><b>' + esc(x.reply.who || "") + "</b><span>" + esc((x.reply.text || "").slice(0, 90)) + "</span></div>";
    if (x.type === "loc") {
      const isOnce = !!x.once || (!x.live && !x.expiresAt);
      const left = x.live && x.expiresAt ? fmtLeft(x.expiresAt - Date.now()) : "";
      if (isOnce) {
        h += '<div class="loc-card loc-once" data-loc="1" data-once="1"><div class="loc-map">🗺️</div><div class="loc-body">' +
          '<div class="loc-title">📍 Konum</div>' +
          '<div class="loc-addr">' + esc(x.addr || (x.lat != null ? Number(x.lat).toFixed(5) + ", " + Number(x.lng).toFixed(5) : "")) + '</div>' +
          '<div class="loc-hint">Haritada açmak için dokun</div>' +
          '</div></div>';
      } else {
        h += '<div class="loc-card" data-loc="1"><div class="loc-map">📍</div><div class="loc-body">' +
          '<div class="loc-title">📍 Canlı Konum' +
            (x.live ? ' <span class="loc-live">Canlı</span>' : ' <span class="loc-ended">Sonlandı</span>') +
            (left ? ' <span class="loc-left">Kalan: ' + left + '</span>' : "") + '</div>' +
          '<div class="loc-addr">' + esc(x.addr || "") + '</div>' +
          (x.live && x.mine ? '<button class="loc-stop" data-locstop="1">⏹️ Konum Paylaşımını Durdur</button>' : "") +
          '</div></div>';
      }
    }
    else if (x.type === "status") h += statusCardHTML(x);
    else if (x.deleted) h += '<div class="txt deleted-msg">🚫 Bu mesaj silindi</div>';
    else if (x.type === "text") h += '<div class="txt">' + esc(x.text).replace(/\n/g, "<br>") + "</div>";
    else {
      const mime = x.mime || "";
      const _mp = x.mediaPath ? ' data-mp="' + esc(x.mediaPath) + '"' : '';
      if (mime.indexOf("image/") === 0) h += '<img class="media" data-fid="' + x.fileId + '"' + _mp + ' data-slot="1" alt="' + esc(x.name) + '">';
      else if (mime.indexOf("video/") === 0) h += '<video class="media" data-fid="' + x.fileId + '"' + _mp + ' data-slot="1" controls playsinline></video>';
      else if (mime.indexOf("audio/") === 0) h += '<audio data-fid="' + x.fileId + '"' + _mp + ' data-slot="1" controls></audio>';
      h += '<div class="file-card"><div class="file-ico">' + fileIco(mime, x.name) + '</div><div class="file-meta"><div class="file-name">' +
        esc(x.name) + '</div><div class="file-size">' + fmtSize(x.size) + '</div></div>' +
        '<a class="dl-btn" data-fid="' + x.fileId + '"' + _mp + ' download="' + esc(x.name) + '">⬇ ' + "İndir" + "</a></div>";
    }
    if (x.reacts && Object.keys(x.reacts).length) h += reactPillsHTML(x.reacts);
    h += '<div class="meta">' + (x.ttl ? "🔥 " : "") + (x.pinned ? "📌 " : "") +
      '<span>' + hhmm(x.ts) + "</span>" + (x.me ? "<span>" + (x.pending ? "🕓" : (x.read && P.presence !== "invisible" ? '<b class="tick-blue">✓✓</b>' : '<b class="tick-gray">✓✓</b>')) + "</span>" : "") + "</div>";
    h += '<div class="msg-actions">' +
      QUICK_REACTS.map(function (e) { return '<button data-act="react" data-emoji="' + e + '" title="Reaksiyon">' + e + '</button>'; }).join("") +
      '<button data-act="react-more" title="Daha fazla sembol">＋</button>' +
      '<button data-act="reply" title="Yanıtla">↩</button>' +
      '<button data-act="copy" title="Kopyala">📋</button>' +
      '<button data-act="share" title="Paylaş / İlet">↗</button>' +
      '<button data-act="pin" title="Sabitle">📌</button>' +
      '<button data-act="ttl" title="Süreli">🔥</button>' +
      '<button data-act="del" class="danger" title="Sil">🗑</button></div>';
    b.innerHTML = h;
    b.addEventListener("click", e => {
      if (b.__lpFired && Date.now() - b.__lpFired < 800 && !e.target.closest(".msg-actions")) { b.__lpFired = 0; e.preventDefault(); e.stopPropagation(); return; }
      if (b.classList.contains("menu-open") && !e.target.closest(".msg-actions")) { b.classList.remove("menu-open"); return; }
      const rpl = e.target.closest("[data-react]");
      if (rpl) { e.stopPropagation(); b.classList.remove("menu-open"); applyReaction(x, rpl.dataset.react); return; }
      const act = e.target.closest("[data-act]");
      if (act) { e.stopPropagation(); b.classList.remove("menu-open"); msgAction(act.dataset.act, x, act.dataset.emoji || ""); return; }
      if (e.target.closest("[data-locstop]")) { e.stopPropagation(); stopLiveLocation(x, S.activeChat, false); return; }
      if (e.target.closest(".loc-card")) { if (x.once || (!x.live && !x.expiresAt)) { e.stopPropagation(); openInMapApp(x.lat, x.lng, x.addr); return; } openLocationMap(x); return; }
      const img = e.target.closest("img.media");
      if (img && img.src) { $("lbImg").src = img.src; $("lightbox").classList.remove("hidden"); }
    });
    b.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); openMsgMenu(b); });
    (function () {
      let tmr = null, sx = 0, sy = 0, moved = false;
      const start = ev => {
        if (ev.target.closest(".msg-actions")) return;
        if (ev.target.closest("audio,video,input,textarea,a.dl-btn,[data-locstop]")) return;
        const p = ev.touches ? ev.touches[0] : ev;
        sx = p.clientX; sy = p.clientY; moved = false;
        clearTimeout(tmr);
        tmr = setTimeout(() => { if (!moved) openMsgMenu(b); }, 480);
      };
      const move = ev => {
        const p = ev.touches ? ev.touches[0] : ev;
        if (Math.abs(p.clientX - sx) > 10 || Math.abs(p.clientY - sy) > 10) { moved = true; clearTimeout(tmr); }
      };
      const end = () => { clearTimeout(tmr); };
      b.addEventListener("touchstart", start, { passive: true });
      b.addEventListener("touchmove", move, { passive: true });
      b.addEventListener("touchend", end);
      b.addEventListener("touchcancel", end);
      b.addEventListener("mousedown", start);
      b.addEventListener("mousemove", move);
      b.addEventListener("mouseup", end);
      b.addEventListener("mouseleave", end);
    })();
    row.appendChild(b);
    return row;
  }
  function fileIco(mime, name) {
    if ((mime || "").indexOf("pdf") > -1 || /\.pdf$/i.test(name)) return "📕";
    if ((mime || "").indexOf("zip") > -1 || /\.(zip|rar|7z)$/i.test(name)) return "🗜";
    if (/\.(xlsx?|csv)$/i.test(name)) return "📊";
    if (/\.(docx?|txt|md)$/i.test(name)) return "📄";
    if (/\.(html?|css|js|json)$/i.test(name)) return "🧩";
    return "📎";
  }

  function msgAction(act, x, emoji) {
    if (act === "react") { applyReaction(x, emoji); return; }
    if (act === "react-more") { openReactPicker(x); return; }
    if (act === "reply") {
      S.replyTo = { id: x.id, who: x.me ? "Siz" : (x.senderName || "Kişi"), text: x.type === "text" ? x.text : (x.name || "dosya") };
      $("replyBar").classList.remove("hidden");
      $("replyWho").textContent = S.replyTo.who;
      $("replyBody").textContent = S.replyTo.text;
      $("msgInput").focus();
    } else if (act === "pin") {
      x.pinned = !x.pinned; msg(S.activeChat); saveAll(); renderMessages();
      const cid = S.activeChat;
      if (cid.indexOf("g:") === 0) {
        const g = groups[cid.slice(2)];
        (g ? g.members : []).forEach(m => sendTo(m, { t: "pin", gid: g.id, mid: x.id, on: x.pinned }));
      } else sendTo(cid, { t: "pin", mid: x.id, on: x.pinned });
    } else if (act === "ttl") {
      const list = [30, 60, 300, 3600];
      const secs = parseInt(prompt("Kendini imha süresi (saniye): 30 / 60 / 300 / 3600", "60"), 10);
      if (!secs || secs < 5) return;
      x.ttl = secs; x.expiresAt = Date.now() + secs * 1000;
      saveAll(); renderMessages();
      toast("Mesaj " + secs + " sn sonra silinecek", "ok");
      setTimeout(() => { const l = msgs[S.activeChat] || []; const i = l.findIndex(z => z.id === x.id); if (i > -1) { l.splice(i, 1); saveAll(); renderMessages(); } }, secs * 1000);
    } else if (act === "share") {
      if (window.P2PMsgShare) window.P2PMsgShare.open(x, S.activeChat);
    } else if (act === "copy") {
      const txt = x.type === "text" ? (x.text || "") : (x.name || "");
      copyText(txt);
      toast("Mesaj kopyalandı", "ok");
    } else if (act === "del") {
      openDeleteMsgModal(x);
    }
  }
  /* ---- mesaj silme: benden / herkesten ---- */
  let delMsgTarget = null;
  function openDeleteMsgModal(x) {
    delMsgTarget = x;
    openModal("deleteMsgModal");
  }
  function deleteMsgLocal(cid, mid) {
    const l = msgs[cid] || [];
    const i = l.findIndex(z => z.id === mid);
    if (i > -1) {forgetEvents(cid,[l[i]],false);l.splice(i, 1);}
    saveAll(); renderMessages();
  }
  function deleteMsgForEveryone(cid, x) {
    // yerel kaydı "silindi" işaretine çevir
    const l = msgs[cid] || [];
    const m = l.find(z => z.id === x.id);
    if (m) { m.deleted = true; m.text = ""; m.type = "text"; m.name = ""; }
    saveAll(); renderMessages();
    // karşı tarafa (kişi veya grup üyeleri) P2P ile bildir
    if (cid.indexOf("g:") === 0) {
      const g = groups[cid.slice(2)];
      (g ? g.members : []).forEach(mm => { if (mm !== P.id) sendTo(mm, { t: "delete_msg", gid: g.id, mid: x.id }); });
    } else sendTo(cid, { t: "delete_msg", mid: x.id });
  }
  function confirmDeleteMsg(scope) {
    const x = delMsgTarget; delMsgTarget = null;
    closeModal("deleteMsgModal");
    if (!x || !S.activeChat) return;
    if (scope === "all") {
      if (!x.me) return toast("Yalnızca kendi mesajınızı herkesten silebilirsiniz", "err");
      deleteMsgForEveryone(S.activeChat, x);
    }
    else deleteMsgLocal(S.activeChat, x.id);
    toast(scope === "all" ? "Mesaj herkesten silindi" : "Mesaj sizden silindi", "ok");
  }
  function hideReply() { $("replyBar").classList.add("hidden"); S.replyTo = null; }

  /* ---------------- mesaj gönderme ---------------- */
  function chatRecipients(cid) {
    if (cid.indexOf("g:") === 0) { const g = groups[cid.slice(2)]; return g ? g.members.filter(m => m !== P.id) : []; }
    return [cid];
  }
  function pushMsg(cid, o) {
    if(suppressed(cid,o.ts,o.id,o.cloudId))return;
    if(!o.me && isBlocked(o.senderId, cid.indexOf("g:")===0?"":cid))return;
    const list = msg(cid);
    list.push(o);
    if (list.length > 800) list.splice(0, list.length - 800);
    saveAll();
    if (S.activeChat === cid) { renderMessages(); ensureVisible(); }
    else { unread[cid] = (unread[cid] || 0) + 1; save("p2p_unread", unread); }
    renderChatList();
    try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {}
    // --- bulut kuyruğu: alıcı çevrimdışıysa Supabase'e yaz ---
    try {
      const _cm = o || {};
      if (_cm.me && window.P2PCloud && window.P2PCloud.configured() && cid.indexOf("g:") !== 0) {
        window.P2PCloud.pushMessage({
          recipientId: cid, kind: _cm.type === "file" ? "file" : (_cm.type === "loc" ? "loc" : "text"),
          body: _cm.text || _cm.name || "", meta: { fileId: _cm.fileId || null, fileName: _cm.name || "", size: _cm.size || 0, mime: _cm.mime || null, mediaPath: _cm.mediaPath || "", lat: _cm.lat, lng: _cm.lng, addr: _cm.addr, expiresAt: _cm.expiresAt || null },
          clientMsgId: _cm.id
        }).catch(() => {});
      }
    } catch (e) {}
    // --- grup: her üye için bulut kuyruğu (çevrimdışı üyeler sonradan alır) ---
    try {
      const _cg = o || {};
      if (_cg.me && window.P2PCloud && window.P2PCloud.configured() && cid.indexOf("g:") === 0) {
        const _grp = groups[cid.slice(2)];
        if (_grp && _grp.members && _grp.members.length) {
          _grp.members.filter(m => m && m !== P.id).forEach(m => {
            window.P2PCloud.pushMessage({
              recipientId: m, kind: _cg.type === "file" ? "file" : (_cg.type === "loc" ? "loc" : "text"),
              body: _cg.text || _cg.name || "",
              meta: { fileId: _cg.fileId || null, fileName: _cg.name || "", size: _cg.size || 0, mime: _cg.mime || null, mediaPath: _cg.mediaPath || "", lat: _cg.lat, lng: _cg.lng, addr: _cg.addr, gid: _grp.id, gname: _grp.name || "", gavatar: _grp.avatar || "", gmembers: _grp.members || [], fromNick: P.nick || "" },
              clientMsgId: _cg.id
            }).catch(() => {});
          });
        }
      }
    } catch (e) {}

  }
  function ensureVisible() { const m = $("messages"); if (m) { try { m.scrollTop = m.scrollHeight; } catch (e) {} } }
  /* sohbet acilinca / yeni mesajda en alta yapis: smooth-scroll ve gec yuklenen medya yuzunden kaymaz */
  function pinBottom(box) {
    box = box || $("messages"); if (!box) return;
    var go = function () {
      try {
        var sb = box.style.scrollBehavior; box.style.scrollBehavior = "auto";
        box.scrollTop = box.scrollHeight;
        box.style.scrollBehavior = sb || "";
      } catch (e) {}
    };
    go();
    try { requestAnimationFrame(function () { go(); requestAnimationFrame(go); }); } catch (e) {}
    [50, 120, 250, 450, 750, 1100, 1600].forEach(function (d) { setTimeout(go, d); });
    try { box.querySelectorAll("img").forEach(function (im) { if (!im.complete) { im.addEventListener("load", go, { once: true }); im.addEventListener("error", go, { once: true }); } }); } catch (e) {}
    try { box.querySelectorAll("video").forEach(function (md) { md.addEventListener("loadedmetadata", go, { once: true }); md.addEventListener("loadeddata", go, { once: true }); }); } catch (e) {}
    try {
      if (!box.__pinRO && window.ResizeObserver) {
        box.__pinRO = new ResizeObserver(function () { if (box.__pinOn) go(); });
        box.__pinMO = new MutationObserver(function () {
          box.querySelectorAll(":scope > *").forEach(function (c) { if (!c.__pobs) { c.__pobs = 1; try { box.__pinRO.observe(c); } catch (e) {} } });
          if (box.__pinOn) go();
        });
        box.__pinMO.observe(box, { childList: true });
        box.addEventListener("scroll", function () {
          try { box.__pinOn = (box.scrollHeight - box.scrollTop - box.clientHeight) < 90; } catch (e) {}
        }, { passive: true });
      }
      if (box.__pinRO) box.querySelectorAll(":scope > *").forEach(function (c) { if (!c.__pobs) { c.__pobs = 1; try { box.__pinRO.observe(c); } catch (e) {} } });
    } catch (e) {}
  }

  async function sendText(){

// t-block-v1-send-guard
try {
  var _cid = (S && S.activeChat) ? S.activeChat : (window.curChatId || window.activeChatId || '');
  if (_cid) { var ok = await ensureNotBlocked(_cid, 'msg'); if(!ok) return; }
} catch(e) {}


    const cid = S.activeChat; if (!cid) return;
    if (isBlocked(cid)) { toast(t('blocked')); return; }
    if (isTheyBlockedMe(cid)) { toast('Bu kişi sizi engelledi'); return; }
    const ta = $("msgInput");
    const text = ta.value.trim(); if (!text) return;
    const gm = cid.indexOf("g:") === 0;
    const id = uid();
    const payload = {
      id, me: true, type: "text", text, ts: Date.now(),
      reply: S.replyTo ? { who: S.replyTo.who, text: S.replyTo.text } : null
    };
    const recips = chatRecipients(cid);
    let any = false;
    if (gm) { try { ensureConnForGroup(recips); } catch (e) {} }
    recips.forEach(r => {
      if (!online(r) && !gm) return;
      any = true;
      if (gm) {
        const g = groups[cid.slice(2)];
        sendTo(r, { t: "gmsg", gid: g.id, gname: g.name, gavatar: g.avatar, members: g.members, from: P.id, fromNick: P.nick,
          mid: id, text, reply: payload.reply, ts: payload.ts });
      } else sendTo(r, { t: "text", mid: id, text, reply: payload.reply, ts: payload.ts });
    });
    payload.pending = !any;
    pushMsg(cid, payload);
    ta.value = ""; ta.style.height = "auto";
    hideReply();
    setTimeout(() => { const l = msgs[cid] || []; const m = l.find(z => z.id === id); if (m && m.pending && online(recips[0])) { m.pending = false; saveAll(); renderMessages(); } }, 2500);
  }

  async function sendFileTo(rid, cid, file, extra) {
    const tid = uid();
    const total = Math.max(1, Math.ceil(file.size / CHUNK));
    const g = cid.indexOf("g:") === 0 ? groups[cid.slice(2)] : null;
    const base = { tid, name: file.name, size: file.size, mime: file.type || "application/octet-stream", total,
      chatId: cid, gid: g ? g.id : null, gname: g ? g.name : null, gavatar: g ? g.avatar : null, gmembers: g ? g.members : null };
    if (!sendTo(rid, Object.assign({ t: "fstart" }, base, extra || {}))) return false;
    const buf = new Uint8Array(await file.arrayBuffer());
    for (let i = 0; i < total; i++) {
      const slice = buf.subarray(i * CHUNK, Math.min((i + 1) * CHUNK, buf.length));
      if (!sendTo(rid, { t: "fchunk", tid, i, data: b64(slice) })) return false;
      if (i % 8 === 7) await new Promise(r => setTimeout(r, 0));
    }
    sendTo(rid, { t: "fend", tid });
    return true;
  }
  async function uploadMediaCloud(fid, file) {
    try {
      if (!(window.P2PCloud && window.P2PCloud.configured && P2PCloud.configured() && P2PCloud.uploadChatMedia)) return "";
      const mime = file.type || "application/octet-stream";
      const ext = mime.indexOf("audio/") === 0 ? (mime.indexOf("ogg") > -1 ? "ogg" : mime.indexOf("mp4") > -1 ? "m4a" : mime.indexOf("mpeg") > -1 ? "mp3" : "webm") :
        mime.indexOf("image/") === 0 ? (mime.indexOf("png") > -1 ? "png" : "jpg") :
        mime.indexOf("video/") === 0 ? "mp4" : "bin";
      /* R2 ve Supabase Storage yalnizca Supabase auth UUID klasorune yazmaya izin verir.
         P.id telefon ozetidir; onunla PUT 403 alir. Once auth uid kullan. */
      let owner = "";
      try {
        const cu = P2PCloud.currentUser ? await P2PCloud.currentUser() : null;
        if (cu && cu.id) owner = cu.id;
      } catch (e) {}
      if (!owner) {
        try {
          const cl = P2PCloud.client ? P2PCloud.client() : null;
          const sess = cl && cl.auth && cl.auth.getSession ? await cl.auth.getSession() : null;
          const su = sess && sess.data && sess.data.session && sess.data.session.user;
          if (su && su.id) owner = su.id;
        } catch (e) {}
      }
      if (!owner) owner = "u";
      const path = owner + "/" + fid + "." + ext;
      const stored = await P2PCloud.uploadChatMedia(path, file);
      /* uploadChatMedia R2'ye yazdiysa "r2:" onekli yolu dondurur; onu koru.
         Supabase'e dustuyse oneksiz yol doner; bos ise yukleme basarisiz. */
      if (stored && String(stored).indexOf("r2:") === 0) return stored;
      if (stored) return String(stored);
      return "";
    } catch (e) { try { console.warn("uploadChatMedia", e && e.message); } catch (_) {} return ""; }
  }
  async function sendFiles(files) {
    const cid = S.activeChat; if (!cid) return;
    const isGrp = cid.indexOf("g:") === 0;
    for (const file of files) {
      const fid = uid();
      const rec = { id: fid, chatId: cid, name: file.name, size: file.size, mime: file.type || "application/octet-stream", blob: file, ts: Date.now() };
      await storeFile(rec);
      const mediaPath = await uploadMediaCloud(fid, file);
      const mid = uid();
      const recips = chatRecipients(cid).filter(online);
      let ok = false;
      for (const r of recips) { if (await sendFileTo(r, cid, file, { reply: S.replyTo, mediaPath: mediaPath || "", mid: mid })) ok = true; }
      pushMsg(cid, { id: mid, me: true, type: "file", name: file.name, size: file.size, mime: rec.mime,
        fileId: fid, mediaPath: mediaPath || "", ts: Date.now(), pending: (!ok && !mediaPath), reply: S.replyTo ? { who: S.replyTo.who, text: S.replyTo.text } : null });
    }
    hideReply();
  }
  function b64(u8) { let s = ""; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
  function unb64(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

  function progressBar(tid, got, total, name) {
    let box = $("chatProg");
    if (!box) { box = document.createElement("div"); box.id = "chatProg"; box.style.cssText = "padding:0 16px 6px;font-size:12px;color:var(--fg-dim)"; $("chatView").insertBefore(box, $("messages").nextSibling); }
    box.textContent = "⇣ " + name + " — " + Math.round(got / Math.max(1, total) * 100) + "%";
    clearTimeout(box._t);
    box._t = setTimeout(() => box.remove(), 2500);
  }
  async function finFile(rid, d) {
    const inc = S.inc[d.tid]; if (!inc) return;
    const m = inc.meta;
    const blob = new Blob(inc.parts.map(unb64), { type: m.mime || "application/octet-stream" });
    const fid = uid();
    const cid = m.gid ? "g:" + m.gid : rid;
    if (m.gid && !groups[m.gid] && m.gmembers) {
      groups[m.gid] = { id: m.gid, name: m.gname || "Grup", avatar: m.gavatar || "", members: m.gmembers, created: Date.now() };
      save("p2p_groups", groups);
    }
    await storeFile({ id: fid, chatId: cid, name: m.name, size: m.size, mime: m.mime, blob, ts: Date.now() });
    delete S.inc[d.tid];
    pushMsg(cid, { id: m.mid || uid(), me: false, type: "file", name: m.name, size: m.size, mime: m.mime, fileId: fid, mediaPath: m.mediaPath || "",
      ts: Date.now(), senderName: m.gid ? (contacts[rid] ? contacts[rid].nick : rid) : "", reply: m.reply || null });
    if (S.activeChat !== cid && !isChatMuted(cid)) SND.msg(P.sounds && P.sounds.msg);
    if (S.activeChat !== cid) toast(T("recvFile") + ": " + m.name, "ok");
    if (S.activeChat === cid) renderMessages();
  }

  function recvText(rid, d) {
    if (isBlocked(rid)) return;
    if (!contacts[rid]) return;
    pushMsg(rid, { id: d.mid || uid(), me: false, senderId: rid, type: "text", text: d.text, ts: d.ts || Date.now(), reply: d.reply || null,
      ttl: d.ttl || 0, expiresAt: d.ttl ? Date.now() + d.ttl * 1000 : 0 });
    if (S.activeChat !== rid && !isChatMuted(rid)) {
      if (P && P.silent) { /* sessiz mod */ } else SND.msg(P.sounds && P.sounds.msg);
      try { window.dispatchEvent(new CustomEvent("p2p-message", { detail: { title: (contacts[rid] || {}).nick || "Yeni mesaj", body: (d.text || "").slice(0, 90) } })); } catch (e) {}
    }
    if (d.ttl) setTimeout(() => { const l = msgs[rid] || []; const i = l.findIndex(z => z.id === (d.mid || "")); if (i > -1) { l.splice(i, 1); saveAll(); if (S.activeChat === rid) renderMessages(); } }, d.ttl * 1000);
  }
  function recvGroup(rid, d) {
    if (isBlocked(rid)) return;
    if (!groups[d.gid]) {
      groups[d.gid] = { id: d.gid, name: d.gname || "Grup", avatar: d.gavatar || "", members: d.members || [], created: Date.now() };
      save("p2p_groups", groups);
    }
    const cid = "g:" + d.gid;
    pushMsg(cid, { id: d.mid || uid(), me: false, senderId: rid, type: "text", text: d.text, ts: d.ts || Date.now(),
      senderName: contacts[rid] ? contacts[rid].nick : (d.fromNick || rid), reply: d.reply || null });
    if (S.activeChat !== cid && !isChatMuted(cid)) SND.msg(P.sounds && P.sounds.msg);
  }
  async function ensureConnForGroup(members) {
    const list = (members || []).filter(m => m && m !== P.id);
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (S.conns[m] && S.conns[m].open) continue;
      let targets = [];
      try { targets = (await devicesForFresh(m)) || []; } catch (e) { targets = []; }
      targets = targets.filter(t => t && t !== curPeerId());
      if (!targets.length) targets = [PREFIX + m];
      for (let k = 0; k < targets.length; k++) {
        const t = targets[k];
        if (S.byPeer[t] && S.byPeer[t].open) continue;
        try {
          if (!S.peer || !S.peer.open) continue;
          const c = S.peer.connect(t, { reliable: true, serialization: "json" });
          if (c) attachConn(c);
        } catch (e) {}
      }
    }
    const t0 = Date.now();
    while (Date.now() - t0 < 2500) {
      const missing = list.some(m => !(S.conns[m] && S.conns[m].open));
      if (!missing) break;
      await new Promise(r => setTimeout(r, 150));
    }
  }

  /* ---------------- zamanlanmış mesajlar ---------------- */
  function schedList(cid) { return (sched[cid] = sched[cid] || []); }
  function renderSchedStrip() {
    const cid = S.activeChat, strip = $("schedStrip"); if (!cid || !strip) return;
    const n = schedList(cid).length;
    if (!n) { strip.classList.add("hidden"); return; }
    strip.classList.remove("hidden");
    strip.innerHTML = "⏰ <b>" + n + " zamanlanmış mesaj</b> bekliyor · <span class=\"go\">Yönet →</span>";
  }
  function schedTick() {
    const now = Date.now();
    let changed = false;
    Object.keys(sched).forEach(cid => {
      const due = (sched[cid] || []).filter(s => s.ts <= now);
      if (!due.length) return;
      sched[cid] = sched[cid].filter(s => s.ts > now);
      due.sort((a, b) => a.ts - b.ts).forEach(s => { fireSched(cid, s); });
      changed = true;
      save("p2p_scheduled", sched);
      if (S.activeChat === cid) renderSchedStrip();
    });
    if (changed) toast(T("schedFired"), "ok");
  }
  async function fireSched(cid, s) {
    if (s.type === "file" && s.fileRec) {
      const f = new File([s.fileRec.blob], s.fileRec.name, { type: s.fileRec.mime });
      const keep = S.activeChat; S.activeChat = cid;
      await sendFiles([f]);
      S.activeChat = keep;
      if (keep !== cid) { /* listeyi güncelle */ }
      renderChatList();
    } else {
      const gm = cid.indexOf("g:") === 0;
      const recips = chatRecipients(cid);
      let any = false;
      if (gm) { try { ensureConnForGroup(recips); } catch (e) {} }
      recips.forEach(r => {
        if (!online(r) && !gm) return; any = true;
        if (gm) { const g = groups[cid.slice(2)]; sendTo(r, { t: "gmsg", gid: g.id, gname: g.name, gavatar: g.avatar, members: g.members, from: P.id, fromNick: P.nick, mid: s.id, text: s.text, ts: Date.now() }); }
        else sendTo(r, { t: "text", mid: s.id, text: s.text, ts: Date.now() });
      });
      pushMsg(cid, { id: s.id, me: true, type: "text", text: s.text, ts: Date.now(), pending: !any });
    }
  }
  function openScheduleModal() {
    const cid = S.activeChat; if (!cid) return;
    const txt = $("msgInput").value.trim();
    if (!txt) return toast("Önce mesajınızı yazın", "err");
    $("schedPreview").textContent = txt;
    const d = new Date(Date.now() + 3600e3 - new Date().getTimezoneOffset() * 60000);
    $("schedDate").value = d.toISOString().slice(0, 16);
    openModal("scheduleModal");
  }
  function confirmSchedule() {
    const cid = S.activeChat; if (!cid) return;
    const v = $("schedDate").value;
    if (!v) return;
    let ts = new Date(v).getTime();
    if (isNaN(ts)) return;
    // datetime-local dakika hassasiyetinde: bu dakika içindeki seçim "geçmiş" sayılmasın
    if (ts < Date.now() - 59000) return toast(T("timeBad"), "err");
    ts = Math.max(ts, Date.now() + 2000);
    const text = $("msgInput").value.trim();
    if (!text) return;
    schedList(cid).push({ id: uid(), type: "text", text, ts });
    save("p2p_scheduled", sched);
    $("msgInput").value = ""; hideReply();
    closeModal("scheduleModal"); renderSchedStrip();
    toast(T("schedOk") + " · " + fmtDT(ts), "ok");
  }
  function openSchedList() {
    const cid = S.activeChat, body = $("schedListBody"); if (!cid) return;
    const arr = schedList(cid).sort((a, b) => a.ts - b.ts);
    body.innerHTML = arr.length ? "" : '<div class="empty-list">' + T("schedNone") + "</div>";
    arr.forEach(s => {
      const d = document.createElement("div");
      d.className = "sched-item";
      d.innerHTML = '<div class="txt"><div class="when">' + fmtDT(s.ts) + '</div>' + esc(s.type === "text" ? s.text : s.name) + "</div>" +
        '<button class="btn ghost sm" data-s="now">Şimdi</button><button class="btn danger sm" data-s="del">✕</button>';
      d.querySelector('[data-s="now"]').onclick = () => { sched[cid] = arr.filter(z => z.id !== s.id); save("p2p_scheduled", sched); fireSched(cid, s); closeModal("schedListModal"); renderSchedStrip(); };
      d.querySelector('[data-s="del"]').onclick = () => { sched[cid] = arr.filter(z => z.id !== s.id); save("p2p_scheduled", sched); openSchedList(); renderSchedStrip(); };
      body.appendChild(d);
    });
    openModal("schedListModal");
  }

  /* ---------------- info / medya çekmecesi ---------------- */
  let mapInst = null, mapTarget = null;
  function openInfo(cid) {
    if (blocked[cid]) { openBlockedProfile(cid); return; }
    if (isDeletedContact(cid)) { openDeletedProfile(); return; }
    const m = chatMeta(cid);
    $("infoTitle").textContent = m.isGroup ? "Grup Bilgisi" : "Kişi Bilgisi";
    const body = $("infoBody");
    let h = '<div class="info-head">' + '<div class="avatar-xl">' + (m.avatar ? '<img src="' + esc(m.avatar) + '">' : '<div class="avatar-fallback">' + esc((m.name || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
      "<h3>" + esc(m.name) + "</h3>" + (m.slogan ? '<div class="slogan">“' + esc(m.slogan) + '”</div>' : "") + "</div>";
    if (!m.isGroup) {
      const c = profOf(cid), s = st(c.status);
      h += '<div class="info-row"><span class="k">Durum</span><span class="info-badge"><i class="dot ' + s.color + '"></i>' + T(s.label) + "</span></div>";
      h += '<div class="info-row"><span class="k">Bağlantı</span><span>' + (online(cid) ? "● çevrimiçi" : "○ çevrimdışı") + "</span></div>";
      // t-loc-v2-removed: location UI disabled
    } else {
      h += '<div class="info-row"><span class="k">Üyeler</span><span>' + m.members.length + "</span></div><div style=\"margin-top:8px\">";
      m.members.forEach(id => {
        const cc = profOf(id), r = roleOf(m, id);
        const badge = r === "creator" ? '<span class="role-badge creator">Kurucu</span>' : r === "admin" ? '<span class="role-badge admin">Yönetici</span>' : '<span class="role-badge">Üye</span>';
        h += '<div class="info-row"><span>' + esc(id === P.id ? (P.nick || cc.nick || "Ben") : (cc.nick || id)) + (id === P.id ? " (Siz)" : "") + badge + '</span><span class="muted">' + (online(id) ? "●" : "○") + "</span></div>";
      });
      h += "</div>";
      if (myGroupRole(m) !== "member") h += '<button class="btn ghost block" id="openGroupMgr" style="margin-top:10px">Üyeleri yönet</button>';
    }
    h += '<div class="media-tabs"><button class="tab active" data-mt="image">🖼 ' + T("images") + '</button>' +
      '<button class="tab" data-mt="doc">📄 ' + T("files") + '</button><button class="tab" data-mt="audio">🎤 ' + T("audioT") + "</button></div>" +
      '<div id="mediaArea" class="media-grid"></div>';
    if (!m.isGroup) h += '<div class="label-mini">Sohbet</div><button class="btn danger block" id="blockFromInfo">Engelle</button>';
    else h += '<div class="label-mini">Grup</div><button class="btn danger block" id="leaveGroup">' + T("leave") + "</button>";
    body.innerHTML = h;

// === t-block-v2-hide-phone-run ===
(async function(){
  try {
    if (!(window.P2PCloud && P2PCloud.blockState)) return;
    const stt = await P2PCloud.blockState(cid);
    const bl = document.getElementById('blockFromInfo');
    if (bl) bl.textContent = (stt && stt.iBlock) ? 'Engeli kaldır' : 'Engelle';
    // If they blocked me, hide any phone/number fields (if present)
    if (stt && stt.theyBlock) {
      $$('#infoBody [data-phone], #infoBody .phone-row, #infoBody .phone').forEach(function(el){ try{ el.remove(); }catch(e){} });
    }
  } catch(e) {}
})();
// === /t-block-v2-hide-phone-run ===


    $$("#infoBody [data-mt]").forEach(b => b.onclick = () => {
      $$("#infoBody [data-mt]").forEach(x => x.classList.remove("active"));
      b.classList.add("active"); renderMediaArea(cid, b.dataset.mt);
    });
    renderMediaArea(cid, "image");
    const mt = $("mapToggleBtn");
    if (mt) mt.onclick = () => toggleMap(c.loc);
    const bl = $("blockFromInfo"); if (bl) bl.onclick = () => { blockChat(cid); closeModal("infoModal"); };
    const lv = $("leaveGroup"); if (lv) lv.onclick = () => { leaveGroup(cid); closeModal("infoModal"); };
    const gm = $("openGroupMgr"); if (gm) gm.onclick = () => { closeModal("infoModal"); renderGroupMgr(cid); };
    openModal("infoModal");
  }
  async function renderMediaArea(cid, kind) {
    const area = $("mediaArea"); if (!area) return;
    area.className = kind === "image" ? "media-grid" : "";
    area.innerHTML = '<div class="hint">Yükleniyor…</div>';
    const recs = (await DB.byChat(cid)).sort((a, b) => b.ts - a.ts);
    const pick = recs.filter(r => kind === "image" ? (r.mime || "").indexOf("image/") === 0
      : kind === "audio" ? (r.mime || "").indexOf("audio/") === 0
        : !/^(image|audio)\//.test(r.mime || ""));
    if (!pick.length) { area.innerHTML = '<div class="hint">Kayıt yok.</div>'; return; }
    area.innerHTML = "";
    for (const r of pick) {
      const rec = await fileRec(r.id, r); if (!rec) continue;
      const url = URLS.get(r.id);
      if (kind === "image") {
        const d = document.createElement("div"); d.className = "cell";
        d.innerHTML = '<img src="' + url + '" alt="">';
        d.onclick = () => { $("lbImg").src = url; $("lightbox").classList.remove("hidden"); };
        area.appendChild(d);
      } else {
        const d = document.createElement("div"); d.className = "media-file";
        d.innerHTML = '<div class="file-ico">' + fileIco(r.mime, r.name) + '</div><div class="file-meta"><div class="file-name">' + esc(r.name) +
          '</div><div class="file-size">' + fmtSize(r.size) + " · " + dayLabel(r.ts) + '</div></div><a class="dl-btn" download="' + esc(r.name) + '" href="' + url + '">⬇</a>';
        area.appendChild(d);
      }
    }
  }
  async function loadLeaflet() {
    if (window.L) return true;
    if (!document.querySelector('link[data-leaflet]')) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.leaflet = "1";
      l.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(l);
    }
    return new Promise(res => {
      const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      s.onload = () => res(!!window.L); s.onerror = () => res(false); document.head.appendChild(s);
    });
  }
  async function toggleMap(loc) {
    const wrap = $("mapWrap"); if (!wrap) return;
    wrap.classList.toggle("open");
    if (!wrap.classList.contains("open")) return;
    const ok = await loadLeaflet();
    if (!ok) { wrap.innerHTML = '<div class="hint">Harita yüklenemedi (çevrimdışı).</div>'; return; }
    setTimeout(() => {
      mapTarget = loc;
      if (mapInst) { try { mapInst.remove(); } catch (e) {} mapInst = null; }
      const el = $("mapEl"); if (!el) return;
      mapInst = L.map(el, { zoomControl: true, attributionControl: false }).setView([loc.lat, loc.lng], 16);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(mapInst);
      L.circleMarker([loc.lat, loc.lng], { radius: 9, color: "#5b8cff", fillColor: "#5b8cff", fillOpacity: .9 }).addTo(mapInst);
      setTimeout(() => { try { mapInst.invalidateSize(); } catch (e) {} }, 260);
    }, 240);
  }

  /* ---------------- konum ---------------- */
  async function reverseGeo(lat, lng) {
    let to = null;
    try {
      const ctl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      if (ctl) to = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 3000);
      const r = await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + lat + "&lon=" + lng + "&accept-language=tr", { headers: { "Accept": "application/json" }, signal: ctl ? ctl.signal : undefined });
      const j = await r.json();
      return (j && j.display_name) ? j.display_name : null;
    } catch (e) { return null; }
    finally { if (to) clearTimeout(to); }
  }

  // ===== Konum (chat içinden, kullanıcı isteğiyle) =====
  // Profilde sürekli paylaşım YOK. Kullanıcı yalnızca sohbette "Konum Gönder" veya "Canlı Konum" seçerse izin istenir.
  function sendLoc(toId, loc) {
    if (!loc || !toId) return;
    const pkt = { t: "loc", lat: loc.lat, lng: loc.lng, addr: loc.addr || (loc.lat.toFixed(5) + ", " + loc.lng.toFixed(5)), ts: loc.ts || Date.now(), live: !!loc.live };
    try { sendTo(toId, pkt); } catch (e) {}
  }

  async function getLocOnce() {
    return await new Promise((resolve, reject) => {
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, ts: Date.now() }),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
        );
      } catch (e) { reject(e); }
    });
  }

  async function sendLocOnceToActiveChat() {
    const cid = S.activeChat;
    if (!cid) return;
    try {
      const base = await getLocOnce();
      const addr = await reverseGeo(base.lat, base.lng);
      const loc = { ...base, addr: addr || (base.lat.toFixed(5) + ", " + base.lng.toFixed(5)), live: false };
      sendLoc(cid, loc);
      toast(T("locSent") || "Konum gönderildi", "ok");
    } catch (err) {
      toast(T("locDenied") || "Konum izni verilmedi", "err");
    }
  }

  function stopLiveLoc() { if (S.locTimer) clearInterval(S.locTimer); S.locTimer = null; S.liveLocCid = null; }

  function startLiveLocFor(cid) {
    stopLiveLoc();
    if (!cid) return;
    S.liveLocCid = cid;
    const tick = async () => {
      if (!S.liveLocCid) return;
      try {
        const base = await getLocOnce();
        const addr = await reverseGeo(base.lat, base.lng);
        const loc = { ...base, addr: addr || (base.lat.toFixed(5) + ", " + base.lng.toFixed(5)), live: true };
        sendLoc(S.liveLocCid, loc);
      } catch (err) {
        stopLiveLoc();
        toast(T("locDenied") || "Konum izni verilmedi", "err");
      }
    };
    tick();
    S.locTimer = setInterval(tick, 17000);
  }

  async function toggleLiveLocToActiveChat() {
    const cid = S.activeChat;
    if (!cid) return;
    if (S.liveLocCid === cid) {
      stopLiveLoc();
      toast("Canlı konum durduruldu", "ok");
      return;
    }
    // Kullanıcı isteği
    if (!confirm("Canlı konum bu sohbette 15–20 saniyede bir güncellenerek gönderilecek. Başlatılsın mı?")) return;
    startLiveLocFor(cid);
    toast("Canlı konum başladı", "ok");
  }
  // ===== Konum bitiş =====

  /* ---- Madde 5: süre seçimli, durdurulabilir canlı konum ---- */
  const LOC_KEY = "p2p_live_loc";
  function fmtLeft(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const p = n => String(n).padStart(2, "0");
    if (d > 0) return d + "g " + p(h) + ":" + p(m) + ":" + p(sec);
    return p(h) + ":" + p(m) + ":" + p(sec);
  }
  function openLocationDuration() {
    const cid = S.activeChat; if (!cid) return;
    let m = $("locDurModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "locDurModal"; m.className = "modal";
      m.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>📍 Konum Paylaşım Süresi Seçin</h2>' +
        '<button class="icon-btn" id="ldClose">✕</button></header><div class="sheet-body">' +
        '<div class="dur-grid">' +
          '<button class="dur-opt" data-min="15">15 Dakika</button>' +
          '<button class="dur-opt" data-min="60">1 Saat</button>' +
          '<button class="dur-opt" data-min="480">8 Saat</button>' +
          '<button class="dur-opt" data-min="1440">24 Saat (1 Gün)</button>' +
        '</div>' +
        '<div class="label-mini" style="margin-top:14px">Özel süre</div>' +
        '<div class="dur-custom"><input id="ldVal" type="number" min="1" value="30" inputmode="numeric">' +
          '<select id="ldUnit" class="select-sm"><option value="1">Dakika</option><option value="60">Saat</option><option value="1440">Gün</option></select>' +
          '<button class="btn primary xs" id="ldStart">Başlat</button></div>' +
        '<p class="hint" id="ldHint">Paylaşım belirlediğiniz süre boyunca canlı güncellenir; istediğiniz an durdurabilirsiniz.</p>' +
        '</div></div>';
      document.body.appendChild(m);
      m.addEventListener("mousedown", e => { if (e.target === m) m.classList.add("hidden"); });
      $("ldClose").onclick = () => m.classList.add("hidden");
      m.querySelectorAll("[data-min]").forEach(b => b.onclick = () => { m.classList.add("hidden"); beginLiveLocation(parseInt(b.dataset.min, 10)); });
      $("ldStart").onclick = () => {
        const v = Math.max(1, parseInt($("ldVal").value, 10) || 1);
        const unit = parseInt($("ldUnit").value, 10) || 1;
        m.classList.add("hidden"); beginLiveLocation(v * unit);
      };
    }
    m.classList.remove("hidden");
  }
  function beginLiveLocation(minutes) {
    const cid = S.activeChat; if (!cid) return;
    const expiresAt = Date.now() + minutes * 60000;
    S._locDeniedShown = false;
    P.shareLoc = true; P.locUntil = expiresAt; save("p2p_profile_v2", P);
    const card = { id: uid(), me: true, type: "loc", live: true, mine: true, ts: Date.now(),
      lat: (P.loc && P.loc.lat) || null, lng: (P.loc && P.loc.lng) || null,
      addr: (P.loc && P.loc.addr) || "Konum alınıyor…", liveUntil: expiresAt, expiresAt: expiresAt };
    pushMsg(cid, card);
    const store = { id: card.id, chatId: cid, expiresAt, startedAt: Date.now() };
    try { localStorage.setItem(LOC_KEY, JSON.stringify(store)); } catch (e) {}
    pushLiveLocation(card, cid);
    startLoc();
    watchLiveLocation(card, cid);
    toast("Konum paylaşımı başladı: " + fmtLeft(expiresAt - Date.now()), "ok");
  }
  function pushLiveLocation(card, cid) {
    if (!P.loc) return;
    const payload = { t: "loc-card", mid: card.id, lat: P.loc.lat, lng: P.loc.lng, addr: P.loc.addr,
      ts: P.loc.ts, liveUntil: card.expiresAt, live: true };
    if (cid.indexOf("g:") === 0) {
      const g = groups[cid.slice(2)];
      (g ? g.members : []).forEach(m => { if (m !== P.id) sendTo(m, Object.assign({ gid: g.id }, payload)); });
    } else sendTo(cid, payload);
    card.lat = P.loc.lat; card.lng = P.loc.lng; card.addr = P.loc.addr;
    saveAll();
    if (S.activeChat === cid) renderMessages();
  }
  let liveTimer = null;
  function watchLiveLocation(card, cid) {
    S._live = { card: card, cid: cid };
    if (liveTimer) clearInterval(liveTimer);
    liveTimer = setInterval(() => {
      if (Date.now() >= card.expiresAt) { stopLiveLocation(card, cid, true); return; }
      pushLiveLocation(card, cid);
      if (S.activeChat === cid) renderMessages();
    }, 17000);
  }
  function stopLiveLocation(card, cid, expired) {
    if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
    if (S._live && S._live.card === card) S._live = null;
    stopLoc();
        save("p2p_profile_v2", P);
    card.live = false; card.stoppedAt = Date.now();
    saveAll();
    try { localStorage.removeItem(LOC_KEY); } catch (e) {}
    const payload = { t: "loc-stop", mid: card.id, ts: Date.now(), expired: !!expired };
    if (cid.indexOf("g:") === 0) {
      const g = groups[cid.slice(2)];
      (g ? g.members : []).forEach(m => { if (m !== P.id) sendTo(m, Object.assign({ gid: g.id }, payload)); });
    } else sendTo(cid, payload);
    if (S.activeChat === cid) renderMessages();
    toast(expired ? "Konum paylaşımı süresi doldu" : "Konum paylaşımı durduruldu", "ok");
  }
  // kalan süre etiketlerini canlı güncelle
  function tickLocLabels() {
    const cid = S.activeChat; if (!cid) return;
    const list = msgs[cid] || [];
    const nodes = document.querySelectorAll("#messages .loc-left");
    if (!nodes.length) return;
    let i = 0;
    list.forEach(x => {
      if (x.type !== "loc") return;
      const el = nodes[i++]; if (!el) return;
      if (x.live && x.expiresAt) el.textContent = "Kalan: " + fmtLeft(x.expiresAt - Date.now());
    });
  }
  setInterval(tickLocLabels, 1000);
  function composerCss() {
    if (document.getElementById("composerCss")) return;
    const st = document.createElement("style"); st.id = "composerCss";
    st.textContent = `.composer{overflow:visible!important}
.plus-wrap{position:relative;display:flex;align-items:center;flex:0 0 auto}
.plus-btn{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(34,197,94,.16);border:1px solid rgba(34,197,94,.45);color:#22c55e;padding:0;cursor:pointer}
.plus-btn svg{width:24px;height:24px;display:block}
.plus-btn:active{transform:scale(.94)}
.plus-menu{position:absolute;left:0;bottom:calc(100% + 10px);z-index:60;display:flex;flex-direction:column;gap:4px;min-width:190px;padding:8px;border-radius:16px;background:#131c2e;border:1px solid #2a3a55;box-shadow:0 12px 34px rgba(0,0,0,.5)}
.plus-menu.hidden{display:none}
.pm-item{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border-radius:12px;border:0;background:transparent;color:#e6edf7;font:inherit;font-size:14px;cursor:pointer;text-align:left}
.pm-item:active{background:rgba(255,255,255,.09)}
.pm-ico{font-size:18px;line-height:1;width:22px;text-align:center}
.pm-lbl{white-space:nowrap}
.input-wrap{position:relative}
.input-wrap #msgInput{padding-right:42px!important}
.mic-wifi{position:absolute;right:5px;bottom:5px;width:34px;height:34px;border:0;border-radius:50%;background:transparent;color:#8b97a8;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;transition:color .15s,transform .15s;z-index:2}
.mic-wifi svg{width:22px;height:22px;display:block}
.mic-wifi.rec-on{color:#22c55e;animation:recPulse 1s infinite}
.mic-wifi.rec-ready{color:#22c55e;background:rgba(34,197,94,.18)}
@keyframes recPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.15)}}
.loc-hint{font-size:11px;color:#9fb0c8;margin-top:4px}
.loc-once .loc-map{background:rgba(34,197,94,.12)}`;
    document.head.appendChild(st);
  }
  function openInMapApp(lat, lng, label) {
    if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) return toast("Konum yok", "err");
    const q = Number(lat).toFixed(6) + "," + Number(lng).toFixed(6);
    const geo = "geo:" + q + "?q=" + q + (label ? "(" + encodeURIComponent(label) + ")" : "");
    const web = "https://www.google.com/maps?q=" + q;
    const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    if (native) {
      try { window.open(geo, "_system"); return; } catch (e) {}
      try { const a = document.createElement("a"); a.href = geo; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
      setTimeout(() => { try { window.open(web, "_system"); } catch (e) {} }, 700);
    } else {
      try { window.open(web, "_blank"); } catch (e) {}
    }
  }
  function sendMapLocation() {
  if (__p2pLocDisabled()) return toast('Konum devre dışı', 'warn');
    const cid = S.activeChat; if (!cid) return;
    if (!navigator.geolocation) return toast("Konum desteklenmiyor", "err");
    toast("Konum alınıyor…");
    const _mapOk = async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      let addr = "";
      try { addr = await reverseGeo(lat, lng); } catch (e) {}
      if (!addr) addr = lat.toFixed(5) + ", " + lng.toFixed(5);
      const id = uid(), ts = Date.now();
      const reply = S.replyTo ? { who: S.replyTo.who, text: S.replyTo.text } : null;
      const payload = { id, me: true, type: "loc", once: true, live: false, lat, lng, addr, ts, reply };
      const recips = chatRecipients(cid);
      const gm = cid.indexOf("g:") === 0;
      if (gm) { try { ensureConnForGroup(recips); } catch (e) {} }
      recips.forEach(r => {
        if (!gm && !online(r)) return;
        if (gm) { const g = groups[cid.slice(2)]; if (!g) return; sendTo(r, { t: "loc-card", gid: g.id, gname: g.name, gavatar: g.avatar, members: g.members, from: P.id, mid: id, lat, lng, addr, ts, once: true }); }
        else sendTo(r, { t: "loc-card", mid: id, lat, lng, addr, ts, once: true });
      });
      pushMsg(cid, payload);
      hideReply();
      toast("Konum gönderildi", "ok");
    };
    const _mapErr = err => {
      if (err && err.code === 1) { toast(T("locDenied") || "Konum izni verilmedi", "err"); return; }
      navigator.geolocation.getCurrentPosition(_mapOk, () => { toast(T("locDenied") || "Konum alınamadı", "err"); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
    };
    navigator.geolocation.getCurrentPosition(_mapOk, _mapErr, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  function openLocationMap(x) {
    if (x.lat == null) return toast("Konum henüz alınmadı", "err");
    const l = mapLinks(x.lat, x.lng);
    openModal("locMapModal");
    $("locMapFrame").src = l.osm;
    $("locOpenGoogle").href = l.google; $("locOpenYandex").href = l.yandex;
  }

  /* ---------------- grup ---------------- */
  function openGroupModal(addToGid) {
    S.groupPick = new Set();
    const ul = $("groupMemberList"); ul.innerHTML = "";
    const g = addToGid ? groups[addToGid] : null;
    $("groupName").value = g ? g.name : "";
    $("groupAvatar").removeAttribute("src");
    const btn = $("createGroupBtn");
    if (g) { btn.dataset.gid = g.id; btn.textContent = T("addMember"); } else { delete btn.dataset.gid; btn.textContent = "Grubu Oluştur"; }
    const ids = Object.keys(contacts).filter(id => !g || g.members.indexOf(id) < 0);
    if (!ids.length) ul.innerHTML = '<li class="empty-list">Uygun kişi yok</li>';
    ids.forEach(id => {
      const c = contacts[id];
      const li = document.createElement("li");
      li.dataset.id = id;
      li.innerHTML = '<div class="avatar">' + (c.avatar ? '<img src="' + esc(c.avatar) + '">' : '<div class="avatar-fallback">' + esc((c.nick || "?").slice(0, 1).toUpperCase()) + "</div>") + '</div>' +
        '<div class="nm-wrap" style="flex:1;min-width:0"><span class="nm" style="display:block">' + esc(c.nick || id) + '</span><span class="sub">' + (online(id) ? "● çevrimiçi" : "○ çevrimdışı") + '</span></div>' +
        '<input type="checkbox" aria-label="Seç" />';
      const cb = li.querySelector("input");
      const toggle = () => {
        if (S.groupPick.has(id)) S.groupPick.delete(id); else S.groupPick.add(id);
        li.classList.toggle("on", S.groupPick.has(id)); cb.checked = S.groupPick.has(id);
        $("groupCount").textContent = "(" + S.groupPick.size + " seçili)";
      };
      li.onclick = e => { if (e.target !== cb) toggle(); else { if (cb.checked) S.groupPick.add(id); else S.groupPick.delete(id); li.classList.toggle("on", cb.checked); $("groupCount").textContent = "(" + S.groupPick.size + " seçili)"; } };
      ul.appendChild(li);
    });
    $("groupCount").textContent = "(0 seçili)";
    openModal("newGroupModal");
  }
  /* ---------------- grup: sohbet menüsünden üye ekle (arama + davet) ---------------- */
  function openGroupAddMember(gid) {
    const g = groups[gid]; if (!g) return;
    let md = document.getElementById("grpAddMemberModal");
    if (!md) {
      md = document.createElement("div");
      md.className = "modal hidden"; md.id = "grpAddMemberModal";
      md.innerHTML = '<div class="sheet glass"><header class="sheet-head"><h2>Gruba Üye Ekle</h2>' +
        '<button class="icon-btn" id="grpAddClose">✕</button></header><div class="sheet-body">' +
        '<div class="hint" id="grpAddTitle" style="margin-bottom:8px"></div>' +
        '<label class="field"><span>Ad, telefon numarası veya e-posta ile ara</span>' +
        '<input id="grpAddQuery" maxlength="80" autocomplete="off" placeholder="Örn. Ahmet, +90 5xx…, ad@mail.com" /></label>' +
        '<button class="btn primary block" id="grpAddSearch">Ara</button>' +
        '<ul class="pick-list" id="grpAddList" style="margin-top:10px"></ul>' +
        '<button class="btn primary block" id="grpAddSend" style="margin-top:10px">Seçilenleri Ekle</button>' +
        '<p class="hint" id="grpAddHint" style="margin-top:8px"></p>' +
        '</div></div>';
      document.body.appendChild(md);
      document.getElementById("grpAddClose").onclick = () => md.classList.add("hidden");
    }
    const title = document.getElementById("grpAddTitle");
    const q = document.getElementById("grpAddQuery");
    const list = document.getElementById("grpAddList");
    const hint = document.getElementById("grpAddHint");
    title.textContent = (g.name || "Grup") + " · yeni üye arayın";
    q.value = ""; list.innerHTML = ""; hint.textContent = "";
    md.classList.remove("hidden");
    setTimeout(() => { try { q.focus(); } catch (e) {} }, 60);
    function rowFor(r) {
      const li = document.createElement("li");
      li.dataset.uid = r.id || "";
      const nm = r.name || r.username || "Kullanıcı";
      const sub = r.username ? ("@" + r.username) : "";
      const st = (window.P2PGroupV2 && P2PGroupV2.inviteState) ? P2PGroupV2.inviteState(gid, r.id) : "";
      let right = "";
      if (st === "pending") right = '<span class="grp-inv-pending" style="font-size:12px;color:#f59e0b;white-space:nowrap">Cevap bekleniyor</span>';
      else if (st === "rejected") right = '<div class="grp-inv-rejbox" style="text-align:right"><div class="grp-inv-rej" style="font-size:12px;color:#ef4444">Kişi isteği kabul etmedi</div><div style="font-size:11px;color:#94a3b8;margin-top:2px">Tekrar göndermek ister misiniz?</div><button type="button" class="btn ghost xs grp-inv-retry" style="margin-top:4px">Tekrar gönder</button></div>';
      else right = '<input type="checkbox" aria-label="Ekle" />';
      li.innerHTML = '<div class="avatar">' + (r.avatar ? '<img src="' + esc(r.avatar) + '">' : '<div class="avatar-fallback">' + esc(String(nm).slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
        '<div class="nm-wrap" style="flex:1;min-width:0"><span class="nm" style="display:block">' + esc(nm) + '</span><span class="sub">' + esc(sub) + "</span></div>" + right;
      const cb = li.querySelector("input[type=checkbox]");
      if (cb) li.onclick = e => { if (e.target !== cb) cb.checked = !cb.checked; li.classList.toggle("on", cb.checked); };
      const rb = li.querySelector(".grp-inv-retry");
      if (rb) rb.onclick = e => {
        e.stopPropagation();
        const gg = groups[gid]; if (!gg) return;
        if (window.P2PGroupV2 && P2PGroupV2.invite) P2PGroupV2.invite(gg, r.id, P);
        const box = li.querySelector(".grp-inv-rejbox");
        if (box) box.outerHTML = '<span class="grp-inv-pending" style="font-size:12px;color:#f59e0b;white-space:nowrap">Cevap bekleniyor</span>';
        try { toast("Üyelik isteği tekrar gönderildi", "ok"); } catch (er) {}
      };
      return li;
    }
    function doSearch() {
      const v = String(q.value || "").trim();
      if (v.length < 2) { list.innerHTML = '<li class="empty-list">En az 2 karakter yazın</li>'; return; }
      list.innerHTML = '<li class="empty-list">Aranıyor…</li>';
      Promise.resolve((window.P2PCloud && window.P2PCloud.search) ? window.P2PCloud.search(v) : []).then(rows => {
        rows = rows || [];
        const have = (g.members || []).map(String), seen = {};
        const out = rows.filter(r => { const id = String(r.id || ""); if (!id || seen[id] || have.indexOf(id) >= 0 || id === P.id) return false; seen[id] = 1; return true; });
        if (!out.length) { list.innerHTML = '<li class="empty-list">Uygun kişi bulunamadı</li>'; return; }
        list.innerHTML = "";
        out.forEach(r => list.appendChild(rowFor(r)));
      }).catch(() => { list.innerHTML = '<li class="empty-list">Arama yapılamadı</li>'; });
    }
    document.getElementById("grpAddSearch").onclick = doSearch;
    q.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } };
    document.getElementById("grpAddSend").onclick = () => {
      const pick = [].slice.call(document.querySelectorAll("#grpAddList li[data-uid]")).filter(li => li.querySelector("input") && li.querySelector("input").checked);
      if (!pick.length) { hint.textContent = "En az bir kişi seçin"; return; }
      const gg = groups[gid]; if (!gg) return;
      gg.invites = Array.isArray(gg.invites) ? gg.invites : [];
      let n = 0;
      pick.forEach(li => {
        const uidTo = li.dataset.uid; if (!uidTo) return;
        if (gg.invites.indexOf(uidTo) < 0) gg.invites.push(uidTo);
        if (window.P2PGroupV2 && P2PGroupV2.invite) P2PGroupV2.invite(gg, uidTo, P);
        else sendTo(uidTo, { t: "ginv", gid: gg.id, name: gg.name, avatar: gg.avatar, members: gg.members, ts: gg.created, creator: gg.creator || P.id });
        n++;
      });
      save("p2p_groups", groups);
      hint.textContent = n + " kişiye eklendi. Kişi Gruplar sekmesinden onay verince üye olur.";
      list.innerHTML = ""; q.value = "";
      try { toast("Üyelik isteği gönderildi", "ok"); } catch (e) {}
    };
  }
  function createGroup() {
    const gid = $("createGroupBtn").dataset.gid;
    if (gid) { // üye davet et (kabul edince katılır)
      const g = groups[gid]; if (!g) return;
      const add = [...S.groupPick].filter(x => x !== P.id && g.members.indexOf(x) < 0);
      if (!add.length) return toast("Üye seçin", "err");
      g.invites = Array.isArray(g.invites) ? g.invites : [];
      add.forEach(m => {
        if (g.invites.indexOf(m) < 0) g.invites.push(m);
        if (window.P2PGroupV2 && P2PGroupV2.invite) P2PGroupV2.invite(g, m, P);
        else sendTo(m, { t: "ginv", gid: g.id, name: g.name, avatar: g.avatar, members: g.members, ts: g.created, creator: g.creator || P.id });
      });
      save("p2p_groups", groups);
      closeModal("newGroupModal"); renderAll(); toast("Davet gönderildi", "ok");
      try { if (window.P2PFeat && P2PFeat.renderCommunitiesTab) P2PFeat.renderCommunitiesTab(); } catch (e) {}
      return;
    }
    const name = $("groupName").value.trim();
    if (!name) return toast("Grup adı girin", "err");
    const inv = [...S.groupPick].filter(x => x !== P.id);
    if (inv.length < 1) return toast("En az 1 kişi seçin", "err");
    const g = { id: uid(), name, avatar: S.groupAvatarTemp || "", members: [P.id], invites: inv, created: Date.now(), creator: P.id, creatorNick: P.nick || "", admins: [] };
    groups[g.id] = g; save("p2p_groups", groups);
    inv.forEach(m => {
      if (window.P2PGroupV2 && P2PGroupV2.invite) P2PGroupV2.invite(g, m, P);
      else sendTo(m, { t: "ginv", gid: g.id, name: g.name, avatar: g.avatar, members: g.members, ts: g.created, creator: g.creator });
    });
    S.groupAvatarTemp = null;
    closeModal("newGroupModal"); toast("Grup oluşturuldu · davetler gönderildi", "ok");
    openChat("g:" + g.id); renderAll();
  }
  /* ---- grup rolleri ---- */
  function isGroupCreator(g, id) { return !!g && (g.creator || (g.members && g.members[0])) === id; }
  function isGroupAdmin(g, id) { return !!g && (g.admins || []).indexOf(id) >= 0; }
  function myGroupRole(g) { if (!g) return "member"; if (isGroupCreator(g, P.id)) return "creator"; if (isGroupAdmin(g, P.id)) return "admin"; return "member"; }
  function roleOf(g, id) { if (isGroupCreator(g, id)) return "creator"; if (isGroupAdmin(g, id)) return "admin"; return "member"; }
  function canKick(g, target) {
    if (target === P.id) return false;
    return myGroupRole(g) === "creator" && !isGroupCreator(g, target);
  }
  function renderGroupMgr(cid) {
    const g = groups[cid.slice(2)]; if (!g) return;
    $("groupMgrTitle").textContent = "Grup Üyeleri · " + g.name;
    const body = $("groupMgrBody"); body.innerHTML = "";
    const my = myGroupRole(g);
    g.members.forEach(id => {
      const c = profOf(id), r = roleOf(g, id);
      const row = document.createElement("div"); row.className = "member-row";
      const badge = r === "creator" ? '<span class="role-badge creator">Kurucu</span>' : r === "admin" ? '<span class="role-badge admin">Yönetici</span>' : '<span class="role-badge">Üye</span>';
      row.innerHTML = '<div class="avatar-mini">' + (c.avatar ? '<img src="' + esc(c.avatar) + '">' : '<div class="avatar-fallback">' + esc((c.nick || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
        '<div class="m-name">' + esc(id === P.id ? (P.nick || c.nick || "Ben") : (c.nick || id)) + (id === P.id ? " (Siz)" : "") + badge + "</div>";
      const act = document.createElement("div"); act.className = "m-act";
      if (my === "creator" && id !== P.id) {
        const pb = document.createElement("button"); pb.className = "btn ghost xs";
        pb.textContent = r === "admin" ? "Yetkiyi al" : "Yönetici yap";
        pb.onclick = () => setGroupAdmin(cid, id, r !== "admin");
        act.appendChild(pb);
      }
      if (canKick(g, id)) {
        const kb = document.createElement("button"); kb.className = "btn danger xs"; kb.textContent = "Çıkar";
        kb.onclick = () => kickGroupMember(cid, id);
        act.appendChild(kb);
      }
      row.appendChild(act); body.appendChild(row);
    });
    if (!g.members.length) body.innerHTML = '<p class="muted">Üye yok</p>';
    openModal("groupMgrModal");
  }
  function broadcastGroup(g, extra) {
    g.members.forEach(m => { if (m !== P.id) sendTo(m, Object.assign({ t: "gcreate", gid: g.id, name: g.name, avatar: g.avatar, members: g.members, ts: g.created, creator: g.creator, admins: g.admins || [] }, extra || {})); });
  }
  function kickGroupMember(cid, id) {
    const g = groups[cid.slice(2)]; if (!g || !canKick(g, id)) return;
    g.members = g.members.filter(m => m !== id);
    g.admins = (g.admins || []).filter(m => m !== id);
    save("p2p_groups", groups);
    broadcastGroup(g);
    sendTo(id, { t: "gkick", gid: g.id, name: g.name });   // çıkarılana özel bildirim
    toast("Üye gruptan çıkarıldı", "ok");
    renderGroupMgr(cid); renderChatHead(); renderAll();
  }
  function setGroupAdmin(cid, id, on) {
    const g = groups[cid.slice(2)]; if (!g || myGroupRole(g) !== "creator") return;
    g.admins = (g.admins || []).filter(m => m !== id);
    if (on) g.admins.push(id);
    save("p2p_groups", groups);
    broadcastGroup(g, { t: "gcreate" });
    sendTo(id, { t: "grole", gid: g.id, on: !!on });
    toast(on ? "Yönetici atandı" : "Yetki alındı", "ok");
    renderGroupMgr(cid);
  }
  function onGroupKick(rid, d) {
    const g = groups[d.gid]; if (!g) return;
    // Yalnızca kurucu veya yöneticinin çıkarma bildirimi kabul edilir
    if (roleOf(g, rid) === "member") return;
    const cid = "g:" + d.gid;
    delete groups[d.gid]; delete msgs[cid]; delete unread[cid];
    saveAll(); save("p2p_groups", groups);
    if (S.activeChat === cid) closeChat();
    toast("Gruptan çıkarıldınız: " + (d.name || ""), "err");
    renderAll();
  }
  function onGroupRole(rid, d) {
    const g = groups[d.gid]; if (!g) return;
    if (!isGroupCreator(g, rid)) return; // yalnızca kurucu yetki verebilir
    g.admins = (g.admins || []).filter(m => m !== P.id);
    if (d.on) g.admins.push(P.id);
    save("p2p_groups", groups);
    toast(d.on ? "Grupta yönetici yetkisi verildi" : "Yönetici yetkisi alındı", d.on ? "ok" : "err");
    renderChatHead(); renderAll();
  }

  function leaveGroup(cid) {
    var gid = String(cid || "").replace(/^g:/, "");
    if (window.P2PGroupV2 && window.P2PGroupV2.leave) { try { return window.P2PGroupV2.leave(gid); } catch (e) {} }
    // eski yol (yedek)
      const g = groups[cid.slice(2)]; if (!g) return;
      g.members = g.members.filter(m => m !== P.id);
      g.members.forEach(m => sendTo(m, { t: "gcreate", gid: g.id, name: g.name, avatar: g.avatar, members: g.members, ts: g.created }));
      delete groups[g.id]; delete msgs[cid]; save("p2p_groups", groups); saveAll();
      closeChat(); renderAll();
  }

  /* ---------------- görüşmeler ---------------- */
  const CALL = { on: false, kind: "audio", cid: null, chatId: null, stream: null, screen: null, camTrack: null,
    tiles: {}, calls: {}, start: 0, timer: null, muted: false, camOff: false, hand: false, roster: [], pending: null, analyzing: null };

  async function getMedia(kind) {
    const audioC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast("Bu cihaz/tarayıcı kamera-mikrofon erişimi desteklemiyor", "err"); return null;
    }
    // video: kademeli fallback (Android WebView katı kısıtlamalarda hata verebiliyor)
    if (kind === "video") {
      const V = { width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 1.7777777 } };
      const tries = [
        { video: Object.assign({ facingMode: "user" }, V), audio: audioC },
        { video: Object.assign({}, V), audio: audioC },
        { video: Object.assign({ facingMode: "user" }, V), audio: true },
        { video: true, audio: true }
      ];
      for (const c of tries) {
        try { return await navigator.mediaDevices.getUserMedia(c); } catch (e) { /* sonraki */ }
      }
      // kamera yok: en az sesle devam et
      try {
        const a = await navigator.mediaDevices.getUserMedia({ audio: audioC });
        toast("Kamera açılamadı; yalnızca ses ile bağlanılıyor", "err");
        CALL.kind = "audio";
        return a;
      } catch (e) { toast(T("camDenied"), "err"); return null; }
    }
    try { return await navigator.mediaDevices.getUserMedia({ audio: audioC }); }
    catch (e) {
      try { return await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (e2) { toast(T("camDenied"), "err"); return null; }
    }
  }
  function callTitle(cid) { return chatMeta(cid).name; }

  /* ---------------- kamera zoom: donanım + yazılım yedeği ---------------- */
  CALL.zoom = 1; CALL.fit = "contain"; CALL.speaker = true;
  async function applyZoom() {
    const z = Math.max(1, Math.min(3, CALL.zoom));
    CALL.zoom = z;
    let hw = false;
    try {
      const tr = CALL.stream && CALL.stream.getVideoTracks()[0];
      const caps = tr && tr.getCapabilities ? tr.getCapabilities() : null;
      if (caps && caps.zoom && tr.applyConstraints) {
        const max = caps.zoom.max, min = caps.zoom.min, step = caps.zoom.step || 0.1;
        const val = Math.min(max, min + (max - min) * ((z - 1) / 2));
        await tr.applyConstraints({ advanced: [{ zoom: val }] });
        hw = true;
      }
    } catch (e) { hw = false; }
    // donanım yoksa yazılım zoom: yalnızca yerel önizleme ölçeklenir
    const sv = $("selfVideo");
    if (sv) sv.style.transform = hw ? "" : "scale(" + z + ")";
    const lbl = $("zoomLabel");
    if (lbl) lbl.textContent = z.toFixed(1) + "x";
    return hw;
  }
  function zoomBy(d) { CALL.zoom = Math.max(1, Math.min(3, (CALL.zoom || 1) + d)); applyZoom(); }
  function setVideoFit(mode) {
    CALL.fit = mode === "cover" ? "cover" : "contain";
    document.querySelectorAll("#callOverlay video").forEach(v => { v.style.objectFit = CALL.fit; v.style.background = CALL.fit === "cover" ? "" : "#000"; });
    const b = $("fitBtn"); if (b) { b.textContent = CALL.fit === "cover" ? "⛶ Sığdır" : "⛶ Doldur"; b.classList.toggle("on", CALL.fit === "cover"); }
  }
  /* ---------------- kendi penceresini sürükle + yer değiştir ---------------- */
  function initSelfDrag() {
    const tile = $("selfTile"), stage = $("callStage");
    if (!tile || !stage || tile.dataset.dragInit) return;
    tile.dataset.dragInit = "1";
    let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false, moved = false, lastTap = 0;
    const bounds = () => {
      const st = stage.getBoundingClientRect(), r = tile.getBoundingClientRect();
      const barH = (document.querySelector(".call-bar") || {}).offsetHeight || 70;
      return { maxX: Math.max(0, st.width - r.width), maxY: Math.max(0, st.height - r.height - barH - 8) };
    };
    function place(x, y) {
      const b = bounds();
      const cx = Math.max(0, Math.min(b.maxX, x)), cy = Math.max(0, Math.min(b.maxY, y));
      tile.style.left = cx + "px"; tile.style.top = cy + "px";
      tile.style.right = "auto"; tile.style.bottom = "auto";
    }
    tile.addEventListener("pointerdown", e => {
      if (e.target.closest("button")) return;
      dragging = true; moved = false;
      const r = tile.getBoundingClientRect(), st = stage.getBoundingClientRect();
      ox = r.left - st.left; oy = r.top - st.top;
      sx = e.clientX; sy = e.clientY;
      try { tile.setPointerCapture(e.pointerId); } catch (err) {}
      tile.classList.add("dragging");
    });
    tile.addEventListener("pointermove", e => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      place(ox + dx, oy + dy);
    });
    const end = e => {
      if (!dragging) return;
      dragging = false; tile.classList.remove("dragging");
      if (!moved) {
        const now = Date.now();
        if (now - lastTap < 320) swapSelfMain();
        lastTap = now;
      }
    };
    tile.addEventListener("pointerup", end);
    tile.addEventListener("pointercancel", end);
  }
  // kendi görüntüsü ile büyük (ana) katılımcı görüntüsünü değiştir
  function swapSelfMain() {
    const sv = $("selfVideo");
    const pids = Object.keys(CALL.tiles || {});
    if (!sv || !pids.length) return toast("Değiştirilecek görüntü yok", "err");
    const mainPid = (typeof SPEAK !== "undefined" && SPEAK.main) || pids[0];
    const t = CALL.tiles[mainPid]; if (!t || !t.video) return;
    const a = sv.srcObject, b = t.video.srcObject;
    sv.srcObject = b; t.video.srcObject = a;
    sv.play().catch(() => {}); t.video.play().catch(() => {});
    toast("Görüntüler yer değiştirdi", "ok");
  }
  /* ---------------- hoparlör (akışı kesmeden) ---------------- */
  function toggleSpeaker() {
    CALL.speaker = !CALL.speaker;
    const vol = CALL.speaker ? 1 : 0.35;
    Object.values(CALL.tiles || {}).forEach(t => {
      try { t.audio.muted = !CALL.speaker; t.audio.volume = vol; } catch (e) {}
      try { t.video.muted = !CALL.speaker; t.video.volume = vol; } catch (e) {}
    });
    const b = $("speakerBtn"); if (b) { b.classList.toggle("off", !CALL.speaker); b.textContent = CALL.speaker ? "🔊" : "🔈"; }
    if (CALL.speaker) applySink();
    toast(CALL.speaker ? "Hoparlör açık" : "Hoparlör kısık", "ok");
  }

  // Aramalar sekmesindeki geri arama: kişiyi seçilen türde (sesli/görüntülü) arar
  window.P2PCallBack = function (peerId, kind) {
    if (!peerId || !contacts[peerId]) return toast("Kişi bulunamadı", "err");
    const prev = S.activeChat;
    S.activeChat = peerId;
    Promise.resolve(startCall(kind === "video" ? "video" : "audio")).finally(() => { if (!CALL.on) S.activeChat = prev; });
  };
  async function startCall(kind) {

// t-block-v1-call-guard
try {
  var _cid = (S && S.activeChat) ? S.activeChat : (window.curChatId || window.activeChatId || '');
  if (_cid) { var ok = await ensureNotBlocked(_cid, 'call'); if(!ok) return; }
} catch(e) {}


    const cid = S.activeChat; if (!cid) return;
    const recips = chatRecipients(cid).filter(reachable);
    if (!recips.length) return toast(T("onlineOnly"), "err");
    try { if (cid.indexOf("g:") === 0) await ensureConnForGroup(recips); } catch (e) {}
    if (CALL.on) return;
    const stream = await getMedia(kind);
    if (!stream) return;
    CALL.state = "calling";
    CALL.on = true; CALL.kind = kind; CALL.cid = uid(); CALL.chatId = cid; CALL.stream = stream;
    CALL.tiles = {}; CALL.calls = {}; CALL.roster = []; CALL.start = Date.now(); CALL.hand = false;
    CALL.logId = "out:" + Date.now(); CALL.logPeer = cid; CALL.logAnswered = false; CALL.logDir = "out"; CALL.logKind = kind === "video" ? "video" : "audio";
    $("videoGrid").innerHTML = ""; $("callChatList").innerHTML = ""; $("callChatPanel").classList.add("hidden");
    $("callTitle").textContent = callTitle(cid) + (kind === "video" ? " · Toplantı" : " · Sesli");
    $("callOverlay").classList.remove("hidden");
    $("camBtn").style.display = kind === "video" ? "" : "none";
    $("shareBtn").style.display = kind === "video" ? "" : "none";
    $("videoGrid").classList.toggle("single", recips.length === 1);
    setSelfStream(stream);
    CALL.facing = "user"; resetSpeaker(); startSpeakerLoop();
    $("flipCamBtn").style.display = kind === "video" ? "" : "none";
    ["zoomOutBtn", "zoomInBtn", "fitBtn", "swapBtn"].forEach(id => { const el = $(id); if (el) el.style.display = kind === "video" ? "" : "none"; });
    CALL.zoom = 1; CALL.fit = "contain";
    try { setVideoFit("contain"); initSelfDrag(); } catch (e) {}
    CALL.timer = setInterval(updateCallTimer, 1000);
    updateCallTimer();
    SND.ring(kind, false);
    recips.forEach(r => sendTo(r, { t: "call", cid: CALL.cid, kind, from: P.id, fromNick: P.nick, avatar: P.avatar, gid: cid.indexOf("g:") === 0 ? cid.slice(2) : null, gname: chatMeta(cid).name }));
    setTimeout(() => { if (CALL.on && !Object.keys(CALL.tiles).length) { toast("Kimse yanıt vermedi", "err"); endCall(true); } }, 45000);
  }

  function setSelfStream(stream) {
    const v = $("selfVideo");
    if (v) { v.muted = true; v.autoplay = true; v.setAttribute("playsinline", ""); v.srcObject = stream; v.play().catch(() => {}); }
    if (CALL.kind === "audio") $("selfTile").style.display = "none"; else $("selfTile").style.display = "";
  }

  async function onIncomingCall(rid, d) {
    if (CALL.on) { sendTo(rid, { t: "call-no", cid: d.cid }); return; }
    CALL.pending = { rid, d };
    CALL.logDir = "in"; CALL.logPeer = rid; CALL.logKind = d.kind === "video" ? "video" : "audio";
    const c = contacts[rid] || { nick: d.fromNick || rid, avatar: d.avatar };
    $("incName").textContent = c.nick || d.fromNick || "Arama";
    paintAvatar($("incAvatar"), c.avatar, c.nick);
    $("incKind").textContent = (d.kind === "video" ? "📹 Görüntülü toplantı daveti" : "📞 Sesli arama") + (d.gname ? " · " + d.gname : "");
    
    // t-block-v1-incoming-guard
    try {
      var _rid = rid;
      if (_rid) {
        var _bs = (window.P2PCloud && P2PCloud.blockState) ? await P2PCloud.blockState(_rid) : null;
        if (_bs && (_bs.i_block || _bs.they_block)) {
          try { sendTo(_rid, { t: 'call-no', cid: d.cid }); } catch(e) {}
          SND.ring('audio', false);
          return;
        }
      }
    } catch(e) {}
$("incomingCallModal").classList.remove("hidden");
    SND.ring(d.kind, true);
  }

  async function acceptCall() {
    const p = CALL.pending; if (!p) return;
    SND.ring("audio", false);
    $("incomingCallModal").classList.add("hidden");
    const stream = await getMedia(p.d.kind);
    if (!stream) { sendTo(p.rid, { t: "call-no", cid: p.d.cid }); CALL.pending = null; return; }
    CALL.on = true; CALL.kind = p.d.kind; CALL.cid = p.d.cid; CALL.chatId = p.d.gid ? "g:" + p.d.gid : p.rid;
    CALL.stream = stream; CALL.tiles = {}; CALL.calls = {}; CALL.start = Date.now(); CALL.roster = [];
    $("videoGrid").innerHTML = "";
    $("callTitle").textContent = (contacts[p.rid] ? contacts[p.rid].nick : "Görüşme") + (p.d.kind === "video" ? " · Toplantı" : " · Sesli");
    $("callOverlay").classList.remove("hidden");
    $("camBtn").style.display = p.d.kind === "video" ? "" : "none";
    $("shareBtn").style.display = p.d.kind === "video" ? "" : "none";
    setSelfStream(stream);
    CALL.facing = "user"; resetSpeaker(); startSpeakerLoop();
    $("flipCamBtn").style.display = p.d.kind === "video" ? "" : "none";
    CALL.timer = setInterval(updateCallTimer, 1000); updateCallTimer();
    addTile(p.rid, (contacts[p.rid] || {}).nick || p.d.fromNick, (contacts[p.rid] || {}).avatar);
    sendTo(p.rid, { t: "call-ok", cid: p.d.cid, from: P.id });
    // yeni katılan, mevcut katılımcıları arar (mesh)
    mediaCall(p.rid);
    CALL.pending = null;
  }
  function rejectCall() {
    const p = CALL.pending; if (!p) return;
    SND.ring("audio", false);
    sendTo(p.rid, { t: "call-no", cid: p.d.cid });
    if (window.P2PFeat) window.P2PFeat.logCall({ peer: p.rid, dir: "in", answered: false, kind: p.d.kind === "video" ? "video" : "audio" });
    $("incomingCallModal").classList.add("hidden"); CALL.pending = null;
  }

  function onCallAccepted(rid, d) {
    if (!CALL.on) return;
    CALL.logAnswered = true;
    const list = Object.keys(CALL.tiles).filter(x => x !== rid);
    sendTo(rid, { t: "call-roster", cid: d.cid, list });
    if (!CALL.tiles[rid]) addTile(rid, (contacts[rid] || {}).nick || rid, (contacts[rid] || {}).avatar);
  }
  function onRoster(rid, d) {
    (d.list || []).forEach(pid => { if (pid !== P.id && !CALL.calls[pid]) mediaCall(pid); });
  }
  /* Arama hedefi: cihaz kayitta "PREFIX+uid~devkey" kullanir (faz2 coklu cihaz).
     Kayitli tam peer kimligini canli veri baglantisindan cozer; yoksa eski bicime duser. */
  function callTargetFor(pid) {
    const m = S.peers[pid];
    if (m) {
      const ks = Object.keys(m);
      for (let i = ks.length - 1; i >= 0; i--) { const c = m[ks[i]]; if (c && c.open) return ks[i]; }
      if (ks.length) return ks[ks.length - 1];
    }
    if (S.conns[pid] && S.conns[pid].peer) return S.conns[pid].peer;
    return PREFIX + pid;
  }
  function mediaCall(pid) {
    if (!S.peer || !CALL.stream) return;
    const t = callTargetFor(pid);
    const c = S.peer.call(t, CALL.stream, { metadata: { cid: CALL.cid } });
    if (c) { CALL.calls[pid] = c; wireCall(c, pid); }
    if (t !== PREFIX + pid && S.peer && typeof S.peer.on === "function") {
      CALL._retryPeer = t; CALL._retryPid = pid;
      if (!CALL._retryHooked) {
        CALL._retryHooked = true;
        try {
          S.peer.on("error", function (err) {
            if (!err || err.type !== "peer-unavailable") return;
            const rp = CALL._retryPid, rt = CALL._retryPeer;
            if (!rp || !rt || !CALL.stream) return;
            const cur = CALL.calls[rp];
            if (!cur || cur.peer !== rt) return;
            try { const c2 = S.peer.call(PREFIX + rp, CALL.stream, { metadata: { cid: CALL.cid } }); if (c2) { CALL.calls[rp] = c2; wireCall(c2, rp); } } catch (e) {}
          });
        } catch (e) {}
      }
    }
  }
  function onMediaCall(c) {
    if (!CALL.on || !CALL.stream) { try { c.close(); } catch (e) {} return; }
    const pid = uidOf(c.peer);
    c.answer(CALL.stream);
    CALL.calls[pid] = c;
    wireCall(c, pid);
    addTile(pid, (contacts[pid] || {}).nick || pid, (contacts[pid] || {}).avatar);
  }
  function wireCall(c, pid) {
    c.on("stream", remote => {
      const t = addTile(pid, (contacts[pid] || {}).nick || pid, (contacts[pid] || {}).avatar);
      t.video.srcObject = remote;
      t.video.play().catch(() => {});
      t.audio.srcObject = remote;
      t.audio.play().catch(() => {});
      t.el.querySelector(".ph").style.display = "none";
      applySink();
      analyze(pid, remote);
    });
    c.on("close", () => removeTile(pid));
    c.on("error", () => removeTile(pid));
  }
  function addTile(pid, name, avatar) {
    if (CALL.tiles[pid]) return CALL.tiles[pid];
    const el = document.createElement("div");
    el.className = "tile"; el.dataset.pid = pid;
    el.innerHTML = '<div class="ph">' + (avatar ? '<img src="' + esc(avatar) + '" style="width:84px;height:84px;border-radius:50%;object-fit:cover">' : '<div class="avatar-fallback">' + esc((name || "?").slice(0, 1).toUpperCase()) + "</div>") + "</div>" +
      '<video autoplay playsinline></video><div class="tile-name">' + esc(name || pid) + "</div>";
    $("videoGrid").appendChild(el);
    const audio = new Audio(); audio.autoplay = true; audio.style.display = "none"; document.body.appendChild(audio);
    const vid = el.querySelector("video");
    vid.autoplay = true; vid.setAttribute("playsinline", ""); vid.setAttribute("webkit-playsinline", "");
    const t = { el, video: vid, audio, name };
    CALL.tiles[pid] = t;
    $("videoGrid").classList.toggle("single", Object.keys(CALL.tiles).length === 1);
    if (typeof layoutSpeaker === "function") setTimeout(layoutSpeaker, 0);
    return t;
  }
  function removeTile(pid) {
    const t = CALL.tiles[pid]; if (!t) return;
    try { t.audio.pause(); t.audio.srcObject = null; t.audio.remove(); } catch (e) {}
    t.el.remove(); delete CALL.tiles[pid];
    if (SPEAK.pinned === pid) SPEAK.pinned = null;
    if (typeof layoutSpeaker === "function") setTimeout(layoutSpeaker, 0);
    if (CALL.analyzing && CALL.analyzing[pid]) { try { const bx = CALL.analyzing[pid]; if (!bx.closed) { bx.closed = true; bx.ctx.close(); } } catch (e) {} delete CALL.analyzing[pid]; }
    if (!Object.keys(CALL.tiles).length && CALL.on && CALL.state !== "calling") { /* bekle */ }
  }
  function analyze(pid, stream) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      CALL.analyzing = CALL.analyzing || {};
      if (CALL.analyzing[pid]) return;
      if (!CALL._acMuted) { /* ses izi susturulmaz */ }
      const ctx = new AC(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
      an.fftSize = 512; src.connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const box = { ctx, closed: false };
      CALL.analyzing[pid] = box;
      const loop = () => {
        if (!CALL.tiles[pid] || !CALL.on) { try { if (!box.closed) { box.closed = true; ctx.close(); } } catch (e) {} return; }
        an.getByteFrequencyData(data);
        let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i];
        const lvl = sum / data.length;
        CALL.tiles[pid].el.classList.toggle("speaking", lvl > 14);
        if (lvl > 14) { CALL.lastSpeakerPid = pid; CALL.lastSpeakerTs = Date.now(); }
        setTimeout(loop, 260);
      };
      loop();
    } catch (e) {}
  }
  /* ---- konuşmacı odaklı sahne ---- */
  const SPEAK = { main: null, pinned: null, timer: null };
  function layoutSpeaker() {
    const grid = $("videoGrid"); if (!grid) return;
    const pids = Object.keys(CALL.tiles);
    if (pids.length < 2) { grid.classList.remove("speaker-mode"); pids.forEach(p => { CALL.tiles[p].el.classList.remove("main", "strip", "pinned"); }); return; }
    grid.classList.add("speaker-mode");
    let mainPid = SPEAK.pinned && CALL.tiles[SPEAK.pinned] ? SPEAK.pinned : null;
    if (!mainPid) mainPid = (CALL.lastSpeakerPid && CALL.tiles[CALL.lastSpeakerPid]) ? CALL.lastSpeakerPid : pids[0];
    SPEAK.main = mainPid;
    let strip = grid.querySelector(".film-strip");
    if (!strip) { strip = document.createElement("div"); strip.className = "film-strip"; grid.appendChild(strip); }
    // ana tile
    const mainT = CALL.tiles[mainPid];
    mainT.el.classList.add("main"); mainT.el.classList.remove("strip");
    mainT.el.classList.toggle("pinned", SPEAK.pinned === mainPid);
    grid.insertBefore(mainT.el, grid.firstChild);
    // diğerleri film şeridine
    pids.filter(p => p !== mainPid).forEach(p => {
      const t = CALL.tiles[p];
      t.el.classList.remove("main"); t.el.classList.add("strip");
      t.el.classList.toggle("pinned", SPEAK.pinned === p);
      if (t.el.parentNode !== strip) strip.appendChild(t.el);
      t.el.onclick = () => { SPEAK.pinned = SPEAK.pinned === p ? null : p; layoutSpeaker(); };
    });
    mainT.el.onclick = () => { SPEAK.pinned = SPEAK.pinned === mainPid ? null : mainPid; layoutSpeaker(); };
  }
  function startSpeakerLoop() {
    if (SPEAK.timer) return;
    SPEAK.timer = setInterval(() => {
      if (!CALL.on) { clearInterval(SPEAK.timer); SPEAK.timer = null; return; }
      if (SPEAK.pinned && !CALL.tiles[SPEAK.pinned]) SPEAK.pinned = null;
      // konuşmacı değişti mi? (son 1.2 sn içinde konuşan)
      const recent = CALL.lastSpeakerPid && Date.now() - (CALL.lastSpeakerTs || 0) < 1200;
      if (!SPEAK.pinned && recent && CALL.lastSpeakerPid !== SPEAK.main) layoutSpeaker();
      else if (!recent && !SPEAK.main) layoutSpeaker();
    }, 500);
  }
  function resetSpeaker() {
    if (SPEAK.timer) clearInterval(SPEAK.timer);
    SPEAK.timer = null; SPEAK.main = null; SPEAK.pinned = null; CALL.lastSpeakerPid = null;
    const g = $("videoGrid"); if (g) g.classList.remove("speaker-mode");
  }

  /* ---- kamera değiştirme (ön / arka) ---- */
  CALL.facing = "user";
  async function flipCamera() {
    if (!CALL.on || CALL.kind !== "video" || !CALL.stream) return;
    if (CALL.screen) return toast("Ekran paylaşımı açıkken kamera değiştirilemez", "err");
    const next = CALL.facing === "user" ? "environment" : "user";
    let ns;
    try {
      ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next } } });
    } catch (e) {
      try { ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } }); }
      catch (e2) { return toast("Bu cihazda diğer kamera bulunamadı", "err"); }
    }
    const newTrack = ns.getVideoTracks()[0]; if (!newTrack) return;
    // SES İZİNE DOKUNMA: görüşme boyunca tek MediaStreamTrack olarak kalır
    const audioTracks = CALL.stream.getAudioTracks();
    const oldTracks = CALL.stream.getVideoTracks();
    oldTracks.forEach(t => { CALL.stream.removeTrack(t); t.stop(); });
    CALL.stream.addTrack(newTrack);
    if (CALL.camOff) newTrack.enabled = false;
    CALL.facing = next;
    Object.values(CALL.calls).forEach(c => {
      try { const s = c.peerConnection.getSenders().find(x => x.track && x.track.kind === "video") || c.peerConnection.getSenders().find(x => x.track === null); s && s.replaceTrack(newTrack); } catch (e) {}
    });
    $("selfVideo").srcObject = CALL.stream;
    $("selfVideo").play().catch(() => {});
    // ses izleri hâlâ yerinde mi? (kesinti koruması)
    if (audioTracks.length && CALL.stream.getAudioTracks().length === 0) {
      audioTracks.forEach(t => { try { CALL.stream.addTrack(t); } catch (e) {} });
    }
    applyZoom();
    toast(next === "environment" ? "Arka kamera" : "Ön kamera", "ok");
  }

  function updateCallTimer() {
    const s = Math.floor((Date.now() - CALL.start) / 1000);
    $("callTimer").textContent = pad2(Math.floor(s / 60)) + ":" + pad2(s % 60);
  }
  function endCall(send) {
    if (window.P2PFeat && CALL.on && CALL.logPeer) {
      const answered = !!CALL.logAnswered;
      const durSec = answered && CALL.start ? (Date.now() - CALL.start) / 1000 : 0;
      window.P2PFeat.logCall({ peer: CALL.logPeer, dir: CALL.logDir || "out", answered, durSec, kind: CALL.logKind || "audio" });
      CALL.logPeer = null;
    }
    if (send !== false) {
      Object.keys(CALL.calls).forEach(pid => sendTo(pid, { t: "call-end", cid: CALL.cid }));
      if (CALL.cid) broadcast({ t: "call-end", cid: CALL.cid });
    }
    Object.keys(CALL.calls).forEach(pid => { try { CALL.calls[pid].close(); } catch (e) {} });
    Object.keys(CALL.tiles).forEach(removeTile);
    if (CALL.stream) CALL.stream.getTracks().forEach(t => t.stop());
    if (CALL.screen) CALL.screen.getTracks().forEach(t => t.stop());
    clearInterval(CALL.timer);
    Object.assign(CALL, { on: false, cid: null, stream: null, screen: null, calls: {}, tiles: {}, timer: null, state: "" });
    $("callOverlay").classList.add("hidden");
    $("callChatPanel").classList.add("hidden");
    SND.ring("audio", false);
  }
  function toggleMic() {
    if (!CALL.stream) return;
    CALL.muted = !CALL.muted;
    CALL.stream.getAudioTracks().forEach(t => t.enabled = !CALL.muted);
    $("micBtn").classList.toggle("off", CALL.muted);
    $("micBtn").textContent = CALL.muted ? "🔇" : "🎙️";
  }
  function toggleCam() {
    if (!CALL.stream) return;
    CALL.camOff = !CALL.camOff;
    CALL.stream.getVideoTracks().forEach(t => t.enabled = !CALL.camOff);
    $("camBtn").classList.toggle("off", CALL.camOff);
    $("camBtn").textContent = CALL.camOff ? "🚫" : "📹";
    $("selfVideo").classList.toggle("off", CALL.camOff);
  }
  async function toggleShare() {
    if (!CALL.on) return;
    if (CALL.screen) { // kapat
      CALL.screen.getTracks().forEach(t => t.stop());
      CALL.screen = null;
      const cam = CALL.stream.getVideoTracks()[0];
      Object.values(CALL.calls).forEach(c => { try { const s = c.peerConnection.getSenders().find(x => x.track && x.track.kind === "video"); s && cam && s.replaceTrack(cam); } catch (e) {} });
      if (cam) $("selfVideo").srcObject = CALL.stream;
      $("shareBtn").classList.remove("on");
      broadcast({ t: "call-hand", cid: CALL.cid, from: P.id, on: false, name: P.nick });
      toast(T("shareOff"));
      return;
    }
    try {
      CALL.screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } catch (e) { return; }
    const track = CALL.screen.getVideoTracks()[0];
    Object.values(CALL.calls).forEach(c => { try { const s = c.peerConnection.getSenders().find(x => x.track && x.track.kind === "video"); s && s.replaceTrack(track); } catch (e) {} });
    $("selfVideo").srcObject = CALL.screen;
    $("shareBtn").classList.add("on");
    track.onended = () => { if (CALL.screen) toggleShare(); };
    toast(T("shareOn"), "ok");
  }
  function toggleHand() {
    CALL.hand = !CALL.hand;
    $("handBtn").classList.toggle("on", CALL.hand);
    broadcast({ t: "call-hand", cid: CALL.cid, from: P.id, on: CALL.hand, name: P.nick });
    setHand(P.id, CALL.hand, "Siz");
  }
  function setHand(pid, on, name) {
    const t = CALL.tiles[pid];
    if (t) {
      let h = t.el.querySelector(".hand");
      if (on && !h) { h = document.createElement("div"); h.className = "hand"; h.textContent = "✋"; t.el.appendChild(h); }
      if (!on && h) h.remove();
    }
    if (on) toast((name || "Katılımcı") + " el kaldırdı ✋");
  }
  function addCallChat(name, text, mine) {
    const d = document.createElement("div"); d.className = "cm";
    d.innerHTML = "<b>" + esc(name) + "</b>" + esc(text);
    $("callChatList").appendChild(d);
    $("callChatList").scrollTop = 1e9;
  }
  function applySink() {
    const sel = $("speakerSelect"); if (!sel || !sel.value) return;
    Object.values(CALL.tiles).forEach(t => {
      if (t.audio.setSinkId) t.audio.setSinkId(sel.value).catch(() => {});
      if (t.video.setSinkId) t.video.setSinkId(sel.value).catch(() => {});
    });
  }
  async function fillSpeakers() {
    const sel = $("speakerSelect");
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const outs = devs.filter(d => d.kind === "audiooutput");
      sel.innerHTML = outs.map((d, i) => '<option value="' + d.deviceId + '">' + esc(d.label || ("Çıkış " + (i + 1))) + "</option>").join("") || '<option value="">Varsayılan</option>';
      sel.classList.toggle("hidden", outs.length < 2);
    } catch (e) { sel.classList.add("hidden"); }
  }

  /* ---------------- PIN / kilit ---------------- */
  function lockScreen() {
    if (!P.pin) { toast("Önce profil ayarlarından PIN belirleyin", "err"); return; }
    S.locked = true; S.pinBuf = "";
    $("lockScreen").classList.remove("hidden");
    paintPin();
  }
  function paintPin() {
    $$("#pinDots i").forEach((i, k) => i.classList.toggle("on", k < S.pinBuf.length));
    $("pinErr").textContent = "";
  }
  function unlockCheck() {
    if (S.pinBuf === P.pin) {
      S.locked = false; $("lockScreen").classList.add("hidden"); S.pinBuf = ""; paintPin();
    } else {
      $("pinErr").textContent = T("pinWrong"); S.pinBuf = ""; paintPin();
      setTimeout(() => paintPin(), 400);
    }
  }

  /* ---------------- modal yardımcı ---------------- */
  function openModal(id) { const el = $(id); if (el) el.classList.remove("hidden"); }
  function closeModal(id) { const el = $(id); if (el) el.classList.add("hidden"); }
  function closeAllModals() { $$(".modal").forEach(m => m.classList.add("hidden")); }

  let menuItems = [];
  function openMenu(anchor, items) {
    const m = $("chatMenu");
    m.innerHTML = "";
    items.forEach(it => {
      const b = document.createElement("button");
      b.textContent = it.label; if (it.cls) b.className = it.cls;
      b.onclick = () => { m.classList.add("hidden"); it.fn(); };
      m.appendChild(b);
    });
    const r = anchor.getBoundingClientRect();
    m.classList.remove("hidden");
    const mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.min(window.innerWidth - mw - 10, Math.max(8, r.right - mw)) + "px";
    m.style.top = Math.min(window.innerHeight - mh - 10, r.bottom + 6) + "px";
  }

  /* ---------------- profil ---------------- */
  // Gerçek ağ durumu: navigator.onLine + PeerJS open/disconnected
  function netState() {
    const on = (typeof navigator !== "undefined") ? navigator.onLine !== false : true;
    let cloudOk = false;
    try { cloudOk = !!(window.P2PCloud && typeof window.P2PCloud.client === "function" && window.P2PCloud.client()); } catch (e) { cloudOk = false; }
    if (!on || !cloudOk) return { online: (navigator.onLine !== false), label: "", cls: "off" };
    return { online: true, label: "", cls: "on" };
  }
  function paintNetBadge() {
    const info = document.querySelector(".me-info"); if (!info) return;
    let b = document.getElementById("meNetBadge");
    if (!b) { b = document.createElement("div"); b.id = "meNetBadge"; b.className = "me-net"; info.appendChild(b); }
    const st = netState();
    b.textContent = "";
    b.className = "me-net " + st.cls;
    const foot = $("peerState");
    if (foot) foot.textContent = st.online ? "bağlı" : "bağlantı yok";
  }
  function paintProfileUI() {
    if (!P) return;
    paintPfp($("meAvatar"), P.avatar, P.nick);
    $("meName").textContent = P.nick || "—";
    $("meSlogan").textContent = P.slogan || "";
    const s = st(P.status);
    try { if ($("meStatusDot")) $("meStatusDot").style.background = netState().online ? "#22c55e" : "#64748b"; } catch (e) {}
    try { if ($("statusChipDot")) $("statusChipDot").className = "dot " + s.color; } catch (e) {}
    try { if ($("statusChipText")) $("statusChipText").textContent = T(s.label); } catch (e) {}
    $("meName").style.opacity = "1";
    if (P.status === "dnd") $("meSlogan").title = T("dndOn");
    paintNetBadge();
    renderQR();
  }
  function openProfile(tab) {
    $("profNick").value = P.nick || "";
    $("profSlogan").value = P.slogan || "";
    let phOpen = P.phone || "";
    if (!phOpen) { try { const st = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); if (st && st.phone) { phOpen = st.phone; P.phone = phOpen; } } catch (e) {} }
    const phOpenEl = $("profPhone");
    if (phOpenEl) {
      phOpenEl.value = phOpen;
      if (window.__p2pAdminRole) { phOpenEl.readOnly = false; phOpenEl.removeAttribute("readonly"); phOpenEl.title = "Admin: telefon numaranızı değiştirebilirsiniz"; }
      else if (phOpen) { phOpenEl.readOnly = true; phOpenEl.setAttribute("readonly", "readonly"); }
      else { phOpenEl.readOnly = false; phOpenEl.removeAttribute("readonly"); }
    }
    /* t78: Buluttaki guncel telefon numarasini getir (admin panelden degismis olabilir) */
    try {
      if (window.P2PCloud && P2PCloud.myPhone) {
        P2PCloud.myPhone().then(function (cp) {
          if (!cp) return;
          try { if (window.__p2pNormPhone) cp = window.__p2pNormPhone(cp) || cp; } catch (e0) {}
          if (!P.phone || P.phone !== cp) { P.phone = cp; save("p2p_profile_v2", P); }
          const el = $("profPhone");
          if (el && document.activeElement !== el) el.value = cp;
          try { localStorage.setItem("p2p_qr_phone", cp); } catch (e1) {}
          if (window.__p2pAdminRole) { if (el) { el.readOnly = false; el.removeAttribute("readonly"); } }
          else if (el && cp) { el.readOnly = true; el.setAttribute("readonly", "readonly"); }
          paintProfileUI();
        }).catch(function () {});
      }
      if (window.P2PCloud && P2PCloud.myProfile) {
        P2PCloud.myProfile().then(function (cp2) {
          if (cp2 && cp2.role === "admin") {
            window.__p2pAdminRole = true;
            const el = $("profPhone");
            if (el) { el.readOnly = false; el.removeAttribute("readonly"); el.title = "Admin: telefon numaranızı değiştirebilirsiniz"; }
          }
        }).catch(function () {});
      }
    } catch (e) {}
    paintPfp($("profAvatar"), P.avatar, P.nick);
    $$("#profStatusPicker .st-opt").forEach(b => b.classList.toggle("on", b.dataset.status === P.status));
    $$("#themeSeg button").forEach(b => b.classList.toggle("on", b.dataset.themeVal === meta.theme));
    $("profLang").value = I18N.getLang() || "tr";
    /* location ui removed */
    $("sndMsg").value = (P.sounds && P.sounds.msg) || "crystal";
    $("sndCall").value = (P.sounds && P.sounds.call) || "corporate";
    $("sndVideo").value = (P.sounds && P.sounds.video) || "meeting";
    $("pinToggle").checked = !!P.pin;
    $("autoLockToggle").checked = !!P.autoLock;
    $("pinInput").value = "";
    renderBlockedList();
    renderQR();
    switchTab(tab || "tabProfile");
    openModal("profileModal");
    paintAdminSwitch();
  }
  async function paintAdminSwitch() {
    const host = $("tabProfile");
    if (!host) return;
    const old = $("adminSwitchBtn"); if (old) old.remove();
    try {
      const cp = (window.P2PCloud && window.P2PCloud.myProfile) ? await window.P2PCloud.myProfile() : null;
      if (!cp || cp.role !== "admin") return;
      const b = document.createElement("a");
      b.id = "adminSwitchBtn";
      b.href = "https://lkrknc-commits.github.io/metodis-chat/admin/";
      b.target = "_blank"; b.rel = "noopener";
      b.className = "btn block";
      b.style.cssText = "margin:10px 0 2px;text-decoration:none;display:block;text-align:center;" +
        "background:#2b3a55;color:#cfe0f7;border-radius:10px;padding:11px;font-weight:600";
      b.textContent = "\uD83D\uDEE1 Admin paneline geç";
      host.insertBefore(b, host.firstChild);
    } catch (e) {}
  }
  function switchTab(id) {
    $$("#profTabs .tab").forEach(t => t.classList.toggle("active", t.dataset.tab === id));
    $$(".tab-panel").forEach(p => p.classList.toggle("active", p.id === id));
  }
  function renderBlockedList() {
    const ul = $("blockedList"); if (!ul) return;
    const ids = Object.keys(blocked);
    if (!ids.length) { ul.innerHTML = '<li class="muted" style="background:transparent;padding-left:0">Engellenen yok</li>'; return; }
    ul.innerHTML = "";
    ids.forEach(id => {
      const li = document.createElement("li");
      li.innerHTML = '<span>Blocked user</span><button class="btn ghost sm">' + T("unblock") + '</button>';
      li.querySelector("button").onclick = () => { delete blocked[id]; save("p2p_blocked", blocked); renderBlockedList(); renderAll(); };
      ul.appendChild(li);
    });
  }

  /* ---------------- profil fotografi tazeleme (bulut avatar_url) ---------------- */
  function avatarTazele() {
    try {
      var CL = window.P2PCloud; if (!CL || typeof CL.profilesByIds !== "function") return;
      var ids = [], map = {};
      Object.keys(contacts || {}).forEach(function (cid) {
        var c = contacts[cid] || {};
        var pid = String(c.profileId || "").trim();
        if (!pid && uuidMu(cid)) pid = cid;
        if (!pid) return;
        if (ids.indexOf(pid) < 0) ids.push(pid);
        (map[pid] = map[pid] || []).push(cid);
      });
      if (!ids.length) return;
      Promise.resolve(CL.profilesByIds(ids, false)).then(function (rows) {
        if (!rows) return;
        var chg = false, delChg = false;
        Object.keys(map).forEach(function (pid) {
          var r = rows[pid];
          if (!r) {
            if (!isDeletedId(pid)) { markDeletedId(pid); delChg = true; }
            map[pid].forEach(function (cid) { if (!isDeletedId(cid)) { markDeletedId(cid); delChg = true; } });
            return;
          }
          var av = r.avatar_url || "";
          if (!av) return;
          map[pid].forEach(function (cid) {
            var cc = contacts[cid]; if (!cc) return;
            if (cc.avatar !== av) { cc.avatar = av; chg = true; }
          });
        });
        if (chg || delChg) {
          try { save("p2p_contacts", contacts); } catch (e) {}
          try { renderChatList(); } catch (e) {}
          try { if (S.activeChat) renderChatHead(); } catch (e) {}
        }
      }).catch(function () {});
    } catch (e) {}
  }
  try { setInterval(avatarTazele, 45000); } catch (e) {}
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) avatarTazele(); }); } catch (e) {}
  try { window.addEventListener("online", function () { avatarTazele(); }); } catch (e) {}

  
/* ---- t45: telefon +ulke kodu normalizasyonu ve benzersizlik uyarisi ---- */
function trPhone(raw){ try { if (window.__p2pNormPhone) return window.__p2pNormPhone(raw); } catch(e){} return String(raw||"").trim(); }
async function contactTakenCheck(email, phone){
  try {
    if (!(window.P2PContactTaken && P2PContactTaken.check)) return null;
    return await P2PContactTaken.check(email || null, phone || null);
  } catch(e) { return null; }
}
async function saveProfile() {
    const nick = $("profNick").value.trim() || P.nick;
    const phoneEl = $("profPhone");
    const __prevPhone = P.phone || "";
    let phone = phoneEl ? trPhone(phoneEl.value) : "";
    if (!phone) phone = P.phone || "";
    if (!phone) { try { const st = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); if (st && st.phone) phone = st.phone; } catch (e) {} }
    if (phoneEl && phone && !phoneEl.value.trim()) phoneEl.value = phone;
    if (phone && !window.__p2pAdminRole) { try { const _ct = await contactTakenCheck(null, phone); if (_ct && _ct.taken) { if (phoneEl) phoneEl.value = P.phone || ""; try { if (window.P2PContactTaken && P2PContactTaken.popup) P2PContactTaken.popup(_ct.field || "phone"); } catch (e0) {} return; } } catch (e0) {} }
    const hadPhone = !!(P.phone || "");
    const slogan = $("profSlogan").value.trim();
    const oldId = P.id;
    P.nick = nick; P.slogan = slogan;
    if ($("profPresence")) P.presence = $("profPresence").value === "invisible" ? "invisible" : "online";
    var __avChg = false;
    if (P.avatarTemp) { P.avatar = P.avatarTemp; P.avatarTemp = null; __avChg = true; }
    const __phoneChg = !!(phone && phone !== (__prevPhone || ""));
    if (phone && phone !== (P.phone || "")) {
      /* t78: Once buluta yaz (admin kendi numarasini profilinden degistirebilir) */
      if (__phoneChg && window.P2PCloud && P2PCloud.setPhone) {
        try {
          const sr = await P2PCloud.setPhone(phone);
          if (sr && sr.ok === false && sr.missing) { /* SQL yuklenmemis: yerel kayda devam */ }
        } catch (eS) {
          const cm = String((eS && (eS.code || eS.message)) || "");
          if (/PHONE_TAKEN/.test(cm)) { toast("Bu numara başka bir hesapta kayıtlı", "err"); if (phoneEl) phoneEl.value = __prevPhone; return; }
          if (/BAD_PHONE/.test(cm)) { toast("Telefon numarası geçersiz", "err"); if (phoneEl) phoneEl.value = __prevPhone; return; }
          console.warn("setPhone", cm);
        }
      }
      P.phone = phone;
      const nid = await phoneToId(phone);
      if (nid && nid !== P.id) {
        P.id = nid;
        broadcast({ t: "idchg", oldId: oldId, newId: nid });
        setTimeout(() => { startPeer(); }, 350);
      }
    } else if (phone) { P.phone = phone; }
    save("p2p_profile_v2", P);
    if (phone && (!hadPhone || __phoneChg)) {
      try { localStorage.setItem("p2p_qr_phone", phone); } catch (e1) {}
      try { window.dispatchEvent(new CustomEvent("p2p-phone-save", { detail: { phone: phone } })); } catch (e) {}
    }
    if (__phoneChg) { try { window.dispatchEvent(new CustomEvent("p2p-phone-changed", { detail: { oldPhone: __prevPhone, newPhone: phone } })); } catch (e) {} }
    broadcast({ t: "prof", nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status });
    if (__avChg || (P.avatar && String(P.avatar).indexOf("data:") === 0)) {
      try {
        if (window.P2PCloud && window.P2PCloud.saveAvatar) {
          P2PCloud.saveAvatar(P.avatar).then(function (url) {
            if (url) { P.avatarUrl = url; save("p2p_profile_v2", P); }
          }).catch(function (e) { console.warn("avatar upload", e && e.message); });
        }
      } catch (e) {}
    }
    paintProfileUI(); renderAll();
    toast("Profil kaydedildi", "ok");
  }
  function setStatus(k) {
    P.status = k; save("p2p_profile_v2", P);
    paintProfileUI();
    broadcast({ t: "prof", nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status });
  }
  async function setLocation(on) {
    if (on) {
      if (!confirm(T("locConfirm"))) { /* location ui removed */ return; }
      S._locDeniedShown = false;
      P.shareLoc = true; try { delete P.locUntil; } catch (e) {}
    } else {     save("p2p_profile_v2", P);
    if (P.shareLoc) { startLoc(); toast(T("locOn"), "ok"); } else { stopLoc(); toast(T("locOff")); }
  }

  /* ---------------- engelle / sil ---------------- */
  function blockChat(cid, opts) {
    if (cid.indexOf("g:") === 0) return leaveGroup(cid);
    const _bc = contacts[cid] || {};
    const _pid = String(_bc.profileId || delAlias(cid) || "");
    const nm = _bc.nick || cid;

    // === t-block-v2-toggle ===
    opts = opts || {};
    const already = !!(blocked && blocked[cid]);
    if (already && !opts.forceBlock) {
      if (!confirm(nm + " engeli kaldırılsın mı?")) return;
      try { delete blocked[cid]; save("p2p_blocked", blocked); } catch(e) {}
      try { if (window.P2PCloud && P2PCloud.unblockUser && _pid) P2PCloud.unblockUser(_pid); } catch(e) {}
      toast(nm + " için engel kaldırıldı", "ok");
      return;
    }
    if (!already) {
      }
    // === /t-block-v2-toggle ===

    if (!confirm(nm + " engellensin mi?\n\nEngelleyince bu kisi size mesaj/arama yapamaz ve siz de onunla mesaj/arama yapamazsiniz.")) return;
    // local mark
    blocked[cid] = { id: cid, nick: nm, profileId: _pid, ts: Date.now() };
    save("p2p_blocked", blocked);
    // do NOT delete contact (so blocker still sees name/phone)
    // clear chat locally (optional): keep minimal - clear messages and unread
    try { msgs[cid] = []; unread[cid] = 0; save("p2p_msgs", msgs); save("p2p_unread", unread); } catch (e) {}
    // cloud block (server-side)
    try { if (window.P2PCloud && window.P2PCloud.blockUser) window.P2PCloud.blockUser(_pid || cid).catch(function(){}); } catch(e) {}
    renderAll();
}
  function blockedAvatarHTML() {
    return '<span class="blk-b">B</span>' +
      '<svg class="blk-ban" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#e11d2a"/>' +
      '<rect x="4.5" y="10.6" width="15" height="2.8" rx="1.4" fill="#0b1220" transform="rotate(45 12 12)"/></svg>';
  }
  function openBlockedProfile(cid) {
    $("infoTitle").textContent = "Profil";
    $("infoBody").innerHTML =
      '<div class="blkpf">' +
        '<div class="blkpf-ban"><img src="icons/deleted.png" alt="Blocked user" style="width:120px;height:120px;border-radius:50%;object-fit:cover;display:block">' +
        '<h3 class="blkpf-name">Blocked user</h3>' +
        '<div class="blkpf-handle">@blocked</div>' +
        '<div class="blkpf-card">' +
          '<div class="blkpf-lock">\uD83D\uDD12</div>' +
          '<div class="blkpf-t">Bu hesap engellendi</div>' +
          '<div class="blkpf-sk"><i></i><span></span></div>' +
          '<div class="blkpf-sk"><i></i><span></span></div>' +
        '</div>' +
      '</div>';
    openModal("infoModal");
  }
  function openDeletedProfile() {
    $("infoTitle").textContent = "Profil";
    $("infoBody").innerHTML =
      '<div class="blkpf">' +
        '<div class="blkpf-ban"><img src="icons/deleted.png" alt="Silinen hesap" style="width:120px;height:120px;border-radius:50%;object-fit:cover;display:block"></div>' +
        '<h3 class="blkpf-name">Silinen hesap</h3>' +
        '<div class="blkpf-handle">@silinen</div>' +
        '<div class="blkpf-card">' +
          '<div class="blkpf-lock">\uD83D\uDD12</div>' +
          '<div class="blkpf-t">Bu hesap silindi</div>' +
          '<div class="blkpf-sk"><i></i><span></span></div>' +
          '<div class="blkpf-sk"><i></i><span></span></div>' +
        '</div>' +
      '</div>';
    openModal("infoModal");
  }
  let delTarget = null;
  function openDeleteContact(cid) {
    if (!cid) return;
    if (cid.indexOf("g:") === 0) return removeChat(cid);   // gruplarda onay gerekmez
    delTarget = cid;
    openModal("deleteContactModal");
  }
  function deleteContactConfirm(alsoBlock) {
    const cid = delTarget; delTarget = null;
    const cb = document.getElementById("cmpAlso");
    const alsoReport = !!(cb && cb.checked);
    if (cb) cb.checked = false;
    closeModal("deleteContactModal");
    if (!cid) return;
    if (alsoReport && window.P2PComplaint) { try { window.P2PComplaint.open(cid); } catch (e) {} }
    if (alsoBlock) { blockChat(cid); return; }   // blockChat: kişiyi siler + engeller
    removeChat(cid);                             // sadece sil (tekrar istek atılabilir)
  }
  function removeChat(cid) {
    forgetEvents(cid,msgs[cid],true);
    if (cid.indexOf("g:") === 0) { delete groups[cid.slice(2)]; delete msgs[cid]; delete unread[cid]; }
    else {
      /* SADECE SOHBET SILINIR: mesajlar temizlenir, kisi kaydi (contacts) KORUNUR */
      msgs[cid] = []; unread[cid] = 0;
      markChatCleared(cid);
      markChatDeleted(cid);
      try { var _cc = contacts[cid] || {}; var _pid = String(_cc.profileId || (uuidMu(cid) ? cid : "") || ""); if (_pid && /^[0-9a-f-]{36}$/i.test(_pid) && window.P2PCloud && typeof window.P2PCloud.deleteConversation === "function") { Promise.resolve(window.P2PCloud.deleteConversation(_pid)).catch(function () {}); } } catch (e) {}
    }
    saveAll(); if(S.activeChat===cid)closeChat(); renderAll(); toast(T("removed"), "ok");
  }

  /* ---------------- QR tarama ---------------- */
  let scanStream = null, scanRaf = null;
  async function startScan() {
    if (scanStream) return stopScan();
    try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, advanced: [{ focusMode: "continuous" }] } }); } catch (e1) { try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); } catch (e2) { return toast(T("camErr"), "err"); } }
    const v = $("qrVideo");
    v.classList.remove("hidden"); $("scanHint").classList.remove("hidden");
    v.srcObject = scanStream;
    try { await v.play(); } catch (e) {}
    const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    let frames = 0;
    const tick = () => {
      if (!scanStream) return;
      if (v.readyState === v.HAVE_ENOUGH_DATA && window.jsQR) {
        cv.width = v.videoWidth; cv.height = v.videoHeight;
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        let code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
        if (!code) { /* ekran parlamasi/kucuk kare: merkez bolgeyi kirp ve tekrar dene */
          const cw = Math.floor(cv.width * 0.62), ch = Math.floor(cv.height * 0.62);
          const cx = Math.floor((cv.width - cw) / 2), cy = Math.floor((cv.height - ch) / 2);
          if (cw > 40 && ch > 40) {
            const c2 = document.createElement("canvas"); c2.width = cw; c2.height = ch;
            c2.getContext("2d").drawImage(v, cx, cy, cw, ch, 0, 0, cw, ch);
            const i2 = c2.getContext("2d").getImageData(0, 0, cw, ch);
            code = jsQR(i2.data, cw, ch, { inversionAttempts: "attemptBoth" });
          }
        }
        if (code && code.data) {
          const data = code.data.trim();
          const id = data.indexOf("P2PS:") === 0 ? data.slice(5) : data.indexOf("P2PT:") === 0 ? data.slice(5) : null;
          if (id) { stopScan(); closeModal("addContactModal"); toast(T("scanOk"), "ok"); requestConnect(id); return; }
        }
      }
      if (++frames > 2200) { stopScan(); toast(T("scanNone"), "err"); return; }
      scanRaf = requestAnimationFrame(tick);
    };
    tick();
  }
  function stopScan() {
    if (scanRaf) cancelAnimationFrame(scanRaf);
    if (scanStream) scanStream.getTracks().forEach(t => t.stop());
    scanStream = null;
    $("qrVideo").classList.add("hidden"); $("scanHint").classList.add("hidden");
  }

  /* ---------------- render ---------------- */
  window.P2PRefresh = function () {
    try { contacts = load("p2p_contacts", {}); } catch (e) {}
    renderAll(); renderChatList();
  };
  function renderAll() {
    if (!P) return;
    paintProfileUI();
    renderChatList();
    if (S.activeChat) { renderChatHead(); renderSchedStrip(); }
    I18N.applyI18n();
  }

  /* Google/oturum e-postasini ilk kurulum e-posta alanina doldur */
  function fillOnboardEmail() {
    try {
      var el = $("onboardEmail"); if (!el || el.value) return;
      var got = "";
      try {
        for (var k in localStorage) {
          if (/^sb-.*-auth-token$/.test(k)) {
            var v = JSON.parse(localStorage.getItem(k) || "null");
            if (v && v.user && v.user.email) { got = v.user.email; break; }
          }
        }
      } catch (e) {}
      if (!got) { try { got = localStorage.getItem("p2p_last_email") || ""; } catch (e1) {} }
      if (!got) { try { var pp = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); got = (pp && pp.email) || ""; } catch (e2) {} }
      if (got) { el.value = String(got).trim().toLowerCase(); return; }
      try {
        if (window.P2PCloud && window.P2PCloud.client) {
          window.P2PCloud.client().auth.getUser().then(function (r) {
            var u = r && r.data && r.data.user;
            if (u && u.email && el && !el.value) el.value = String(u.email).trim().toLowerCase();
          }).catch(function () {});
        }
      } catch (e3) {}
    } catch (e) {}
  }
  try { document.addEventListener("DOMContentLoaded", function () { setTimeout(fillOnboardEmail, 400); }); setTimeout(fillOnboardEmail, 300); } catch (e) {}

  /* ---------------- olaylar ---------------- */
  function wire() {
    // dil
    $$(".lang-btn").forEach(b => b.onclick = () => { I18N.setLang(b.dataset.lang); showScreen(P ? "appScreen" : "onboardScreen"); if (P) enterApp(); else fillOnboardEmail(); });

    // onboarding
    $("onboardAvatarPick").onclick = () => pickImage(src => { $("onboardAvatar").src = src; $("onboardAvatar").style.display = "block"; S.avatarTemp = src; });
    $("onboardSave").onclick = async () => {
      const nick = $("onboardNick").value.trim();
      if (!nick) return toast("Lütfen bir ad girin", "err");
      const mail = String(($("onboardEmail") || {}).value || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return toast("Geçerli bir e-posta adresi girin (zorunlu)", "err");
      const rawPh = String(($("onboardPhone") || {}).value || "").trim();
      if (!rawPh) return toast("Telefon numarası zorunlu", "err");
      const phone = (window.__p2pNormPhone ? window.__p2pNormPhone(rawPh) : trPhone(rawPh));
      if (!phone || phone.charAt(0) !== "+" || phone.replace(/\D/g, "").length < 10) return toast("Telefon numarası ülke kodu ile olmalı (ör. +90 5xx xxx xx xx)", "err");
      if (window.P2PContactTaken && typeof window.P2PContactTaken.check === "function") {
        try { const r = await window.P2PContactTaken.check(mail, phone); if (r && r.taken) { if (window.P2PContactTaken.popup) window.P2PContactTaken.popup(r.field || "email"); return; } } catch (e) {}
      }
      const id = (await phoneToId(phone)) || randId(10);
      P = { id, nick, email: mail, avatar: S.avatarTemp || "", slogan: "", status: "available", phone,
        shareLoc: false, pin: "", autoLock: false, sounds: { msg: "crystal", call: "corporate", video: "meeting" } };
      save("p2p_profile_v2", P);
      enterApp();
    };

    // tema
    $("themeBtn").onclick = () => applyTheme(meta.theme === "dark" ? "light" : "dark");

    // profil
    $("profileBtn").onclick = () => openProfile();
    $("myQrBtn").onclick = () => { if (window.P2PQrLogin && P2PQrLogin.openScanner) { P2PQrLogin.openScanner(); } else { renderQR(); openModal("qrModal"); } };
    $("profAvatarPick").onclick = () => pickImage(src => { P.avatarTemp = src; setAvatar($("profAvatar"), src, P.nick); });
    $("profSave").onclick = saveProfile;
    $$("#profStatusPicker .st-opt").forEach(b => b.onclick = () => {
      P.status = b.dataset.status; save("p2p_profile_v2", P);
      $$("#profStatusPicker .st-opt").forEach(x => x.classList.toggle("on", x === b));
      paintProfileUI(); broadcast({ t: "prof", nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status });
    });
    $$("#profTabs .tab").forEach(t => t.onclick = () => switchTab(t.dataset.tab));
    $$("#themeSeg button").forEach(b => b.onclick = () => applyTheme(b.dataset.themeVal));
    $("profLang").onchange = e => { I18N.setLang(e.target.value); renderAll(); };
    $("copyIdBtn").onclick = () => copyText(P.id);
    $("shareQrBtn").onclick = () => { renderQR(); openModal("qrModal"); };
    /* location ui removed */
    $("sndMsg").onchange = e => { P.sounds.msg = e.target.value; save("p2p_profile_v2", P); SND.msg(e.target.value); };
    $("sndCall").onchange = e => { P.sounds.call = e.target.value; save("p2p_profile_v2", P); };
    $("sndVideo").onchange = e => { P.sounds.video = e.target.value; save("p2p_profile_v2", P); };
    $$("[data-preview]").forEach(b => b.onclick = () => {
      const k = b.dataset.preview;
      if (k === "msg") SND.msg(P.sounds.msg);
      else { SND.ring(k, true); setTimeout(() => SND.ring(k, false), 3600); }
    });
    $("pinToggle").onchange = e => { if (!e.target.checked) { P.pin = ""; save("p2p_profile_v2", P); } else { $("pinInput").focus(); } };
    $("pinSaveBtn").onclick = () => {
      const v = $("pinInput").value.replace(/\D/g, "");
      if (v.length !== 4) return toast(T("pinBad"), "err");
      P.pin = v; save("p2p_profile_v2", P); $("pinToggle").checked = true; $("pinInput").value = "";
      toast(T("pinSaved"), "ok");
    };
    $("autoLockToggle").onchange = e => { P.autoLock = e.target.checked; save("p2p_profile_v2", P); };
    $("wipeBtn").onclick = () => { if (confirm(T("wipe"))) { localStorage.clear(); indexedDB.deleteDatabase("p2p_files_v1"); location.reload(); } };
    $("lockBtn").onclick = () => lockScreen();

    // durum çipi
    if ($("statusChip")) $("statusChip").onclick = e => openMenu($("statusChip"), ["available", "busy", "occupied", "dnd"].map(k => ({
      label: (k === "dnd" ? "🔴 " : k === "busy" ? "🟡 " : k === "occupied" ? "🟠 " : "🟢 ") + T(st(k).label),
      fn: () => setStatus(k)
    })));

    // arama
    $("chatSearch").oninput = e => { S.search = e.target.value; renderChatList(); };

    // yeni kişi
    $("addContactBtn").onclick = () => { $("addPhone").value = ""; openModal("addContactModal"); setTimeout(() => $("addPhone").focus(), 100); };
    $("addByPhoneBtn").onclick = async () => { const v = $("addPhone").value.trim(); if (!v) return; await addByPhone(v); closeModal("addContactModal"); };
    $("addPhone").onkeydown = e => { if (e.key === "Enter") $("addByPhoneBtn").click(); };
    $("scanQrBtn").onclick = startScan;

    // yeni grup
    $("newGroupBtn").onclick = () => openGroupModal();
    $("createGroupBtn").onclick = createGroup;
    $("groupAvatarPick").onclick = () => pickImage(src => { S.groupAvatarTemp = src; $("groupAvatar").src = src; });

    // gelen istek
    $("acceptBtn").onclick = () => {
      const r = S.pendingReq; if (!r) return;
      contacts[r.id] = { id: r.id, nick: r.nick, avatar: r.avatar, slogan: r.slogan, status: "available", ts: Date.now() };
      save("p2p_contacts", contacts);
      if (r.conn) { S.conns[r.id] = r.conn; try { r.conn.send({ t: "accept", nick: P.nick, avatar: P.avatar, slogan: P.slogan, status: P.status }); } catch (e) {} }
      S.reqs = S.reqs.filter(x => x.id !== r.id);
      closeModal("incomingReqModal"); renderAll(); openChat(r.id);
    };
    $("rejectBtn").onclick = () => {
      const r = S.pendingReq; if (!r) return;
      try { r.conn.send({ t: "reject" }); setTimeout(() => r.conn.close(), 250); } catch (e) {}
      S.reqs = S.reqs.filter(x => x.id !== r.id);
      closeModal("incomingReqModal");
    };

    // sohbet üst bar
    $("flipCamBtn").onclick = () => flipCamera();
    const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    bind("zoomOutBtn", () => zoomBy(-0.5));
    bind("zoomInBtn", () => zoomBy(+0.5));
    bind("fitBtn", () => setVideoFit(CALL.fit === "cover" ? "contain" : "cover"));
    bind("speakerBtn", () => toggleSpeaker());
    bind("swapBtn", () => swapSelfMain());
    try { initSelfDrag(); setVideoFit("contain"); } catch (e) {}
    $("audioCallBtn").onclick = () => startCall("audio");
    $("videoCallBtn").onclick = () => startCall("video");
    try { const _ct = document.querySelector("#chatView .chat-title"); if (_ct) { _ct.style.cursor = "pointer"; _ct.onclick = () => S.activeChat && openInfo(S.activeChat); } } catch (e) {}
    try { if ($("chatName")) { $("chatName").style.cursor = "pointer"; } } catch (e) {}
    $("chatMenuBtn").onclick = e => {
      e.stopPropagation();
      const _mcItems = [
        { label: "🔍 Sohbette ara", fn: () => { try { openChatSearch(); } catch (e) {} } },
        { label: (isChatMuted(S.activeChat) ? "🔔 Bildirimlerin sesini aç" : "🔕 Bildirimleri sessize al"), fn: () => { const _mc = S.activeChat; if (!_mc) return; const _mon = toggleChatMuted(_mc); toast(_mon ? "Bu sohbetin bildirimleri sessize alındı" : "Bu sohbetin bildirimleri açıldı", "ok"); } },
        { label: "🧹 Sohbeti temizle", fn: () => { const c = S.activeChat; if (c) { forgetEvents(c, msgs[c], true); msgs[c] = [

,{ label: "🚫 Şikayet et (Engelle)", fn: async () => {
    try {
      const cid = S.activeChat;
      if (!cid) return;
      // best-effort complaint
      try { if (window.P2PCloud && P2PCloud.sendComplaint) await P2PCloud.sendComplaint({ target_id: cid, reason: 'user_report' }); } catch(e) {}
      try { if (typeof blockChat === 'function') blockChat(cid, { forceBlock: true }); } catch(e) {}
      try { if (typeof clearChatMenuAction === 'function') clearChatMenuAction(cid); else { forgetEvents(cid, msgs[cid], true); msgs[cid]=[]; saveAll(); renderMsgs(cid); } } catch(e) {}
      toast('Şikayet alındı. Kişi engellendi.', 'ok');
    } catch(e) { try{ toast('İşlem yapılamadı','err'); }catch(_){} }
}}]; try{ markChatCleared(c); unread[c]=0; save('p2p_unread', unread); }catch(e){} saveAll(); renderMessages(); renderChatList(); toast(T("cleared"), "ok"); } } },
        { label: "🔒 Ekranı kilitle", fn: lockScreen },
        { label: "🗑 Sohbeti sil", cls: "danger", fn: () => openDeleteContact(S.activeChat) },
        { label: "🚫 Engelle", cls: "danger", fn: () => blockChat(S.activeChat) }
      ];
      try {
        const _mcg = String(S.activeChat || "");
        if (_mcg.indexOf("g:") === 0) {
          const _mg = groups[_mcg.slice(2)];
          if (_mg && myGroupRole(_mg) !== "member") _mcItems.unshift({ label: "👤 Üye ekle", fn: () => { try { openGroupAddMember(_mg.id); } catch (err) {} } });
        }
      } catch (err) {}
      openMenu($("chatMenuBtn"), _mcItems);
    };

    if ($("$1/*loc-disabled*/")) $("$1/*loc-disabled*/").onclick = () => openLocationDuration();
    if ($("importContactsBtn")) $("importContactsBtn").onclick = () => importContacts();
    if ($("manualPhoneBtn")) $("manualPhoneBtn").onclick = () => runManualPhones();
    $("delOnlyBtn").onclick = () => deleteContactConfirm(false);
    $("delBlockBtn").onclick = () => deleteContactConfirm(true);
    $("delMsgMeBtn").onclick = () => confirmDeleteMsg("me");
    $("delMsgAllBtn").onclick = () => confirmDeleteMsg("all");
    $("delMsgCancelBtn").onclick = () => { delMsgTarget = null; closeModal("deleteMsgModal"); };

    // 2) Geri butonu + donanım geri tuşu
    $("backBtn").onclick = () => mobileBack(true);

    // zamanlanmış
    $("schedStrip").onclick = openSchedList;
    $("scheduleBtn").onclick = openScheduleModal;
    $("schedConfirm").onclick = confirmSchedule;
    $$("#scheduleModal [data-quick]").forEach(b => b.onclick = () => {
      const q = b.dataset.quick;
      let d;
      if (q === "tomorrow") { d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
      else d = new Date(Date.now() + parseInt(q, 10) * 60000);
      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      $("schedDate").value = local.toISOString().slice(0, 16);
    });

    // besteci
    var _pv = { rec: null, chunks: [], pending: null };
    $("sendBtn").onclick = () => { if (_pv.pending) { sendVoiceNow(); return; } sendText(); };
    $("msgInput").addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); }
      else { const c = S.activeChat; if (c && Date.now() - (S.typing["_me_" + c] || 0) > 1500) { S.typing["_me_" + c] = Date.now(); if (c.indexOf("g:") < 0) sendTo(c, { t: "typing" }); } }
    });
    $("msgInput").addEventListener("input", e => {
      const el = e.target; el.style.height = "auto"; el.style.height = Math.min(132, el.scrollHeight) + "px";
    });
    composerCss();
    function closePlusMenu() { const pm = $("composerPlusMenu"); if (pm) pm.classList.add("hidden"); }
    (function initPlusMenu() {
      const pb = $("composerPlusBtn"), pm = $("composerPlusMenu");
      if (pb && pm) pb.onclick = e => { e.stopPropagation(); pm.classList.toggle("hidden"); };
      document.addEventListener("click", e => { if (!e.target.closest(".plus-wrap")) closePlusMenu(); });
    })();
    $("attachBtn").onclick = () => { closePlusMenu(); $("fileInput").click(); };
    if ($("$1/*loc-disabled*/")) $("$1/*loc-disabled*/").onclick = () => { closePlusMenu(); openLocationDuration(); };
    if ($("scheduleBtn")) $("scheduleBtn").onclick = () => { closePlusMenu(); openScheduleModal(); };
    if ($("$1/*loc-disabled*/")) $("$1/*loc-disabled*/").onclick = () => { closePlusMenu(); sendMapLocation(); };
    $("fileInput").onchange = e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) sendFiles(f); };
    $("replyCancel").onclick = hideReply;

    // sürükle-bırak
    const drop = $("chatPane");
    ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.style.outline = "2px dashed var(--accent)"; drop.style.outlineOffset = "-10px"; }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.style.outline = "none"; }));
    drop.addEventListener("drop", e => { if (S.activeChat && e.dataTransfer.files.length) sendFiles([...e.dataTransfer.files]); });
    document.addEventListener("paste", e => {
      if (!S.activeChat || !e.clipboardData) return;
      const items = [...e.clipboardData.items].filter(i => i.kind === "file");
      if (!items.length) return;
      const files = items.map(i => { const f = i.getAsFile(); if (!f) return null; const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg"); return new File([f], "ekran-" + Date.now() + "." + ext, { type: f.type }); }).filter(Boolean);
      if (files.length) { e.preventDefault(); sendFiles(files); }
    });

    // ses kaydı (wifi simgesi: gri → kayıtta yeşil → durunca gönder ile yolla)
    function recWifiSet(state) {
      const b = $("recWifiBtn"); if (!b) return;
      b.classList.toggle("rec-on", state === "rec");
      b.classList.toggle("rec-ready", state === "ready");
      b.title = state === "rec" ? "Kaydı durdur" : (state === "ready" ? "Ses kaydı hazır — Gönder'e bas" : "Sesli mesaj");
      b.setAttribute("aria-label", b.title);
    }
    function stopRecNow() { if (_pv.rec && _pv.rec.state === "recording") { try { _pv.rec.stop(); } catch (e) {} } }
    function sendVoiceNow() {
      const p = _pv.pending; if (!p) return;
      _pv.pending = null; recWifiSet("idle");
      if (S.activeChat !== p.cid) { toast("Sohbet değişti, ses kaydı gönderilmedi", "err"); return; }
      sendFiles([p.file]);
      const ta = $("msgInput");
      if (ta && ta.value.trim()) setTimeout(() => { try { sendText(); } catch (e) {} }, 0);
    }
    if ($("recWifiBtn")) $("recWifiBtn").onclick = async () => {
      if (!S.activeChat) return;
      if (_pv.rec && _pv.rec.state === "recording") { stopRecNow(); return; }
      if (_pv.pending) { _pv.pending = null; recWifiSet("idle"); toast("Ses kaydı iptal edildi", "ok"); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast(T("recDenied") || "Mikrofon izni yok", "err"); }
      _pv.chunks = [];
      let r;
      try { r = window.__mkRec(stream); } catch (e) { stream.getTracks().forEach(t => t.stop()); return toast("Kayıt başlatılamadı", "err"); }
      _pv.rec = r;
      const cid = S.activeChat;
      r.ondataavailable = ev => { if (ev.data && ev.data.size) _pv.chunks.push(ev.data); };
      r.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const type = r.mimeType || "audio/webm";
        const ext = type.indexOf("ogg") > -1 ? "ogg" : type.indexOf("mp4") > -1 ? "m4a" : "webm";
        const blob = new Blob(_pv.chunks, { type });
        _pv.chunks = [];
        if (!blob.size) { recWifiSet("idle"); return toast("Kayıt boş", "err"); }
        _pv.pending = { file: new File([blob], "ses-" + Date.now() + "." + ext, { type }), cid };
        recWifiSet("ready");
        toast("Ses kaydı hazır — göndermek için ➤");
      };
      r.start();
      recWifiSet("rec");
      toast((T("recStart") || "Kayıt başladı"));
    };

    // görüşme
    $("hangupBtn").onclick = () => endCall(true);
    $("micBtn").onclick = toggleMic;
    $("camBtn").onclick = toggleCam;
    $("shareBtn").onclick = toggleShare;
    $("handBtn").onclick = toggleHand;
    $("callChatBtn").onclick = () => { $("callChatPanel").classList.toggle("hidden"); fillSpeakers(); };
    $("callMinBtn").onclick = () => toast("Görüşme arka planda devam ediyor");
    $("callChatSend").onclick = () => {
      const v = $("callChatInput").value.trim(); if (!v) return;
      addCallChat("Siz", v, true);
      broadcast({ t: "call-chat", cid: CALL.cid, name: P.nick, text: v });
      $("callChatInput").value = "";
    };
    $("callChatInput").onkeydown = e => { if (e.key === "Enter") $("callChatSend").click(); };
    $("incAccept").onclick = acceptCall;
    $("incReject").onclick = rejectCall;
    $("speakerSelect").onchange = applySink;
    $$("[data-close-callchat]").forEach(b => b.onclick = () => $("callChatPanel").classList.add("hidden"));

    // kilit
    $$("#keypad button").forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      if (k === "clear") S.pinBuf = S.pinBuf.slice(0, -1);
      else if (k === "ok") { if (S.pinBuf.length === 4) unlockCheck(); }
      else if (S.pinBuf.length < 4) S.pinBuf += k;
      paintPin();
      if (S.pinBuf.length === 4 && k !== "ok") setTimeout(unlockCheck, 140);
    });

    // modal kapatma
    $$("[data-close]").forEach(b => b.onclick = () => { closeModal(b.dataset.close); if (b.dataset.close === "addContactModal") stopScan(); });
    $$(".modal").forEach(m => m.addEventListener("mousedown", e => { if (e.target === m && m.dataset.lock !== "1") m.classList.add("hidden"); }));
    $("lbClose").onclick = () => $("lightbox").classList.add("hidden");
    $("lightbox").onclick = e => { if (e.target.id === "lightbox") $("lightbox").classList.add("hidden"); };
    document.addEventListener("click", e => { if (!e.target.closest("#chatMenu") && !e.target.closest("#chatMenuBtn") && !e.target.closest("#statusChip")) $("chatMenu").classList.add("hidden"); });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") { $$(".modal").forEach(m => m.classList.add("hidden")); $("chatMenu").classList.add("hidden"); $("lightbox").classList.add("hidden"); }
      S.lastAct = Date.now();
    });
    document.addEventListener("mousemove", () => S.lastAct = Date.now());
    // otomatik kilit
    setInterval(() => {
      if (P && P.pin && P.autoLock && !S.locked && Date.now() - S.lastAct > 180000) lockScreen();
    }, 15000);
    setInterval(schedTick, 1000);
    setInterval(() => { if (S.activeChat) renderChatHead(); }, 30000);
  }

  function pickImage(cb) {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { resizeImage(r.result, 220, out => cb(out)); };
      r.readAsDataURL(f);
    };
    inp.click();
  }
  function resizeImage(dataUrl, max, cb) {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      cb(cv.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => cb(dataUrl);
    img.src = dataUrl;
  }

  /* ---------------- mobil geri tuşu / geri butonu ---------------- */
  function anyOpenLayer() {
    const modal = Array.from(document.querySelectorAll(".modal")).find(m => !m.classList.contains("hidden"));
    if (modal) return { kind: "modal", el: modal };
    if (!$("lightbox").classList.contains("hidden")) return { kind: "lightbox" };
    if (!$("chatMenu").classList.contains("hidden")) return { kind: "menu" };
    if (CALL.on) return { kind: "call" };
    if (S.activeChat) return { kind: "chat" };
    return null;
  }
  function closeLayer(layer) {
    if (!layer) return false;
    if (layer.kind === "modal") {
      layer.el.classList.add("hidden");
      if (layer.el.id === "addContactModal") stopScan();
    } else if (layer.kind === "lightbox") $("lightbox").classList.add("hidden");
    else if (layer.kind === "menu") $("chatMenu").classList.add("hidden");
    else if (layer.kind === "call") { if (CALL.on) endCall(true); }
    else if (layer.kind === "chat") closeChat();
    return true;
  }
  function mobileBack(fromButton) {
    const layer = anyOpenLayer();
    if (!layer) return false;
    if (layer.kind === "chat" && fromButton) { closeLayer(layer); return true; }
    closeLayer(layer);
    return true;
  }
  function setupHistory() {
    // Uygulama açılışında bir geçmiş girdisi bırak; geri tuşu bu girdiyi tüketir
    try { history.replaceState({ p2p: "root" }, ""); history.pushState({ p2p: "guard" }, ""); } catch (e) {}
    window.addEventListener("popstate", () => {
      if (!P) return;
      const layer = anyOpenLayer();
      if (layer) {
        // açık katmanı kapat ve guard'ı yeniden kur (uygulama kapanmasın)
        closeLayer(layer);
        try { history.pushState({ p2p: "guard" }, ""); } catch (e) {}
      } else {
        // hiçbir katman yoksa: guard'ı yeniden bırak (çıkış yalnızca ikinci kez basılırsa)
        if (!S.exitArmed) {
          S.exitArmed = true; toast("Çıkmak için tekrar geri tuşuna basın", "err");
          try { history.pushState({ p2p: "guard" }, ""); } catch (e) {}
          setTimeout(() => { S.exitArmed = false; }, 2000);
        } else {
          // ikinci basış: tarayıcının varsayılan davranışına bırak
          try { history.back(); } catch (e) {}
        }
      }
    });
    // Sohbet / modal açıldığında history girdisi ekle (geri ile kapatılabilsin)
    const origOpen = openModal;
    window.__p2pPushLayer = () => { try { if (!history.state || history.state.p2p !== "layer") history.pushState({ p2p: "layer" }, ""); } catch (e) {} };
  }

  function showScreen(id) { $$(".screen").forEach(s => s.classList.toggle("active", s.id === id)); }

  // Supabase'den çevrimdışı mesajları çek ve yerel listeye ekle
  async function startCloudSync() {
    if (!(window.P2PCloud && window.P2PCloud.configured())) return;
    let _pullCursor = 0, _pullBusy = false, _pullAgain = false, _pullLast = 0;
    const pull = async () => {
      if (_pullBusy) { _pullAgain = true; return; }
      _pullBusy = true; _pullLast = Date.now();
      try {
        let _since = null;
        if (_pullCursor) _since = new Date(Math.max(0, _pullCursor - 120000)).toISOString();
        const rows = await window.P2PCloud.pullQueue(_since);
        if (!rows || !rows.length) return;
        try { rows.forEach(r => { const _t = Date.parse(r && r.created_at) || 0; if (_t > _pullCursor) _pullCursor = _t; }); } catch (e0) {}
        const me = P.id;
        let added = 0;
        rows.forEach(r => {
          const mine = r.sender_id === me;
          const _gidQ = r.meta && r.meta.gid;
          let cid = mine ? r.recipient_id : r.sender_id;
          if (!mine && !_gidQ && (function(){try{return chatDeleted(cid);}catch(e){return false;}})()) return;
          if (_gidQ) {
            if (!groups[_gidQ]) {
              groups[_gidQ] = { id: _gidQ, name: r.meta.gname || "Grup", avatar: r.meta.gavatar || "", members: r.meta.gmembers || [], created: Date.now() };
              save("p2p_groups", groups);
            }
            cid = "g:" + _gidQ;
          } else {
            if (!cid) return;
            cid = sohbetKeyBul(cid);
          }
          if (!mine && isBlocked(r.sender_id, cid)) return;
          if (suppressed(cid,r.meta?.sc?.ts || r.created_at,r.id,r.client_msg_id) ||
              suppressed(r.sender_id,r.meta?.sc?.ts || r.created_at,r.id,r.client_msg_id) ||
              suppressed(r.recipient_id,r.meta?.sc?.ts || r.created_at,r.id,r.client_msg_id)) return;
          const _cutQ = Math.max(chatClearedCut(cid), chatClearedCut(r.sender_id), chatClearedCut(r.recipient_id));
          if (_cutQ && (Number(r.meta?.sc?.ts) || Date.parse(r.created_at) || 0) <= _cutQ) return;
          const list = msgs[cid] = msgs[cid] || [];
          const existing=list.find(x => x.id === r.client_msg_id || x.cloudId === r.id);
          if(existing){if(existing.cloudId!==r.id){existing.cloudId=r.id;added++;}return;}
          if (r.meta && r.meta.sc) {
            const q = r.meta.sc;
            const mrec = { id: r.client_msg_id || r.id, cloudId: r.id, me: mine, senderId: mine ? me : cid,
              type: "status", ts: new Date(r.created_at).getTime(), read: !!r.read_at,
              sc: { sid: q.sid || "", kind: q.kind || "image", mime: q.mime || "", text: q.cap || "",
                    exp: q.exp || 0, path: q.path || "", url: q.url || "", from: q.from || "",
                    profileId: q.profileId || "", username: q.username || "", nick: q.nick || "", avatar: q.avatar || "" },
              sr: { emoji: q.emoji || "", text: q.text || "" } };
            list.push(mrec);
            if (!mine) { scContactName(cid, q, null);
              try { kimlikDoldur(cid, q, q.sender_id || q.profileId || r.sender_id || q.from); } catch (_k1) {} }
            scSign(cid, mrec);
            added++;
            return;
          }
          const _grpRow = !!(r.meta && r.meta.gid);
          list.push({ id: r.client_msg_id || r.id, cloudId: r.id, me: mine, senderId: mine ? me : (_grpRow ? r.sender_id : cid),
            senderName: (_grpRow && !mine) ? ((contacts[r.sender_id] && contacts[r.sender_id].nick) || (r.meta && r.meta.fromNick) || "") : undefined,
            type: r.kind === "file" ? "file" : (r.kind === "loc" ? "loc" : "text"),
            text: r.body || "", name: (r.meta && r.meta.fileName) || "",
            mime: (r.meta && r.meta.mime) || "", fileId: (r.meta && r.meta.fileId) || null,
            mediaPath: (r.meta && r.meta.mediaPath) || "", size: (r.meta && r.meta.size) || 0,
            lat: r.meta && r.meta.lat, lng: r.meta && r.meta.lng, addr: r.meta && r.meta.addr,
            ts: new Date(r.created_at).getTime(), read: !!r.read_at });
          added++;
        });
        if (added) { saveAll(); renderAll(); if (S.activeChat) renderMessages(); }
        const unreadIds = rows.filter(r => r.sender_id !== me && !r.read_at).map(r => r.id);
        if (unreadIds.length) window.P2PCloud.markRead(unreadIds).catch(() => {});
      } catch (e) {} finally { _pullBusy = false; if (_pullAgain) { _pullAgain = false; setTimeout(() => { try { pull(); } catch (e1) {} }, 60); } }
    };
    pull();
    /* Yedek yoklama: Realtime kanali calisirken 60 sn, kopukken 4 sn (mesaj gecikmesi olmasin) */
    setInterval(() => {
      if (document.hidden) return;
      let _ok = false;
      try { _ok = !!(window.P2PCloud && window.P2PCloud.realtimeOk && window.P2PCloud.realtimeOk()); } catch (e) {}
      const _gap = _ok ? 60000 : 4000;
      if (Date.now() - _pullLast >= _gap) pull();
    }, 1000);
    /* --- genel bildirim kuyrugu --- */
    const pullNotif = async (opts) => {
      const allN = !!(opts && opts.all);
      try {
        if (!(window.P2PCloud && window.P2PCloud.pullNotifies)) return;
        const rows = await window.P2PCloud.pullNotifies(!allN);
        if (!rows || !rows.length) return;
        const done = [];
        rows.slice().reverse().forEach(n => {
          const d = n.data || {};
          if (String(n.kind || "").indexOf("group_") === 0) {
            try { if (window.P2PGroupV2 && P2PGroupV2.onNotify) P2PGroupV2.onNotify(n); } catch (e) {}
            done.push(n.id); return;
          }
          if (!d.sid || !n.actor_id) { done.push(n.id); return; }
          const mid = n.client_key || ("sc:" + d.sid + ":" + d.ts);
          /* Use the reacting peer/conversation ID from payload when present. actor_id
             can identify the notification principal and is only a last-resort fallback. */
          let cid = String(n.actor_id || d.from || '').trim();
          cid = cid ? sohbetKeyBul(cid) : cid;
          if (isBlocked(n.actor_id, cid)) { done.push(n.id); return; }
          if (!cid || suppressed(cid,d.ts||n.created_at,mid,n.id)) { done.push(n.id); return; }
          try { scContactName(cid, d, n); } catch (e) {}
          const list = msgs[cid] = msgs[cid] || [];
          if (!list.some(x => x.id === mid)) {
            const mrec = { id: mid, me: false, senderId: cid, type: "status", ts: d.ts || Date.now(),
              sc: { sid: d.sid, kind: d.kind || "image", mime: d.mime || "", text: d.cap || "",
                    exp: d.exp || 0, path: d.path || "", url: d.url || "", from: d.from || "",
                    profileId: d.profileId || "", username: d.username || "", nick: d.nick || "", avatar: d.avatar || "" },
              sr: { emoji: d.emoji || "", text: d.text || "" } };
            list.push(mrec);
            scSign(cid, mrec);
          } else {
            try { const ex = list.filter(x => x.id === mid)[0]; if (ex) scSign(cid, ex); } catch (e) {}
          }
          if (S.activeChat !== cid && !allN) {
            SND.msg(P.sounds && P.sounds.msg);
            statusReplyBanner(cid, { emoji: d.emoji, text: d.text }, mid);
          }
          done.push(n.id);
        });
        if (done.length) {
          saveAll(); renderAll(); if (S.activeChat) renderMessages();
          window.P2PCloud.readNotifies(done).catch(() => {});
        }
      } catch (e) {}
    };
    pullNotif();
    setInterval(pullNotif, 20000);
    try { window.__p2pPullNotif = pullNotif; } catch (e) {}
    try { window.__p2pPullQueue = pull; } catch (e) {}
    /* --- varlik (presence): kendim online, arkadaslarin durumunu cek --- */
    const myStateNow = function () { try { var a = window.__p2pAutoState ? window.__p2pAutoState() : null; var lb = a && a.label ? a.label : ""; if (lb === "Meşgul") return "busy"; if (lb === "Beklemede") return "bg"; if (lb === "Çevrimdışı") return "off"; } catch (e) {} return "on"; };
    let _lastStateSent = "";
    const beat = async () => {
      const _stt = myStateNow(); _lastStateSent = _stt;
      try { if (window.P2PCloud.touchPresence) await window.P2PCloud.touchPresence(_stt); } catch (e) {}
      try {
        const ids = Object.keys(contacts || {}).filter(x => x.indexOf("g:") !== 0);
        if (ids.length && window.P2PCloud.presenceMap) {
          const map = await window.P2PCloud.presenceMap(ids);
          window.__p2pCloudOnline = map || {};
          renderChatList(); if (S.activeChat) renderChatHead();
        }
      } catch (e) {}
    };
    beat();
    setInterval(beat, 25000);
    setInterval(function () { try { var s = myStateNow(); if (s !== _lastStateSent) { _lastStateSent = s; if (window.P2PCloud && window.P2PCloud.touchPresence) window.P2PCloud.touchPresence(s); } } catch (e) {} }, 4000);
    try { window.addEventListener("pagehide", function () { /* varlik duzeltmesi: sayfa gizlenince "off" YAZILMAZ; uygulamaya donunce cevrimici kalir */ }); } catch (e) {}
    try {
      var _refreshPresence = function () { try { _lastStateSent = ""; var _s = myStateNow(); _lastStateSent = _s; if (window.P2PCloud && window.P2PCloud.touchPresence) window.P2PCloud.touchPresence(_s)
// t-relay-v1-online-popup
try {
  if (document.hidden) return;
  window.__p2p_online_prev = window.__p2p_online_prev || {};
  var prev = window.__p2p_online_prev;
  var pm = null;
  try { pm = (window.P2PCloud && typeof window.P2PCloud.presenceMap === 'function') ? window.P2PCloud.presenceMap() : null; } catch(e) { pm = null; }
  if (pm && window.P2PCloud && typeof window.P2PCloud.pendingCountFor === 'function') {
    Object.keys(pm).forEach(function(pid) {
      try {
        if (!pid || (typeof P !== 'undefined' && pid === P.id)) return;
        var v = pm[pid];
        var online = false;
        if (typeof v === 'boolean') online = v;
        else if (v && typeof v === 'object') online = !!(v.online || v.is_online || v.on);
        var was = !!prev[pid];
        prev[pid] = online;
        if (!was && online) {
          window.P2PCloud.pendingCountFor(pid).then(function(n) {
            if (n && n > 0) {
              var name = (typeof contacts !== 'undefined' && contacts && contacts[pid] && (contacts[pid].nick||contacts[pid].name)) || pid;
              if (typeof toast === 'function') toast(name + ' online (bekleyen ' + n + ' mesaj)', 'info');
              else console.log('online pending', pid, n);
            }
          }).catch(function(){});
        }
      } catch(e) {}
    });
  }
} catch(e) {}
; } catch (e) {} };
      window.addEventListener("pageshow", function () { _refreshPresence(); });
      document.addEventListener("visibilitychange", function () { if (!document.hidden) _refreshPresence(); });
      window.addEventListener("focus", function () { _refreshPresence(); });
      window.addEventListener("online", function () { _refreshPresence(); });
      setInterval(_refreshPresence, 45000);
    } catch (e) {}
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { try { if (window.P2PCloud.rtKick) window.P2PCloud.rtKick(); } catch (e) {} pull(); pullNotif(); beat(); } });
    window.addEventListener("online", () => { try { if (window.P2PCloud.rtKick) window.P2PCloud.rtKick(); } catch (e) {} pull(); });
    try {
      window.P2PCloud.subscribe({
        onMessage: m => { if (m && m.sender_id !== P.id) pull(); },
        onChannel: st => { if (st === "ok") pull(); },
        onFriendship: () => {
          try {
            if (window.P2PDiscover) {
              if (window.P2PDiscover.refreshBadge) window.P2PDiscover.refreshBadge();
              if (window.P2PDiscover.renderFriends) window.P2PDiscover.renderFriends();
            }
          } catch (e) {}
        },
        onStatus: async st => {
          try {
            if (!st || !st.owner_id || st.owner_id === P.id) return;
            if (!window.P2PFeat || !window.P2PFeat.dbPut) return;
            const url = await window.P2PCloud.signedUrl(st.media_path);
            if (!url) return;
            const resp = await fetch(url);
            const blob = await resp.blob();
            await window.P2PFeat.dbPut({
              id: st.id, owner: st.owner_id, ownerPeer: st.owner_id,
              kind: st.media_type === "video" ? "video" : (st.media_type === "audio" ? "audio" : "image"),
              blob, mime: blob.type || "", name: "",
              ts: new Date(st.created_at).getTime(),
              expiresAt: new Date(st.expires_at).getTime(),
              viewers: [], reactions: [], comments: []
            });
            if (window.P2PFeat.renderStatusPane) window.P2PFeat.renderStatusPane();
            else if (window.P2PFeat.renderStatusTab) window.P2PFeat.renderStatusTab();
            if (window.P2PFeat.refreshBadges) window.P2PFeat.refreshBadges();
            if (window.P2PFeat.decorateChatRings) window.P2PFeat.decorateChatRings();
          } catch (e) {}
        }
      });

// t-relay-v1-expired-sweep: app acilinca 24 saati gecen gonderileri temizle ve popup goster
try {
  setTimeout(async function(){
    try {
      var n = await (window.P2PCloud && P2PCloud.sweepExpiredSent ? P2PCloud.sweepExpiredSent() : 0);
      if (n && n > 0) {
        if (typeof toast === 'function') toast(n + ' mesaj teslim edilemedi (24 saat geçti)', 'warn');
        else alert(n + ' mesaj teslim edilemedi (24 saat geçti)');
      }
    } catch(e) {}
  }, 2500);
} catch(e) {}

    } catch (e) {}
  }
  function enterApp() {
    showScreen("appScreen");

// t-relay-expired-toast: on app open, clear expired (>24h) sent relay rows and inform sender (in-app only)
try {
  if (window.P2PCloud && window.P2PCloud.sweepExpiredSent) {
    window.P2PCloud.sweepExpiredSent().then(n => {
      if (n && n > 0) toast(n + ' mesaj teslim edilmedi (24 saat doldu)');
    }).catch(() => {});
  }
} catch (e) {}

// t-online-popup-v1: periodically check online transitions and pending relay
try {
  if (!window.__p2pOnlinePopupTimer) {
    window.__p2pOnlinePopupTimer = setInterval(checkOnlinePopupsOnce, 20000);
    setTimeout(checkOnlinePopupsOnce, 2000);
  }
} catch (e) {}

    applyTheme(meta.theme || "dark");
    startCloudSync();
    paintProfileUI();
    window.addEventListener("online", () => { try { paintNetBadge(); } catch (e) {} });
    window.addEventListener("offline", () => { try { paintNetBadge(); } catch (e) {} });
    setInterval(() => { try { paintNetBadge(); } catch (e) {} }, 3000);
    try { startPeer(); } catch (e) { console.warn(e); }
    renderAll();
    if (P.shareLoc) {
      if (P.locUntil && Date.now() >= P.locUntil) {
              } else startLoc();
    }
  }

  function init() {
    applyTheme(meta.theme || "dark");
    wire();
    setupHistory();
    if (!I18N.hasLang()) {
    const pendingAuth = !!(window.P2PCloud && window.P2PCloud.hasAuthRedirect && window.P2PCloud.hasAuthRedirect());
    if (!pendingAuth) showScreen("langScreen");
    else { const _ls = document.getElementById("langScreen"); if (_ls) _ls.classList.remove("active"); }
  }
    else if (!P) {
      var _hasSbSess = false;
      try {
        for (var _sk in localStorage) {
          if (/^sb-.*-auth-token$/.test(_sk)) { var _sv = JSON.parse(localStorage.getItem(_sk) || "null"); if (_sv && _sv.access_token) _hasSbSess = true; }
        }
      } catch (e0) {}
      if (_hasSbSess) {
        try { ["langScreen", "onboardScreen", "appScreen"].forEach(function (id) { var el = document.getElementById(id); if (el) el.classList.remove("active"); }); } catch (e1) {}
        var _waitN = 0;
        var _waitT = setInterval(function () {
          _waitN++;
          try { var _pp = JSON.parse(localStorage.getItem("p2p_profile_v2") || "null"); if (_pp && _pp.id) { clearInterval(_waitT); location.reload(); return; } } catch (e2) {}
          if (_waitN > 40) { clearInterval(_waitT); showScreen("onboardScreen"); fillOnboardEmail(); }
        }, 250);
      } else { showScreen("onboardScreen"); fillOnboardEmail(); }
    }
    else enterApp();
    if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  /* ===== CS-BEGIN sohbet ici arama ===== */
  var CS = { open: false, q: "", idx: -1, total: 0 };
  function csCss() {
    if (document.getElementById("csCss")) return;
    var st = document.createElement("style"); st.id = "csCss";
    st.textContent =
      ".chat-search{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--stroke);background:var(--surface-2,#1d2942)}" +
      ".chat-search.hidden{display:none!important}" +
      ".cs-box{flex:1;min-width:0;display:flex;align-items:center;gap:6px;background:var(--field,rgba(255,255,255,.05));border:1px solid var(--stroke);border-radius:10px;padding:4px 8px}" +
      ".cs-ico{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;background:transparent;color:#8b95a7;cursor:pointer;padding:0;border-radius:6px}" +
      ".cs-ico svg{display:block}" +
      ".cs-input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--fg,#e8eefb);font-size:14px;padding:3px 0}" +
      ".cs-count{flex:none;font-size:12px;color:var(--fg-dim,#9aa9c2);min-width:36px;text-align:right;font-variant-numeric:tabular-nums}" +
      ".cs-nav{flex:none;width:27px;height:27px;border-radius:7px;border:1px solid var(--stroke);background:transparent;color:var(--fg-dim,#9aa9c2);font-size:11px;line-height:1;cursor:pointer;padding:0}" +
      ".cs-nav:active{transform:scale(.94)}" +
      ".cs-close{flex:none;width:30px;height:30px;border-radius:50%;border:1px solid var(--stroke);background:transparent;color:var(--fg-dim,#9aa9c2);font-size:14px;line-height:1;cursor:pointer;padding:0}" +
      "mark.cs-hit{background:rgba(255,255,255,.24);color:inherit;border-radius:2px;padding:0 1px;box-shadow:0 0 0 1px rgba(255,255,255,.28)}" +
      "mark.cs-hit.cur{background:#fff;color:#111;box-shadow:0 0 0 2px rgba(255,255,255,.7)}" +
      "html[data-theme='light'] mark.cs-hit{background:rgba(91,140,255,.24);box-shadow:0 0 0 1px rgba(91,140,255,.35)}" +
      "html[data-theme='light'] mark.cs-hit.cur{background:#5b8cff;color:#fff;box-shadow:0 0 0 2px rgba(91,140,255,.5)}";
    document.head.appendChild(st);
  }
  function csClearMarks(box) {
    box = box || document.getElementById("messages"); if (!box) return;
    var ms = box.querySelectorAll("mark.cs-hit");
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i], p = m.parentNode; if (!p) continue;
      p.replaceChild(document.createTextNode(m.textContent), m);
    }
    if (ms.length) { try { box.normalize(); } catch (e) {} }
  }
  function csWrapNode(t, lq) {
    var v = t.nodeValue || "", lv = v.toLocaleLowerCase("tr");
    if (!lv.length || lv.length !== v.length) return;
    var frag = document.createDocumentFragment(), pos = 0, i;
    while ((i = lv.indexOf(lq, pos)) !== -1) {
      if (i > pos) frag.appendChild(document.createTextNode(v.slice(pos, i)));
      var m = document.createElement("mark");
      m.className = "cs-hit";
      m.textContent = v.slice(i, i + lq.length);
      frag.appendChild(m);
      pos = i + lq.length;
      if (!lq.length) break;
    }
    if (pos < v.length) frag.appendChild(document.createTextNode(v.slice(pos)));
    if (t.parentNode) t.parentNode.replaceChild(frag, t);
  }
  function csApply(keepIdx) {
    var box = document.getElementById("messages"); if (!box) return;
    csClearMarks(box);
    if (CS.open && CS.q) {
      var lq = CS.q.toLocaleLowerCase("tr");
      var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null, false);
      var nodes = [], n;
      while ((n = walker.nextNode())) {
        var p = n.parentElement;
        if (!p || !p.closest || !p.closest(".txt")) continue;
        var v = n.nodeValue || "";
        if (!v || v.toLocaleLowerCase("tr").indexOf(lq) === -1) continue;
        nodes.push(n);
      }
      for (var k = 0; k < nodes.length; k++) csWrapNode(nodes[k], lq);
    }
    var hits = box.querySelectorAll("mark.cs-hit");
    CS.total = hits.length;
    if (!CS.total) CS.idx = -1;
    else if (!keepIdx || CS.idx < 0 || CS.idx >= CS.total) CS.idx = 0;
    csPaint(!keepIdx && CS.total > 0);
  }
  function csPaint(scroll) {
    var box = document.getElementById("messages"); if (!box) return;
    var hits = box.querySelectorAll("mark.cs-hit");
    for (var i = 0; i < hits.length; i++) hits[i].classList.toggle("cur", i === CS.idx);
    var cnt = document.getElementById("chatSearchCount");
    if (cnt) cnt.textContent = CS.total ? ((CS.idx + 1) + "/" + CS.total) : "0/0";
    if (scroll && CS.idx >= 0 && hits[CS.idx]) {
      try { hits[CS.idx].scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
    }
  }
  function csNav(dir) {
    if (!CS.total) return;
    CS.idx = (CS.idx + dir + CS.total) % CS.total;
    csPaint(true);
  }
  function openChatSearch() {
    csCss();
    var bar = document.getElementById("chatSearchBar"); if (!bar) return;
    CS.open = true; bar.classList.remove("hidden");
    var inp = document.getElementById("chatSearchInput");
    if (inp) { try { inp.focus(); } catch (e) {} }
    csApply(false);
  }
  function chatSearchReset() {
    var bar = document.getElementById("chatSearchBar"); if (bar) bar.classList.add("hidden");
    CS.open = false; CS.q = ""; CS.idx = -1; CS.total = 0;
    var inp = document.getElementById("chatSearchInput"); if (inp) inp.value = "";
    csClearMarks();
    var cnt = document.getElementById("chatSearchCount"); if (cnt) cnt.textContent = "0/0";
  }
  function csInit() {
    csCss();
    var inp = document.getElementById("chatSearchInput");
    var go = document.getElementById("chatSearchGo");
    var prev = document.getElementById("chatSearchPrev");
    var next = document.getElementById("chatSearchNext");
    var close = document.getElementById("chatSearchClose");
    if (inp) {
      inp.addEventListener("input", function () { CS.q = inp.value; CS.idx = -1; csApply(false); });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); if (CS.total) csNav(e.shiftKey ? -1 : 1); else csApply(false); }
        else if (e.key === "Escape") { e.preventDefault(); chatSearchReset(); }
      });
    }
    if (go) go.addEventListener("click", function () {
      if (!inp) return;
      if (!inp.value) { try { inp.focus(); } catch (e) {} return; }
      CS.q = inp.value; CS.idx = -1; csApply(false);
    });
    if (prev) prev.addEventListener("click", function () { csNav(-1); });
    if (next) next.addEventListener("click", function () { csNav(1); });
    if (close) close.addEventListener("click", function () { chatSearchReset(); });
  }
  csCss();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", csInit); else csInit();
  /* ===== CS-END ===== */

  document.addEventListener("DOMContentLoaded", init);
})();

/* =====================================================================
   ADMIN AYARLARINI UYGULA  (app_settings tablosundan)
   - theme.custom_css  : siteye ek stil
   - texts.maintenance : ust duyuru bandi
   - calls.max_minutes : gorüsme suresi limiti (window.P2P_CALL_MAX_MIN)
   ===================================================================== */
(function () {
  function ready() { return window.P2PCloud && typeof window.P2PCloud.getSettings === "function"; }
  function banner(txt) {
    var old = document.getElementById("p2pAdminBanner");
    if (old) old.remove();
    if (!txt) return;
    var d = document.createElement("div");
    d.id = "p2pAdminBanner";
    d.textContent = txt;
    d.style.cssText = "position:fixed;left:0;right:0;top:0;z-index:9998;padding:8px 14px;font:13px/1.4 system-ui,sans-serif;" +
      "background:#1d3a5c;color:#dceaff;text-align:center;border-bottom:1px solid rgba(120,170,255,.35)";
    var x = document.createElement("button");
    x.textContent = "✕";
    x.setAttribute("aria-label", "Kapat");
    x.style.cssText = "position:absolute;right:10px;top:6px;background:none;border:0;color:#9fc4f0;font-size:15px;cursor:pointer";
    x.onclick = function () { d.remove(); };
    d.appendChild(x);
    document.body.appendChild(d);
  }
  function apply(s) {
    window.P2P_SETTINGS = s || {};
    var th = s.theme || {}, tx = s.texts || {}, calls = s.calls || {}, feat = s.features || {};
    window.P2P_CALL_MAX_MIN = Number(calls.max_minutes || 0);
    window.P2P_FEATURES = feat;
    if (th.custom_css) {
      var st = document.getElementById("p2pAdminCss");
      if (!st) { st = document.createElement("style"); st.id = "p2pAdminCss"; document.head.appendChild(st); }
      st.textContent = th.custom_css;
    }
    if (tx.maintenance) banner(tx.maintenance);
    if (feat.statuses === false) {
      var sb = document.getElementById("statusTab") || document.querySelector('[data-tab="status"]');
      if (sb) sb.style.display = "none";
    }
  }
  var tries = 0;
  function run() {
    if (!ready()) {
      if (++tries < 20) return setTimeout(run, 1200);
      return;
    }
    try {
      window.P2PCloud.getSettings().then(apply).catch(function () {});
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();

/* ==== Birikmis bozuk kisi adlarini temizle (Bir kişi / uid) ==== */
(function () {
  try {
    var LSX = window.localStorage; if (!LSX) return;
    for (var i = 0; i < LSX.length; i++) {
      var k = LSX.key(i); if (!k || k.indexOf("p2p_contacts") < 0) continue;
      var raw = LSX.getItem(k); if (!raw) continue;
      var box = JSON.parse(raw); if (!box || typeof box !== "object") continue;
      var ch = false;
      Object.keys(box).forEach(function (id) {
        var v = box[id] || {}, n = String(v.nick || "").trim();
        if (!n) return;
        if (n === "Bir kişi" || /^[0-9a-f]{6,}$/i.test(n.replace(/-/g, ""))) { delete v.nick; box[id] = v; ch = true; }
      });
      if (ch) LSX.setItem(k, JSON.stringify(box));
    }
  } catch (e) {}
})();

/* ---- t78: buluttaki telefon numarasini cihaza senkronla (admin panel degisikligi her yere yansisin) ---- */
(function () {
  if (window.__p2pPhoneSync) return; window.__p2pPhoneSync = 1;
  var busy = false;
  async function sync() {
    if (busy) return; busy = true;
    try {
      var C = window.P2PCloud;
      if (!C || typeof C.myPhone !== "function") return;
      var ph = await C.myPhone();
      if (!ph) return;
      try { if (window.__p2pNormPhone) ph = window.__p2pNormPhone(ph) || ph; } catch (e0) {}
      var p = {};
      try { p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) {}
      if (p.phone === ph) { try { if (localStorage.getItem("p2p_qr_phone") !== ph) localStorage.setItem("p2p_qr_phone", ph); } catch (e1) {} return; }
      try { localStorage.setItem("p2p_qr_phone", ph); } catch (e2) {}
      try { window.dispatchEvent(new CustomEvent("p2p-phone-set", { detail: { phone: ph } })); } catch (e3) {}
    } catch (e) {} finally { busy = false; }
  }
  setTimeout(sync, 2500);
  setInterval(sync, 60000);
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) sync(); }); } catch (e) {}
  try { window.addEventListener("online", sync); } catch (e) {}
})();

// t-relay-v1-subscribe-hook
(function(){
  if (!window.P2PCloud || typeof window.P2PCloud.subscribe !== 'function') return;
  try {
    window.P2PCloud.subscribe(function(evt){
      try { _p2pRelayMarkRealtime(); } catch(e){}
      try { if (window.P2PCloud && typeof window.P2PCloud.pullQueue === 'function') if (_p2pRelayRecentlyRealtime()) { /* skip poll right after realtime */ } else { if (window.P2PCloud && typeof window.P2PCloud.pullQueue === "function") window.P2PCloud.pullQueue(); } } catch(e){}
    });
  } catch(e){}
})();