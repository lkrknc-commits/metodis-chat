/* Metodis Chat - Supabase Egress azaltma (egress_fix.js v1)
   Sorun: app.js her 20 sn'de P2PCloud.pullQueue()'yu parametresiz cagiriyor;
   cloud.js her seferinde messages tablosundan en fazla 400 satirin TAMAMINI (select *)
   cekiyor. Uygulama acik kaldikca ayni 400 satir tekrar tekrar indiriliyor ve
   Supabase Egress buradan doluyor. pullNotifies de 20 sn'de bir 50 satir cekiyor.
   Bu dosya:
     1) Ilk cagridan sonra pullQueue'yu artan (incremental) hale getirir: sadece
        cursor'dan sonraki (60 sn kusak payli) yeni satirlar istenir.
     2) Ayni pencere icindeki tekrar istekleri ve gizli sekmedeki yoklamalari keser.
     3) pullNotifies'i ayni sekilde seyreltir.
     4) Supabase Edge /functions/v1/tr ceviri cagrilarini kapatir (sozluk yedegi devrede).
   API adlari/veri bicimi degismedi; app.js tarafinda degisiklik gerekmez. */
(function () {
  var W = window;
  if (W.__egressFixV1) return;
  W.__egressFixV1 = true;

  /* 4) Edge ceviri cagrilarini durdur (translate.js / i18n.js bu bayraga bakiyor) */
  try { W.__p2pTrFnOk = false; } catch (e) {}
  try { W.__p2pUiFnOk = false; } catch (e) {}

  var Q_TTL = Number(W.__EGRESS_Q_TTL || 0) || 15000;
  var OVERLAP_MS = 60000;
  var state = { first: true, cursor: "", lastQ: 0, qBusy: false, lastN: 0, nBusy: false };

  function isoMax(rows) {
    var max = 0;
    if (!Array.isArray(rows)) return 0;
    for (var i = 0; i < rows.length; i++) {
      var t = Date.parse(rows[i] && rows[i].created_at);
      if (t && t > max) max = t;
    }
    return max;
  }

  function wrap() {
    var C = W.P2PCloud;
    if (!C || C.__egressWrapped || typeof C.pullQueue !== "function") return false;
    var oq = C.pullQueue.bind(C);
    var on = typeof C.pullNotifies === "function" ? C.pullNotifies.bind(C) : null;

    var wq = async function (sinceIso) {
      try {
        if (document.hidden) return [];
        if (state.qBusy) return [];
        var now = Date.now();
        if (!sinceIso && state.lastQ && now - state.lastQ < Q_TTL) return [];
        state.qBusy = true;
        var arg = sinceIso;
        if (!arg && !state.first && state.cursor) {
          var back = Date.parse(state.cursor) - OVERLAP_MS;
          arg = new Date(back > 0 ? back : 0).toISOString();
        }
        var rows;
        try { rows = await oq(arg); } catch (e) { rows = []; }
        state.first = false;
        var mx = isoMax(rows);
        if (mx) {
          var iso = new Date(mx).toISOString();
          if (!state.cursor || mx > Date.parse(state.cursor)) state.cursor = iso;
        }
        state.lastQ = Date.now();
        state.qBusy = false;
        return Array.isArray(rows) ? rows : [];
      } catch (e) { state.qBusy = false; return []; }
    };

    var wn = on ? async function (unreadOnly) {
      try {
        if (document.hidden) return [];
        if (state.nBusy) return [];
        var now = Date.now();
        if (now - state.lastN < Q_TTL) return [];
        state.nBusy = true;
        var rows;
        try { rows = await on(unreadOnly); } catch (e) { rows = []; }
        state.lastN = Date.now();
        state.nBusy = false;
        return Array.isArray(rows) ? rows : [];
      } catch (e) { state.nBusy = false; return []; }
    } : null;

    try { C.pullQueue = wq; } catch (e) {}
    if (C.pullQueue !== wq) { try { Object.defineProperty(C, "pullQueue", { value: wq, writable: true, configurable: true }); } catch (e2) {} }
    if (wn) {
      try { C.pullNotifies = wn; } catch (e) {}
      if (C.pullNotifies !== wn) { try { Object.defineProperty(C, "pullNotifies", { value: wn, writable: true, configurable: true }); } catch (e3) {} }
    }
    if (C.pullQueue === wq || C.pullNotifies === wn) { C.__egressWrapped = true; return true; }
    return false;
  }

  var tries = 0;
  function boot() {
    if (wrap()) return;
    if (++tries > 60) return;
    setTimeout(boot, 500);
  }
  boot();
  W.P2PEgress = {
    durum: function () { return { first: state.first, cursor: state.cursor, lastQ: state.lastQ, lastN: state.lastN, wrapped: !!(W.P2PCloud && W.P2PCloud.__egressWrapped) }; }
  };
})();
