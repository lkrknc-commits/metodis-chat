/* status_row.js — v1
   Sohbetler listesinin ustune WhatsApp tarzi "Durumlar" seridi ekler.
   Mevcut durum kodunu (features_6_7_10.js) DEGISTIRMEZ; yalnizca onu kullanir:
     - Durumum  +  -> Durum sekmesini acar ve "Durum ekle" menusunu tetikler
     - Arkadas   -> Durum sekmesini acar ve o kisinin durumunu acar
   Hicbir sohbet fonksiyonuna dokunmaz.
*/
(function () {
  "use strict";
  var G = window;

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
      "display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px;color:#e6edf7;overflow:hidden}" +
      ".stc-av img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".stc-add{position:absolute;right:-1px;bottom:-1px;width:19px;height:19px;border-radius:50%;" +
      "background:#25d366;color:#fff;font-size:14px;line-height:18px;text-align:center;font-weight:700;border:2px solid var(--bg,#0b1220)}" +
      ".stc-lbl{font-size:10.5px;line-height:1.15;max-width:62px;overflow:hidden;text-overflow:ellipsis;" +
      "white-space:nowrap;text-align:center;color:var(--fg-mute,#9db0c9)}" +
      ".stc.mine .stc-lbl{color:var(--fg,#e6edf7);font-weight:600}";
    document.head.appendChild(s);
  }

  function initial(n) { return (n || "?").trim().charAt(0).toUpperCase() || "?"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function me() { try { return JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}; } catch (e) { return {}; } }

  function goStatus(then) {
    try { G.P2PFeat.showTab("status"); } catch (e) { return; }
    setTimeout(function () { try { then(); } catch (e) {} }, 320);
  }

  function build(list) {
    var box = document.getElementById("stStrip");
    if (!box) return;
    var p = me();
    var h = "";

    /* --- Durumum --- */
    var mine = list.mine || [];
    h += '<button class="stc mine" data-own="1" title="Durum ekle">' +
           '<span class="stc-ring">' +
             (mine.length && G.P2PFeat.ringSVG ? G.P2PFeat.ringSVG(mine.length, 0, 56) : "") +
             '<span class="stc-av">' + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="">' : initial(p.nick)) + "</span>" +
             '<span class="stc-add">+</span>' +
           "</span>" +
           '<span class="stc-lbl">Durumum</span></button>';

    /* --- Arkadaslar --- */
    (list.others || []).forEach(function (o) {
      h += '<button class="stc" data-owner="' + esc(o.id) + '" title="' + esc(o.name) + '">' +
             '<span class="stc-ring">' +
               (G.P2PFeat.ringSVG ? G.P2PFeat.ringSVG(o.count, 0, 56) : "") +
               '<span class="stc-av">' + (o.avatar ? '<img src="' + esc(o.avatar) + '" alt="">' : initial(o.name)) + "</span>" +
             "</span>" +
             '<span class="stc-lbl">' + esc(o.name) + "</span></button>";
    });

    if (box._h === h) return;   /* degismediyse DOM'a dokunma */
    box._h = h;
    box.innerHTML = h;

    Array.prototype.forEach.call(box.querySelectorAll(".stc"), function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation(); ev.preventDefault();
        if (b.dataset.own) {
          goStatus(function () {
            var plus = document.querySelector("[data-act='addStatus']");
            if (plus) plus.click();
          });
        } else {
          var id = b.dataset.owner;
          goStatus(function () {
            var row = document.querySelector('.st-row[data-owner="' + id + '"]');
            if (row) row.click();
          });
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
        out.mine = (arr || []).filter(function (x) { return !x.owner || x.owner === p.id || x.owner === ""; });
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
          var o = map[id] || (map[id] = { id: id, count: 0,
            name: (r.owner && (r.owner.nick || r.owner.username)) || "Kullanıcı",
            avatar: (r.owner && r.owner.avatar) || "" });
          o.count++;
        });
        out.others = Object.keys(map).map(function (k) { return map[k]; });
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
    var side = document.querySelector(".sidebar");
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

  G.StatusRow = { refresh: refresh, mount: mount };
})();
