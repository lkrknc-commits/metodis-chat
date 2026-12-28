/* ============================================================
   link_fix.js  (10.12.2026)
   Mesaj balonlarindaki adresleri tiklanabilir baglantiya cevirir.
   Android'de target=_blank -> sistemin "hangi uygulamada acilsin"
   secicisini tetikler (Chrome, YouTube, WhatsApp ...).
   ============================================================ */
(function () {
  if (window.__p2pLinkFix) return;
  window.__p2pLinkFix = true;

  var RE = /((?:https?:\/\/|www\.)[^\s<>"'\u0000-\u001f]+)/gi;

  function trimEnd(s) {
    return s.replace(/[).,;:!?]+$/, function (m) { return m; });
  }

  function linkify(el) {
    if (!el || el.nodeType !== 1) return;
    if (!el.classList || !el.classList.contains("bubble")) return;
    if (el.__p2pLinked) return;
    el.__p2pLinked = true;

    var walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walk.nextNode()) {
      var t = walk.currentNode;
      if (!t.nodeValue) continue;
      if (RE.test(t.nodeValue)) nodes.push(t);
      RE.lastIndex = 0;
    }

    nodes.forEach(function (node) {
      var p = node.parentNode;
      if (!p || p.nodeName === "A" || p.isContentEditable) return;
      var txt = node.nodeValue;
      var frag = document.createDocumentFragment();
      var last = 0, m;
      RE.lastIndex = 0;
      while ((m = RE.exec(txt))) {
        var url = m[1];
        var trail = "";
        var tm = url.match(/[).,;:!?]+$/);
        if (tm) { trail = tm[0]; url = url.slice(0, url.length - trail.length); }
        if (!url) continue;
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        var a = document.createElement("a");
        a.href = /^www\./i.test(url) ? "http://" + url : url;
        a.textContent = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.style.cssText = "color:#5aa9ff;text-decoration:underline;word-break:break-all";
        frag.appendChild(a);
        if (trail) frag.appendChild(document.createTextNode(trail));
        last = m.index + m[1].length;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      try { p.replaceChild(frag, node); } catch (e) {}
    });
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === 1) {
      if (root.classList && root.classList.contains("bubble")) linkify(root);
      if (root.querySelectorAll) {
        var list = root.querySelectorAll(".bubble");
        for (var i = 0; i < list.length; i++) linkify(list[i]);
      }
    }
  }

  function start() {
    scan(document);
    try {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var add = muts[i].addedNodes;
          for (var j = 0; j < add.length; j++) scan(add[j]);
        }
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var h = a.getAttribute("href") || "";
      if (!/^https?:/i.test(h)) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        var w = window.open(h, "_blank", "noopener");
        if (!w) location.href = h;
      } catch (err) { location.href = h; }
    }, true);
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
