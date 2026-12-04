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
    document.dispatchEvent(new CustomEvent("langchange", { detail: l }));
  }
  window.I18N = { t, setLang, applyI18n, getLang: () => lang, hasLang: () => !!lang, dict };
})();
