/* status_fix.js — v1
   1) Sohbet satirindaki durum halkasi avatara tam oturur (kayma biter).
   2) "Adminle Chat" satiri liste yeniden cizilince ANINDA geri gelir (ziplama biter).
   3) Durum silme: "Durumum"a dokununca acilan menuden hem yerel hem BULUT kaydi silinir.
   Mevcut sohbet fonksiyonlarina dokunmaz; yalnizca okur ve kendi dugmesini ekler.
*/
(function () {
  "use strict";
  var G = window;

  function css() {
    if (document.getElementById("stFixCss")) return;
    var s = document.createElement("style");
    s.id = "stFixCss";
    s.textContent =
      /* 1) halka hizasi */
      ".chat-item .avatar{position:relative!important}" +
      ".chat-item .avatar .chat-ring{position:absolute!important;inset:-3px!important;" +
      "width:calc(100% + 6px)!important;height:calc(100% + 6px)!important;pointer-events:none!important;" +
      "border-radius:50%!important;display:flex;align-items:center;justify-content:center}" +
      ".chat-item .avatar .chat-ring svg{width:100%!important;height:100%!important;display:block}" +
      /* 3) durum yonetim sayfasi */
      ".sf-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 4px;border-bottom:1px solid rgba(120,150,200,.14)}" +
      ".sf-row:last-child{border-bottom:0}" +
      ".sf-name{font-size:13px;color:var(--fg,#e6edf7);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".sf-del{background:#b91c1c;color:#fff;border:0;border-radius:8px;padding:7px 11px;font:600 12px system-ui;cursor:pointer;flex:0 0 auto}" +
      ".sf-add{width:100%;margin-top:10px;padding:11px;border-radius:10px;border:1px dashed rgba(120,150,200,.45);" +
      "background:transparent;color:var(--fg,#e6edf7);font:600 13px system-ui;cursor:pointer}" +
      ".sf-empty{font-size:13px;color:var(--fg-mute,#9db0c9);padding:8px 2px}";
    document.head.appendChild(s);
  }

  /* ---------- 2) Adminle Chat satirini aninda geri koy ---------- */
  function ensureAdminRow() {
    var host = document.getElementById("chatList");
    if (!host) return;
    if (document.getElementById("admChatEntry")) return;
    var li = document.createElement("li");
    li.id = "admChatEntry";
    li.className = "chat-item";
    li.style.cssText = "cursor:pointer;border-bottom:1px solid rgba(120,150,200,.18)";
    li.innerHTML = '<div class="avatar" style="display:grid;place-items:center;font-size:18px">\uD83D\uDEE1</div>' +
      '<div class="ci-main"><div class="ci-top"><span class="ci-name">Adminle Chat</span></div>' +
      '<div class="ci-sub">\u015eikayet, istek ve y\u00f6netici cevaplar\u0131</div></div>';
    li.onclick = function () { try { if (G.P2PAdminChat) G.P2PAdminChat.open(); } catch (e) {} };
    host.insertBefore(li, host.firstChild);
  }

  /* ---------- 3) durum listesi + silme ---------- */
  function meId() { try { return (JSON.parse(localStorage.getItem("p2p_profile_v2") || "{}") || {}).id || ""; } catch (e) { return ""; } }

  function mineAll() {
    var out = [];
    return Promise.resolve()
      .then(function () { return G.P2PFeat && G.P2PFeat.listMyStatuses ? G.P2PFeat.listMyStatuses() : []; })
      .then(function (local) {
        (local || []).forEach(function (x) { out.push({ id: x.id, kind: x.kind, name: x.name || "medya", src: "local" }); });
        var c = (G.P2PCloud && G.P2PCloud.client) ? G.P2PCloud.client() : null;
        if (!c || !meId()) return out;
        return c.from("statuses").select("id,media_type,caption,created_at").eq("owner_id", meId())
          .then(function (res) {
            (res.data || []).forEach(function (r) {
              if (out.some(function (o) { return o.id === r.id; })) return;
              out.push({ id: r.id, kind: r.media_type, name: r.caption || (r.media_type === "video" ? "video" : "fotoğraf"), src: "cloud" });
            });
            return out;
          }, function () { return out; });
      })
      .catch(function () { return out; });
  }

  function delLocal(id) {
    return new Promise(function (res) {
      try { if (G.P2PFeat && G.P2PFeat.deleteStatus) { Promise.resolve(G.P2PFeat.deleteStatus(id)).then(res, res); return; } } catch (e) {}
      res();
    });
  }

  function delCloud(id) {
    var c = (G.P2PCloud && G.P2PCloud.client) ? G.P2PCloud.client() : null;
    if (!c) return Promise.resolve();
    return c.from("statuses").select("media_path").eq("id", id).maybeSingle()
      .then(function (r) {
        var path = r && r.data && r.data.media_path;
        return c.from("statuses").delete().eq("id", id).then(function () {
          if (path) return c.storage.from("status-media").remove([path]).catch(function () {});
        });
      })
      .catch(function () {});
  }

  function removeStatus(id) {
    return delCloud(id).then(function () { return delLocal(id); })
      .then(function () { try { if (G.StatusRow) G.StatusRow.refresh(); } catch (e) {} })
      .then(function () { return true; });
  }

  function openManage() {
    if (document.getElementById("sfManage")) return;
    var wrap = document.createElement("div");
    wrap.id = "sfManage"; wrap.className = "modal";
    wrap.innerHTML = '<div class="sheet glass narrow"><header class="sheet-head"><h2>Durumlarım</h2>' +
      '<button class="icon-btn" data-x>✕</button></header><div class="sheet-body"><div id="sfList" class="sf-empty">Yükleniyor…</div></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("[data-x]").onclick = function () { wrap.remove(); };
    wrap.addEventListener("click", function (e) { if (e.target === wrap) wrap.remove(); });

    var listBox = wrap.querySelector("#sfList");
    mineAll().then(function (list) {
      if (!list.length) { listBox.className = "sf-empty"; listBox.textContent = "Henüz durumunuz yok."; }
      else {
        listBox.className = "";
        listBox.innerHTML = list.map(function (x) {
          return '<div class="sf-row"><span class="sf-name">' + (x.kind === "video" ? "🎬 " : "🖼 ") + esc(x.name) +
            '</span><button class="sf-del" data-del="' + esc(x.id) + '">🗑 Sil</button></div>';
        }).join("");
      }
      var add = document.createElement("button");
      add.className = "sf-add"; add.textContent = "＋ Yeni durum ekle";
      add.onclick = function () { wrap.remove(); goAdd(); };
      listBox.parentNode.insertBefore(add, listBox.nextSibling);

      listBox.querySelectorAll("[data-del]").forEach(function (b) {
        b.onclick = function (ev) {
          ev.stopPropagation();
          var id = b.dataset.del;
          b.disabled = true; b.textContent = "…";
          removeStatus(id).then(function () {
            var row = b.closest(".sf-row"); if (row) row.remove();
            openManageRefreshHint();
          });
        };
      });
    });
  }

  function openManageRefreshHint() {
    var box = document.getElementById("sfList");
    if (box && !box.querySelector("[data-del]")) { box.className = "sf-empty"; box.textContent = "Durumlarınız silindi."; }
  }

  function goAdd() {
    try { G.P2PFeat.showTab("status"); } catch (e) { return; }
    setTimeout(function () {
      var plus = document.querySelector("[data-act='addStatus']");
      if (plus) plus.click();
    }, 320);
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------- kurulum ---------- */
  function boot() {
    css();
    ensureAdminRow();
  }

  var n = 0;
  function retry() { boot(); if (++n < 12) setTimeout(retry, 700); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", retry); else retry();

  /* liste yeniden cizilince satir ANINDA geri gelsin */
  setTimeout(function () {
    if (typeof G.renderChatList === "function" && !G.__sfWrapped) {
      G.__sfWrapped = 1;
      var orig = G.renderChatList;
      G.renderChatList = function () {
        var r = orig.apply(this, arguments);
        try { ensureAdminRow(); } catch (e) {}
        return r;
      };
    }
  }, 900);

  /* "Durumum"a dokununca yonetim menusu (silme dahil) */
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = t.closest("#stStrip .stc.mine");
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    openManage();
  }, true);

  G.StatusFix = { openManage: openManage, removeStatus: removeStatus, ensureAdminRow: ensureAdminRow };
})();
