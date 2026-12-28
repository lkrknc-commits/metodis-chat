/* ==========================================================
   Modul: FCM push kaydi (uygulama KAPALIYKEN bildirim)
   - izin ister, FCM token alir, Supabase'e yazar
   - on planda gelen push'u sesli yerel bildirime cevirir
   Mobil olmayan ortamda sessizce devre disi kalir.
   ========================================================== */
(function () {
  "use strict";
  var durum = { izin: "?", token: "", kayit: "bekliyor", hata: "" };

  function C() { return window.Capacitor || null; }
  function PN() { var c = C(); return (c && c.Plugins && c.Plugins.PushNotifications) || null; }
  function LN() { var c = C(); return (c && c.Plugins && c.Plugins.LocalNotifications) || null; }
  function isNative() { var c = C(); return !!(c && c.isNativePlatform && c.isNativePlatform()); }

  /* --- bildirime dokunma: uygulama acilirken ANINDA baglanir --- */
  var SON = { sayi: 0, olay: "", cid: "", mid: "", zaman: "", veri: {} };
  var CID_KEYS = ["cid","chatId","chat_id","sender_id","senderId","from","actor_id","actorId","uid","user_id","userId","peer"];
  var MID_KEYS = ["mid","client_msg_id","clientMsgId","msgId","msg_id","message_id"];
  function pik(box, keys) {
    if (!box || typeof box !== "object") return "";
    for (var i = 0; i < keys.length; i++) { var v = box[keys[i]]; if (v) return String(v); }
    return "";
  }
  function torba(d, n) {
    var out = {};
    var src = [d, (d && d.data), (d && d.extra), (n && n.data), (n && n.extra)];
    for (var i = 0; i < src.length; i++) {
      var o = src[i]; if (!o || typeof o !== "object") continue;
      for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && !(k in out)) out[k] = o[k];
    }
    return out;
  }
  function cidBul(p) { return pik(p, CID_KEYS); }
  function midBul(p) { return pik(p, MID_KEYS); }
  function sonKaydet(olay, p) {
    try { SON.sayi++; SON.olay = olay; SON.veri = p || {}; SON.cid = cidBul(p); SON.mid = midBul(p); SON.zaman = new Date().toLocaleTimeString(); } catch (e) {}
  }
  window.P2PPushSon = function () { return SON; };

  /* Bildirime dokunma -> sohbet. cid bulunamazsa SESSIZ KALMAZ. */
  function grpPushAlgila(d) {
    try {
      if (!d) return;
      var data = d.data;
      if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { data = null; } }
      var base = (data && typeof data === "object") ? data : {};
      /* kind icinde gomulu paket olabilir: "group_invite|<encodeURIComponent(JSON)>" */
      var cands = [d.group_kind, d.kind, base.kind, d.type];
      var kindRaw = "";
      for (var ci = 0; ci < cands.length; ci++) {
        var cv = cands[ci] == null ? "" : String(cands[ci]);
        if (cv.indexOf("group_") === 0) { kindRaw = cv; if (cv.indexOf("|") > 0) break; }
      }
      if (!kindRaw) return;
      var pipe = kindRaw.indexOf("|");
      var kind = pipe > 0 ? kindRaw.slice(0, pipe) : kindRaw;
      if (!/^group_/.test(kind)) return;
      var merged = {}; for (var k in base) merged[k] = base[k];
      if (pipe > 0) {
        try {
          var emb = JSON.parse(decodeURIComponent(kindRaw.slice(pipe + 1)));
          if (emb && typeof emb === "object") for (var q in emb) { if (merged[q] === undefined || merged[q] === "" || merged[q] === null) merged[q] = emb[q]; }
        } catch (e) {}
      }
      merged.gid = merged.gid || merged.id || d.gid || d.group_id || "";
      if (!merged.gid) { try { var ck = String(d.client_key || ""); if (/^ginv:/.test(ck)) merged.gid = ck.split(":")[1] || ""; } catch (e) {} }
      if (!merged.gid) return;
      if (kind === "group_invite") {
        merged.name = merged.name || d.group_name || d.gname || d.groupName || d.gtitle || d.name || "";
        merged.creatorNick = merged.creatorNick || d.creator_nick || d.sender_name || "";
        merged.creatorUid = merged.creatorUid || d.sender_id || "";
      }
      if (window.P2PGroupV2 && typeof window.P2PGroupV2.onNotify === "function")
        window.P2PGroupV2.onNotify({ kind: kind, data: merged, actor_id: String(d.sender_id || merged.creatorUid || "") });
      try { if (window.P2PGroupV2 && typeof window.P2PGroupV2.sync === "function") window.P2PGroupV2.sync(true); } catch (e) {}
    } catch (e) {}
  }
  /* push verisi bazen data/extra/record altina gomulu veya metin olarak gelir */
  function cagriBirlestir(d, n) {
    var outN = {};
    function kat(x, derinlik) {
      if (!x || derinlik > 4) return;
      if (typeof x === "string") { try { x = JSON.parse(x); } catch (e) { return; } }
      if (!x || typeof x !== "object") return;
      for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k) && x[k] !== undefined && outN[k] === undefined) outN[k] = x[k];
      if (x.record !== undefined) kat(x.record, derinlik + 1);
      if (x.data !== undefined) kat(x.data, derinlik + 1);
      if (x.extra !== undefined) kat(x.extra, derinlik + 1);
    }
    kat(n && n.data, 0); kat(n && n.extra, 0); kat(d, 0);
    return outN;
  }
  function gitSohbet(d, yedekBaslik, olayAdi, n) {
    d = d || {};
    /* gelen arama bildirimine dokunuldu -> arama ekranini ac */
    try {
      var dd = cagriBirlestir(d, n);
      var kindv = String(dd.kind || dd.type || dd.group_kind || "");
      if (kindv === "call" || dd.call_room || dd.room && /call/i.test(kindv)) {
        var ck0 = String(dd.call_kind || "").toLowerCase();
        var ck1 = (ck0 === "video" || dd.video === true || dd.video === "true") ? "video" : "audio";
        var cFrom = dd.call_from || dd.sender_id || dd.from || "";
        var cRoom = dd.call_room || dd.room || "";
        var cAd = dd.call_name || dd.name || "";
        /* P2PCallV2 daha yuklenmemis olabilir (soguk acilis): bekleyeni once diske yaz */
        if (cRoom) {
          try { localStorage.setItem("p2p_call_pending", JSON.stringify({ from: cFrom, room: cRoom, kind: ck1, name: cAd, ts: Date.now() })); } catch (eS) {}
        }
        if (window.P2PCallV2 && window.P2PCallV2.davetKaydet) {
          try { window.P2PCallV2.davetKaydet(cFrom, cRoom, ck1, cAd); } catch (eD) {}
          try { if (window.P2PCallV2.dinle) window.P2PCallV2.dinle(); } catch (e0) {}
        }
        var deneme = 0;
        (function ac() {
          deneme++;
          var cv = window.P2PCallV2;
          if (cv && cv.bekleyeniAc) {
            try {
              Promise.resolve(cv.bekleyeniAc()).then(function (ok) {
                if (!ok && deneme < 40) setTimeout(ac, 500);
              }, function () { if (deneme < 40) setTimeout(ac, 500); });
            } catch (e1) { if (deneme < 40) setTimeout(ac, 500); }
          } else {
            if (deneme < 40) setTimeout(ac, 500);
          }
        })();
        return;
      }
    } catch (e) {}
    /* grup daveti / grup bildirimi -> Topluluklar sekmesi */
    try {
      var gdd = (d && d.data && typeof d.data === 'object') ? d.data : d;
      var gk = String((gdd && (gdd.kind || gdd.type)) || "");
      if (/^group_/.test(gk)) {
        try { grpPushAlgila(d); } catch (e) {}
        /* GRUP MESAJI bildirimi: ilgili grup sohbetini ac */
        try {
          var gkBase = gk.indexOf("|") > 0 ? gk.slice(0, gk.indexOf("|")) : gk;
          if (gkBase === "group_msg") {
            var gidMsg = "";
            try {
              var dd0 = (gdd && gdd.data) || {};
              if (typeof dd0 === "string") { try { dd0 = JSON.parse(dd0); } catch (e) { dd0 = {}; } }
              gidMsg = String((dd0 && dd0.gid) || gdd.gid || d.gid || d.group_id || "");
              if (!gidMsg && d.data && typeof d.data === "object" && d.data.gid) gidMsg = String(d.data.gid);
              if (!gidMsg && gk.indexOf("|") > 0) { var embM = JSON.parse(decodeURIComponent(gk.slice(gk.indexOf("|") + 1))); gidMsg = String((embM && embM.gid) || ""); }
            } catch (e) {}
            if (window.__p2pPullNotif) setTimeout(function () { try { window.__p2pPullNotif({ all: true }); } catch (e) {} }, 400);
            if (gidMsg) {
              var triesG = 0;
              (function acG() {
                try { if (window.__p2pOpenChat && window.__p2pOpenChat("g:" + gidMsg)) { try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {} return; } } catch (e) {}
                if (++triesG < 30) return setTimeout(acG, 300);
                try { var tbG = document.querySelector('[data-tab="communities"]'); if (tbG) tbG.click(); } catch (e) {}
              })();
              return;
            }
          }
        } catch (e) {}
        try { if (window.P2PGroupV2 && window.P2PGroupV2.sync) window.P2PGroupV2.sync(true); } catch (e) {}
        if (window.__p2pPullNotif) setTimeout(function () { try { window.__p2pPullNotif({ all: true }); } catch (e) {} }, 400);
        setTimeout(function () {
          try {
            var tb = document.querySelector('[data-tab="communities"]');
            if (tb) tb.click();
          } catch (e) {}
          try { if (window.P2PGroupV2 && window.P2PGroupV2.sync) window.P2PGroupV2.sync(true); } catch (e) {}
          try { if (window.P2PGroupV2 && window.P2PGroupV2.render) window.P2PGroupV2.render(); } catch (e) {}
        }, 700);
        return;
      }
    } catch (e) {}
    // Android data values can be JSON strings; LocalNotifications uses extra.
    function obj(x) { if (typeof x === 'string') { try { x=JSON.parse(x); } catch (_) { return {}; } } return x && typeof x==='object' && !Array.isArray(x) ? x : {}; }
    var outer=torba(obj(d),n), row=obj(outer.record), inner=obj(outer.data);
    var paket=Object.assign({},outer,row,inner,obj(row.data));
    var sc=obj(obj(paket.meta).sc || paket.sc);
    if (sc.sid) Object.assign(paket,sc);
    var mid=paket.client_msg_id || paket.clientMsgId || paket.client_key || midBul(paket) || paket.notification_id || paket.notificationId || row.id || (/^[a-f0-9-]{36}$/i.test(paket.id||'') ? paket.id : '') || '';
    var reaction=!!(paket.sid || /^sc:/.test(mid) || /^status[_-](reaction|react|comment|reply)$/.test(paket.kind||paket.type||''));
    var cid=reaction ? String(paket.sender_id || paket.senderId || paket.chatId || paket.from || paket.actor_id || cidBul(paket)) : cidBul(paket);
    paket._reactionTap=reaction; paket._noticeBody=(n && n.body) || paket.body || '';
    window.__metodisTapEvent=olayAdi;window.__metodisTapFields=Object.keys(paket).filter(k=>/^(kind|sid|from|sender_id|message_id|chatId|mid|client_msg_id|cid|data|sc)$/.test(k)).join(', ');
    sonKaydet(olayAdi || '?',paket);
    var bas = paket.title || paket.notification_title || yedekBaslik || '';
    window.__metodisTapStage=mid?'Mesaj anahtarı alındı':'Mesaj anahtarı yok';
    if (!cid && !mid) {
      try { var b0 = document.querySelector('[data-tab="inbox"], #tabInbox'); if (b0) b0.click(); } catch (e0) {}
      try { if (typeof window.toastMsg === "function") window.toastMsg("Bildirimde sohbet kimliği yok", "warn"); } catch (e1) {}
      return;
    }
    var tries = 0;
    (function git() {
      try { if (window.__p2pOpenChatMsg) { window.__p2pOpenChatMsg(cid, mid, bas, paket); return; } } catch (e) {}
      if (++tries < 45) return setTimeout(git, 300);
      try { var b = document.querySelector('[data-tab="inbox"], #tabInbox'); if (b) b.click(); } catch (e) {}
    })();
  }

  // Minimal opt-in phone diagnostic; never display tokens, URLs, message text or IDs.
  function tapDiag(){return; /* teshis dugmesi Guvenlik menusunden kaldirildi */ var host=document.getElementById('tabSec')||document.getElementById('tabProfile');if(!host||document.getElementById('metodisDiagBtn'))return;
    var b=document.createElement('button');b.id='metodisDiagBtn';b.className='btn ghost';b.textContent='Son bildirim kontrolü';host.appendChild(b);
    b.onclick=function(){alert('Bildirim: '+(window.__metodisTapEvent||'dokunma alınmadı')+'\n'+(window.__metodisTapStage||'')+'\nAlanlar: '+(window.__metodisTapFields||'—'));};}
  document.addEventListener('DOMContentLoaded',tapDiag);setTimeout(tapDiag,2500);
  function erkenDinle() {
    var c = window.Capacitor || null;
    if (!c) return false;
    var okPN = false, okLN = false;
    var pn = c.Plugins && c.Plugins.PushNotifications;
    if (pn && typeof pn.addListener === "function") {
      if (!window.__p2pPushActionBound) {
        try {
          pn.addListener("pushNotificationActionPerformed", function (ev) {
            var n = (ev && ev.notification) || {};
            gitSohbet(n.data || {}, n.title || "", "push-action", n);
          });
          window.__p2pPushActionBound = true;
        } catch (e) {}
      }
      okPN = !!window.__p2pPushActionBound;
    }
    var ln = c.Plugins && c.Plugins.LocalNotifications;
    if (ln && typeof ln.addListener === "function") {
      if (!window.__p2pLocalActionBound) {
        try {
          ln.addListener("localNotificationActionPerformed", function (ev) {
            var n = (ev && ev.notification) || {};
            var d=n.extra || n.data || {}; if(typeof d==='string'){try{d=JSON.parse(d)}catch(_){d={}}}
            try{const _r=(JSON.parse(localStorage.getItem('p2p_local_notice_refs')||'{}')[n.id])||{};const _m=Object.assign({},_r,d);for(const _k in _r){if(_m[_k]===undefined||_m[_k]===''||_m[_k]===null)_m[_k]=_r[_k];}d=_m;}catch(_){}
            gitSohbet(d, n.title || "", "local-action", n);
          });
          window.__p2pLocalActionBound = true;
        } catch (e) {}
      }
      okLN = !!window.__p2pLocalActionBound;
    }
    /* LocalNotifications eklentisi de hazir olmadan 'tamam' demiyoruz;
       eskiden yalniz Push varken true donup dongu erken kapaniyordu. */
    return !!(okPN && okLN);
  }
  try { erkenDinle(); } catch (e) {}
  var _edn = 0, _edt = setInterval(function () { if (erkenDinle() || ++_edn > 60) clearInterval(_edt); }, 400);

  function native(plugin, method, opts) {
    var c = C();
    if (!c || typeof c.nativePromise !== "function") return Promise.reject(new Error("kopru yok"));
    return new Promise(function (res, rej) {
      try {
        var p = c.nativePromise(plugin, method, opts || {});
        if (p && typeof p.then === "function") p.then(res, rej); else res(p);
      } catch (e) { rej(e); }
    });
  }

  var CH = "metodis_msgs_v7", SES = "ping.wav";
  var KANAL_SURUM = "v7";
  var ESKI_KANALLAR = ["metodis_msgs_chat", "metodis_msgs", "metodis_msgs_v2", "metodis_msgs_v3", "metodis_msgs_v6"];

  function lnCall(method, opts) {
    var ln = LN();
    if (ln && typeof ln[method] === "function") {
      try { return Promise.resolve(ln[method](opts || {})); } catch (e) { return Promise.reject(e); }
    }
    return native("LocalNotifications", method, opts || {});
  }

  var kanalHazir = false;
  function kanalKur() {
    if (kanalHazir) return Promise.resolve(true);
    return lnCall("createChannel", {
      id: CH, name: "Sohbet bildirimleri", description: "Yeni mesaj ve arama",
      importance: 4, visibility: 1, sound: SES, vibration: true, lights: true
    }).then(function () { kanalHazir = true; return true; })
      .catch(function () { return false; });
  }

  /* Android kanal ayarlari ILK olusumda kilitlenir; sonradan degistirilemez.
     Bu yuzden eski kanali silip ses dosyasiyla yeniden kuruyoruz. */
  function kanalOnar() {
    var gerek = false;
    try { gerek = localStorage.getItem("p2p_kanal_surum") !== KANAL_SURUM; } catch (e) { gerek = true; }
    if (!gerek && kanalHazir) return Promise.resolve(true);

    var isler = [];
    if (gerek) {
      for (var i = 0; i < ESKI_KANALLAR.length; i++) {
        isler.push(lnCall("deleteChannel", { id: ESKI_KANALLAR[i] }).catch(function () { return null; }));
      }
    }
    return Promise.all(isler).then(function () {
      return lnCall("createChannel", {
        id: CH, name: "Sohbet bildirimleri", description: "Yeni mesaj ve arama",
        importance: 4, visibility: 1, sound: SES, vibration: true, lights: true
      });
    }).then(function () {
      kanalHazir = true;
      try { localStorage.setItem("p2p_kanal_surum", KANAL_SURUM); } catch (e) {}
      return true;
    }).catch(function () { return false; });
  }

  function tokenKaydet(token) {
    durum.token = token;
    return new Promise(function (res) {
      try {
        var CL = window.P2PCloud;
        if (!CL || !CL.client) { durum.kayit = "bulut yok"; return res(false); }
        var c = CL.client();
        if (!c) { durum.kayit = "istemci yok"; return res(false); }
        Promise.resolve(CL.currentUser()).then(function (u) {
          if (!u) { durum.kayit = "oturum yok"; return res(false); }
          c.from("push_tokens")
            .upsert({ token: token, user_id: u.id, platform: "android", updated_at: new Date().toISOString() },
                    { onConflict: "token" })
            .then(function (r) {
              if (r && r.error) { durum.kayit = "hata: " + r.error.message; durum.hata = r.error.message; res(false); }
              else { durum.kayit = "yazildi"; res(true); }
            })
            .catch(function (e) { durum.kayit = "hata: " + (e && e.message); res(false); });
        }).catch(function () { durum.kayit = "oturum alinamadi"; res(false); });
      } catch (e) { durum.kayit = "hata: " + (e && e.message); res(false); }
    });
  }

  /* --- bildirim sembolu: mesaj 💬, sesli arama 📞, goruntulu arama 📹 --- */
  function pushSembol(d) {
    try {
      var kind = String((d && (d.kind || d.type)) || "");
      var isCall = kind === "call" || !!(d && d.call_room) || /arama/i.test(kind);
      if (isCall) {
        var v = String((d && (d.call_kind || d.video)) || "");
        return (v === "video" || v === "true") ? "📹" : "📞";
      }
      return "💬";
    } catch (e) { return "💬"; }
  }
  function sembollu(baslik, sembol) {
    var t = String(baslik == null ? "" : baslik);
    var ilk = t.trim().charAt(0);
    if ("💬📞📹📱✉📨".indexOf(ilk) >= 0) return t;
    return sembol + " " + (t || "Metodis Chat");
  }
  function yerelBildirim(title, body, extra) {
    try { if (window.__p2pNotifGate && !window.__p2pNotifGate("push", extra || {})) return Promise.resolve(false); } catch (e) {}
    return kanalOnar().then(function (ok) {
      var id = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646 + 1;
      var n = { id: id, title: title || "Metodis Chat", body: body || "", autoCancel: true };
      if (ok) { n.channelId = CH; n.sound = SES; }
      if (extra && typeof extra === "object") {n.extra = extra;
        // Some Android bridges return only the scheduled integer id on tap.
        try {const k='p2p_local_notice_refs', map=JSON.parse(localStorage.getItem(k)||'{}');map[id]=Object.assign({},extra,{sender_id:extra.sender_id||'',message_id:extra.message_id||'',kind:extra.kind||'',mid:midBul(extra),cid:cidBul(extra)}); const keys=Object.keys(map); if(keys.length>64)delete map[keys[0]];localStorage.setItem(k,JSON.stringify(map));}catch(_){} }
      var opts = { notifications: [n] };
      var ln = LN();
      return Promise.resolve(ln && ln.schedule ? ln.schedule(opts) : native("LocalNotifications", "schedule", opts))
        .then(function () { sonKaydet("local-scheduled", extra || {}); return true; }).catch(function () { return false; });
    });
  }

  /* --- Sohbet ekrani ACIK ise o sohbete gelen push bildirimi GOSTERILMEZ --- */
  function _p2pAdaylar(d) {
    var out = [];
    function gos(v) { if (v == null) return; v = String(v).trim(); if (v && out.indexOf(v) < 0) out.push(v); }
    if (!d || typeof d !== "object") return out;
    var K = ["cid","chatId","chat_id","sender_id","senderId","sender","from","actor_id","actorId","peer","uid","user_id"];
    for (var i = 0; i < K.length; i++) gos(d[K[i]]);
    try { var dd = d.data; if (typeof dd === "string") { try { dd = JSON.parse(dd); } catch (e) { dd = null; } }
      if (dd && typeof dd === "object") for (var j = 0; j < K.length; j++) gos(dd[K[j]]); } catch (e) {}
    try { var ck = String(d.client_key || d.clientKey || ""); if (ck) { var p = ck.split(":"); for (var q = 0; q < p.length; q++) if (p[q] && p[q].length >= 16) gos(p[q]); } } catch (e) {}
    return out;
  }
  window.__p2pChatOpenFor = function (d) {
    try {
      if (document.hidden) return false;
      var kd = String((d && (d.group_kind || d.kind || d.type)) || "");
      if (kd === "call" || (d && d.call_room)) return false;
      var cv = document.getElementById("chatView");
      if (cv && (cv.classList.contains("hidden") || cv.style.display === "none")) return false;
      var active = String(window.__p2pActiveChat || "");
      if (!active) return false;
      var ids = (window.__p2pActiveChatIds || []).map(String); ids.push(active);
      var cand = _p2pAdaylar(d);
      for (var i = 0; i < cand.length; i++) if (ids.indexOf(cand[i]) >= 0) return true;
      var gid = "";
      if (/^group_/.test(kd)) {
        gid = String(d.gid || d.group_id || "");
        var pipe = kd.indexOf("|");
        if (pipe > 0) { try { var em = JSON.parse(decodeURIComponent(kd.slice(pipe + 1))); gid = gid || String((em && em.gid) || ""); } catch (e) {} }
      }
      if (gid && active === ("g:" + gid)) return true;
      return false;
    } catch (e) { return false; }
  };

  /* --- SOHBET EKRANI ACIK (gorunur) ise mesaj push'u GOSTERILMEZ --- */
  window.__p2pChatScreenOpen = function () {
    try {
      if (document.hidden) return false;
      var cv = document.getElementById("chatView");
      if (!cv || cv.classList.contains("hidden") || cv.style.display === "none") return false;
      return !!window.__p2pActiveChat;
    } catch (e) { return false; }
  };
  function _p2pProfLang() {
    try {
      var l = "";
      try { l = localStorage.getItem("p2p_lang") || ""; } catch (e) {}
      if (!l) { try { l = (window.I18N && window.I18N.lang) || ""; } catch (e) {} }
      if (!l) { try { var p = JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}"); l = (p && p.lang) || ""; } catch (e) {} }
      l = String(l || "tr").slice(0, 2).toLowerCase();
      return l || "tr";
    } catch (e) { return "tr"; }
  }
  /* Push baslik/govdesini kullanicinin profil diline cevirir (gecikirse orijinali gosterir) */
  window.P2PPushCevir = function (title, body, cb) {
    var done = false;
    function fin(t, b) { if (done) return; done = true; try { cb(t, b); } catch (e) {} }
    var to = _p2pProfLang();
    var T = window.__P2PTr;
    if (to === "tr" || !T || typeof T.translate !== "function") { fin(title, body); return; }
    try { setTimeout(function () { fin(title, body); }, 2800); } catch (e) {}
    function cev(t) {
      try { return Promise.resolve(T.translate(String(t == null ? "" : t), to, "auto")).catch(function () { return null; }); }
      catch (e) { return Promise.resolve(null); }
    }
    Promise.all([cev(title), cev(body)]).then(function (r) {
      var t1 = (r[0] && r[0].text) || title;
      var b1 = (r[1] && r[1].text) || body;
      fin(t1, b1);
    }, function () { fin(title, body); });
  };

  function baglan() {
    if (!isNative()) { durum.izin = "web"; durum.kayit = "native degil"; return Promise.resolve(durum); }
    var pn = PN();
    if (!pn) { durum.izin = "yok"; durum.kayit = "eklenti yok"; return Promise.resolve(durum); }

    pn.addListener("registration", function (t) { tokenKaydet((t && t.value) || ""); });
    pn.addListener("registrationError", function (e) { durum.kayit = "kayit hatasi: " + JSON.stringify(e); });
    pn.addListener("pushNotificationReceived", function (n) {
      var d = (n && n.data) || {};
      try { grpPushAlgila(d); } catch (e) {}
      try { if (window.__p2pChatOpenFor && window.__p2pChatOpenFor(d)) { try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {} return; } } catch (e) {}
  try { if (window.__p2pChatMutedPush && window.__p2pChatMutedPush(d)) { try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {} return; } } catch (e) {}

      /* Grup sohbeti ekranda ACIKSA: push bildirimi/ses GOSTERILMEZ */
      try {
        var _kd = String(d.kind || d.group_kind || d.type || "");
        var _kb = _kd.indexOf("|") > 0 ? _kd.slice(0, _kd.indexOf("|")) : _kd;
        if (_kb === "group_msg") {
          var _gid = String(d.gid || d.group_id || "");
          if (!_gid && _kd.indexOf("|") > 0) { try { var _e = JSON.parse(decodeURIComponent(_kd.slice(_kd.indexOf("|") + 1))); _gid = String((_e && _e.gid) || ""); } catch (e) {} }
          try { var _dd = d.data; if (typeof _dd === "string") { try { _dd = JSON.parse(_dd); } catch (e) { _dd = null; } } if (!_gid && _dd && _dd.gid) _gid = String(_dd.gid); } catch (e) {}
          if (_gid && window.__p2pActiveChat && String(window.__p2pActiveChat) === ("g:" + _gid)) {
            try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {}
            return;
          }
        }
      } catch (e) {}
      /* gelen arama: uygulama acikken dogrudan arama ekranini ac */
      if (String(d.kind || d.type || "") === "call" || d.call_room) {
        var gosterN = function () { yerelBildirim(sembollu((n && n.title) || "Gelen arama", pushSembol(d)), (n && n.body) || d.body || "Sizi ariyor", d); };
        var acilacak = false;
        try {
          if (window.P2PCallV2 && window.P2PCallV2.davetKaydet) {
            var ckA = String(d.call_kind || "").toLowerCase();
            var ckB = (ckA === "video" || d.video === true || d.video === "true") ? "video" : "audio";
            window.P2PCallV2.davetKaydet(d.call_from || d.sender_id || d.from || "", d.call_room || d.room || "", ckB, d.call_name || d.name || "");
            try { if (window.P2PCallV2.dinle) window.P2PCallV2.dinle(); } catch (e0) {}
            if (window.P2PCallV2.bekleyeniAc) {
              acilacak = true;
              Promise.resolve(window.P2PCallV2.bekleyeniAc()).then(function (ok) { if (!ok) setTimeout(gosterN, 200); }, function () { setTimeout(gosterN, 200); });
            }
          }
        } catch (e) {}
        if (!acilacak) gosterN();
        return;
      }
      /* Sohbet ekrani acikken mesaj push'u GOSTERILMEZ (sohbet kapaliyken gosterilir) */
      try {
        if (window.__p2pChatScreenOpen && window.__p2pChatScreenOpen()) {
          try { if (window.P2PRefreshBadge) window.P2PRefreshBadge(); } catch (e) {}
          return;
        }
      } catch (e) {}
      var _pt = (n && n.title) || "Metodis Chat", _pb = (n && n.body) || d.body || "Yeni mesaj";
      if (window.P2PPushCevir) window.P2PPushCevir(_pt, _pb, function (tt, bb) { yerelBildirim(sembollu(tt || "Metodis Chat", pushSembol(d)), bb || _pb, d); });
      else yerelBildirim(sembollu(_pt, pushSembol(d)), _pb, d);
    });
    erkenDinle();

    return kanalOnar()
      .then(function () { return pn.checkPermissions(); })
      .then(function (p) {
        if (p && p.receive === "granted") return p;
        return pn.requestPermissions();
      })
      .then(function (p) {
        durum.izin = (p && p.receive) || "?";
        if (durum.izin !== "granted") { durum.kayit = "izin yok"; return null; }
        return pn.register();
      })
      .then(function () { if (!durum.token) durum.kayit = "token bekleniyor"; return durum; })
      .catch(function (e) { durum.kayit = "hata: " + (e && e.message); return durum; });
  }

  var denendi = false;
  function baslat() {
    if (denendi) return; denendi = true;
    setTimeout(function () { baglan(); }, 1500);
  }

  window.P2PPush = {
    baslat: baglan,
    durum: function () { return durum; },
    yenidenKaydet: function () { return durum.token ? tokenKaydet(durum.token) : baglan(); }
  };


  /* --- Kanal teshis + onarim dugmesi (profil) --- */
  function kanalTest() {
    var satirlar = [];
    return kanalOnar().then(function (ok) {
      satirlar.push("onarim: " + (ok ? "OK" : "BASARISIZ"));
      return lnCall("listChannels").then(function (r) {
        var list = (r && r.channels) || [];
        var bulundu = null;
        for (var i = 0; i < list.length; i++) if (list[i].id === CH) bulundu = list[i];
        if (bulundu) {
          satirlar.push("kanal: " + bulundu.id);
          satirlar.push("ses: " + (bulundu.sound || "(YOK - sessiz!)"));
          satirlar.push("onem: " + bulundu.importance);
        } else {
          satirlar.push("kanal listede YOK");
        }
        return null;
      }).catch(function (e) { satirlar.push("listChannels: " + (e && e.message)); });
    }).then(function () {
      var id = (Math.floor(Date.now() / 1000) % 80000) + 3000;
      return lnCall("schedule", { notifications: [{ id: id, title: "Sohbet kanali", body: "Bu bildirim ping.wav ile gelmeli", channelId: CH, sound: SES, autoCancel: true }] })
        .then(function () { satirlar.push("bildirim: gonderildi (kanal " + CH + ")"); })
        .catch(function (e) { satirlar.push("bildirim HATA: " + (e && e.message)); });
    }).then(function () {
      var c = String((Date.now() % 100000));
      var id2 = parseInt(c, 10) + 4000;
      return lnCall("schedule", { notifications: [{ id: id2, title: "Sohbet kanali 2", body: "5 sn sonra", channelId: CH, autoCancel: true }] })
        .catch(function () { return null; });
    }).then(function () { return satirlar.join("\n"); });
  }

  function kanalDugme() {
    return true; /* onar & test satiri Guvenlik menusunden kaldirildi */
    if (document.getElementById("kanalRow")) return true;
    var tab = document.getElementById("tabSec") || document.getElementById("tabProfile");
    if (!tab) return false;
    var d = document.createElement("div");
    d.id = "kanalRow";
    d.className = "notify-block";
    d.innerHTML =
      '<div class="row-between"><span class="label-mini">Sohbet bildirimi kanal\u0131</span>' +
      '<button class="btn ghost" id="kanalBtn" type="button">Onar &amp; Test</button></div>' +
      '<pre id="kanalOut" style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.45;margin:8px 0 0;padding:8px;border-radius:8px;background:rgba(0,0,0,.35);color:#9ef"></pre>';
    tab.appendChild(d);
    var b = document.getElementById("kanalBtn");
    if (b) b.addEventListener("click", function (e) {
      e.preventDefault();
      var o = document.getElementById("kanalOut");
      if (o) { o.style.display = "block"; o.textContent = "calisiyor..."; }
      kanalTest().then(function (yazi) { if (o) o.textContent = yazi; });
    });
    return true;
  }

  window.P2PKanalTest = kanalTest;
  window.P2PKanalOnar = kanalOnar;
  var kn = 0;
  var kt = setInterval(function () {
    kn++;
    var ok = kanalDugme();
    if (ok && document.getElementById("notifRealRow")) { clearInterval(kt); return; }
    if (kn >= 25) clearInterval(kt);
  }, 700);
  if (document.readyState !== "loading") kanalDugme();

  if (document.readyState === "complete" || document.readyState === "interactive") baslat();
  else document.addEventListener("DOMContentLoaded", baslat);
  window.addEventListener("p2p-login", baslat);
})();
