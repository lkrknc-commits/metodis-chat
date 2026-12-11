/* status_row.js — v4
   Sohbetler listesinin ustune WhatsApp tarzi "Durumlar" seridi.
   v2 yenilikleri:
     - 24 saatten eski durumlar seritte GORUNMEZ (suresi dolan otomatik duser)
     - Izlenen durumlarin halkasi GRI, izlenmeyenler YESIL
     - Kismi izlemede: N durumdan K tanesi izlendiyse K dilim gri, N-K dilim yesil
     - Tamamen izlenen kisiler seridin SONUNA kayar, izlenmemisler basa
   Mevcut durum kodunu DEGISTIRMEZ; yalnizca onu kullanir.
*/
(function () {
  "use strict";
  var G = window;
  var DAY = 24 * 60 * 60 * 1000;
  var SEEN_KEY = "p2p_status_seen_v1";

  function css() {
    if (document.getElementById("stStripCss")) return;
    var s = document.createElement("style");
    s.id = "stStripCss";
    s.textContent =
      "#stStrip{display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;padding:8px 10px 10px;" +
      "scrollbar-width:none;-ms-overflow-style:none;flex:0 0 auto}" +
      "#stStrip::-webkit-scrollbar{display:none}" +
      ".stc{flex:0 0 auto;width:62px;display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;" +
      "background:none;border:0;padding:0;color:inherit;font:inherit}" +
      ".stc-ring{position:relative;width:56px;height:56px;flex:0 0 56px;border-radius:50%;display:flex;align-items:center;justify-content:center}" +
      ".stc-ring .status-ring{position:absolute;inset:0;width:56px;height:56px;pointer-events:none}" +
      ".stc-av{flex:0 0 48px;width:48px;height:48px;border-radius:50%;object-fit:cover;overflow:hidden;background:var(--surface-3,#1b2942);" +
      "display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px;color:#e6edf7}" +
      ".stc-av img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".stc-add{position:absolute;right:-1px;bottom:-1px;width:19px;height:19px;border-radius:50%;" +
      "background:#25d366;color:#fff;font-size:14px;line-height:18px;text-align:center;font-weight:700;border:2px solid var(--bg,#0b1220)}" +
      ".stc-lbl{font-size:10.5px;line-height:1.15;max-width:62px;overflow:hidden;text-overflow:ellipsis;" +
      "white-space:nowrap;text-align:center;color:var(--fg-mute,#9db0c9)}" +
      ".stc.mine .stc-lbl{color:var(--fg,#e6edf7);font-weight:600}" +
      ".stc.plain .stc-av{border:0}" +
      ".stc.seen .stc-lbl{opacity:.72}" +
      ".stc-busy{opacity:.55}" +
      ".stc-busy .stc-ring{filter:grayscale(.4)}";
    document.head.appendChild(s);
  }

  function initial(n) { return (n || "?").trim().charAt(0).toUpperCase() || "?"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function me() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }

  /* ---- goruldu defteri (cihazda) ---- */
  function seenMap() {
    var m = {};
    try { m = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (e) { m = {}; }
    var now = Date.now(), ch = false;
    Object.keys(m).forEach(function (k) { if (!m[k] || now - m[k] > DAY) { delete m[k]; ch = true; } });
    if (ch) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (e) {} }
    return m;
  }
  function markSeen(ids) {
    if (!ids || !ids.length) return;
    var m = seenMap(), now = Date.now(), ch = false;
    ids.forEach(function (id) { if (id && !m[id]) { m[id] = now; ch = true; } });
    if (ch) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (e) {} }
  }

  function goStatus(then) {
    try { G.P2PFeat.showTab("status"); } catch (e) { return; }
    var n = 0;
    (function tick() {
      var ok = false;
      try { ok = then() === true; } catch (e) { ok = false; }
      if (ok) return;
      if (++n < 30) setTimeout(tick, 220);      /* Durum sekmesi buluta soruyor; satir gec gelir */
    })();
  }

  /* ---- 24 saat filtresi ---- */
  function alive(x) {
    var now = Date.now();
    if (x.expiresAt && x.expiresAt <= now) return false;
    if (x.expires_at && new Date(x.expires_at).getTime() <= now) return false;
    var t = x.ts || (x.created_at ? new Date(x.created_at).getTime() : 0);
    if (t && now - t > DAY) return false;
    return true;
  }

  /* ---- dogrudan acma: Durum sekmesine gecmeden, buluttan o kisinin durumlarini cek ---- */
  function openOwnerDirect(ownerId) {
    return new Promise(function (resolve) {
      var F = G.P2PFeat, C = G.P2PCloud;
      if (!F || !F.openStatusViewer || !C || !C.configured || !C.configured()) return resolve(false);
      C.friendStatuses().then(function (rows) {
        var mine = me().id || "";
        var list = (rows || []).filter(function (r) {
          return r && r.owner_id === ownerId && r.media_path && alive({
            ts: r.created_at ? new Date(r.created_at).getTime() : 0,
            expires_at: r.expires_at || null });
        });
        if (!list.length) return resolve(false);
        list.sort(function (a, b) {
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        });
        var out = [], i = 0;
        (function step() {
          if (i >= list.length) return finish();
          var r = list[i++];
          C.signedUrl(r.media_path).then(function (u) {
            if (u) out.push({
              id: r.id, owner: r.owner_id, kind: r.media_type,
              url: u, mime: r.media_type, name: "",
              ts: new Date(r.created_at).getTime(),
              expiresAt: new Date(r.expires_at).getTime(),
              viewers: r.views || r.viewers || [],
              reactions: [], comments: [], cloud: true
            });
            step();
          }).catch(function () { step(); });
        })();
        function finish() {
          if (!out.length) return resolve(false);
          try { F.openStatusViewer(ownerId, out); resolve(true); }
          catch (e) { resolve(false); }
        }
      }).catch(function () { resolve(false); });
      setTimeout(function () { resolve(false); }, 9000);
    });
  }

  function build(data) {
    var box = document.getElementById("stStrip");
    if (!box) return;
    box._data = data;
    var p = me();
    var seen = seenMap();
    var h = "";

    var mine = (data.mine || []).filter(alive);

    /* kendi durumum seritte YOK: kendi durum = profil avatari (halka), ekleme = Durum sekmesi */


    (data.others || []).forEach(function (o) {
      var srv = o.srv || {};
      var viewed = o.ids.filter(function (id) { return !!seen[id] || !!srv[id]; }).length;
      var all = viewed >= o.count && o.count > 0;
      h += '<button class="stc' + (all ? " seen" : "") + '" data-owner="' + esc(o.id) + '" title="' + esc(o.name) + '">' +
             '<span class="stc-ring">' +
               (G.P2PFeat.ringSVG ? G.P2PFeat.ringSVG(o.count, viewed, 56) : "") +
               '<span class="stc-av">' + (o.avatar ? '<img src="' + esc(o.avatar) + '" alt="">' : initial(o.name)) + "</span>" +
             "</span>" +
             '<span class="stc-lbl">' + esc(o.name) + "</span></button>";
    });

    box.style.display = (data.others || []).length ? "" : "none";
    if (box._h === h) return;
    box._h = h;
    box.innerHTML = h;

    Array.prototype.forEach.call(box.querySelectorAll(".stc"), function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation(); ev.preventDefault();
        if (b.dataset.own) {
          goStatus(function () {
            if (!mine.length) return true;
            var row = document.getElementById("stMine");
            if (!row) return false;
            row.click(); return true;
          });
        } else {
          var id = b.dataset.owner;
          var o = (data.others || []).filter(function (z) { return z.id === id; })[0];
          if (b._busy) return;
          b._busy = 1; b.classList.add("stc-busy");
          function done() { b._busy = 0; b.classList.remove("stc-busy"); }
          openOwnerDirect(id).then(function (ok) {
            if (ok) {
              if (o) markSeen(o.ids);                 /* gercekten acildi -> izlendi */
              setTimeout(function () { done(); try { refresh(); } catch (e) {} }, 350);
              return;
            }
            /* yedek: Durum sekmesindeki satiri ac */
            if (o) markSeen(o.ids);
            done();
            goStatus(function () {
              var row = document.querySelector('.st-row[data-owner="' + id + '"]');
              if (!row) return false;
              row.click(); return true;
            });
            setTimeout(function () { try { refresh(); } catch (e) {} }, 2500);
          }).catch(done);
        }
      };
    });
  }

  function collect() {
    return new Promise(function (resolve) {
      var out = { mine: [], others: [] };
      var done = 0, need = 0;
      function fin() { if (++done >= need) resolve(out); }

      need++;
      Promise.resolve().then(function () {
        return G.P2PFeat && G.P2PFeat.listMyStatuses ? G.P2PFeat.listMyStatuses() : [];
      }).then(function (arr) {
        var p = me();
        out.mine = (arr || []).filter(function (x) {
          if (x.owner && x.owner !== p.id && x.owner !== "") return false;
          return alive(x);
        });
      }).catch(function () {}).then(fin);

      need++;
      Promise.resolve().then(function () {
        return (G.P2PCloud && G.P2PCloud.configured && G.P2PCloud.configured()) ? G.P2PCloud.friendStatuses() : [];
      }).then(function (rows) {
        var p = me();
        var map = {};
        (rows || []).forEach(function (r) {
          var id = r.owner_id;
          if (!id || id === p.id) return;
          var row = { id: r.id,
                      ts: r.created_at ? new Date(r.created_at).getTime() : 0,
                      expires_at: r.expires_at || null };
          if (!alive(row)) return;                       /* 24 saat gectiyse gosterme */
          var o = map[id] || (map[id] = { id: id, count: 0, ids: [], srv: {},
            name: (r.owner && (r.owner.nick || r.owner.username)) || "Kullanıcı",
            avatar: (r.owner && r.owner.avatar) || "", latest: 0 });
          o.count++; if (r.id) o.ids.push(r.id);
          /* sunucu tarafi izleme kaydi (varsa) — cihaz defteriyle birlestirilir */
          var sv = r.views || r.viewers || null;
          if (r.id && sv && sv.length && p.id && sv.indexOf(p.id) >= 0) o.srv[r.id] = 1;
          o.latest = Math.max(o.latest, row.ts);
        });
        /* siralama: izlenmemis -> kismi -> tamamen izlenmis */
        var seen = seenMap();
        out.others = Object.keys(map).map(function (k) {
          var o = map[k];
          o.viewed = o.ids.filter(function (id) { return !!seen[id] || !!o.srv[id]; }).length;
          o.rank = o.count > 0 && o.viewed >= o.count ? 2 : (o.viewed > 0 ? 1 : 0);
          return o;
        }).sort(function (a, b) {
          if (a.rank !== b.rank) return a.rank - b.rank;
          return (b.latest || 0) - (a.latest || 0);
        });
      }).catch(function () {}).then(fin);

      setTimeout(function () { resolve(out); }, 2500);   /* emniyet */
    });
  }

  function refresh() {
    if (!document.getElementById("stStrip")) return;
    collect().then(build).catch(function () {});
  }

  function mount() {
    css();
    var side = document.querySelector(".sidebar") || document.querySelector("aside.sidebar") || document.querySelector("aside");
    if (!side) return false;
    if (!document.getElementById("stStrip")) {
      var box = document.createElement("div");
      box.id = "stStrip";
      var anchor = side.querySelector(".search-wrap") || side.querySelector("#chatList");
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor);
      else side.appendChild(box);
    }
    refresh();
    return true;
  }

  /* Durum sekmesinden bir kisi acilirsa da "izlendi" say */
  document.addEventListener("click", function (ev) {
    var r = ev.target && ev.target.closest && ev.target.closest(".st-row[data-owner]");
    if (!r) return;
    var box = document.getElementById("stStrip");
    var data = box && box._data;
    if (!data) return;
    var o = (data.others || []).filter(function (z) { return z.id === r.dataset.owner; })[0];
    if (o) { markSeen(o.ids); setTimeout(function () { try { refresh(); } catch (e) {} }, 1500); }
  }, true);

  /* sinirli deneme: uygulama gec yuklenirse */
  var n = 0;
  function boot() { mount(); if (++n < 12) setTimeout(boot, 600); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  /* sohbet listesi yeniden cizilince serit yerinde kalsin */
  setTimeout(function () {
    if (typeof G.renderChatList === "function" && !G.__stRowWrapped) {
      G.__stRowWrapped = 1;
      var orig = G.renderChatList;
      G.renderChatList = function () {
        var r = orig.apply(this, arguments);
        try { mount(); } catch (e) {}
        return r;
      };
    }
  }, 800);

  /* 24 saat dolanlari periyodik dusur (5 dk) */
  setInterval(function () { try { refresh(); } catch (e) {} }, 5 * 60 * 1000);

  G.StatusRow = { refresh: refresh, mount: mount, seen: seenMap, markSeen: markSeen };
})();
