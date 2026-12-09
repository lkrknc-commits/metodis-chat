
/* ==========================================================
   link_fix.js  (10.12.2026)
   Amac: mesajlardaki http/https adreslerini tiklanabilir yapar
         ve Android'de sistem secicisinde actirir (hangi program).
   ========================================================== */
(function () {
  "use strict";

  var URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]])/gi;
  var ATLA = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, A: 1, BUTTON: 1, CODE: 1, PRE: 1, SVG: 1 };

  function disari(url) {
    var u = url;
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try {
      if (window.Capacitor && typeof window.open === "function") {
        window.open(u, "_blank", "noopener");
        return;
      }
    } catch (e) {}
    try { window.open(u, "_blank", "noopener"); }
    catch (e2) { try { location.href = u; } catch (e3) {} }
  }

  function baglanti(url) {
    var a = document.createElement("a");
    a.href = /^https?:\/\//i.test(url) ? url : "https://" + url;
    a.textContent = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.cssText = "color:#5aa9ff;text-decoration:underline;word-break:break-all";
    a.addEventListener("click", function (ev) {
      try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
      disari(url);
    });
    return a;
  }

  function isle(dugum) {
    var p = dugum.parentNode;
    if (!p) return;
    if (ATLA[p.nodeName]) return;
    if (p.isContentEditable) return;
    if (p.closest && p.closest("[contenteditable='true']")) return;
    var t = dugum.nodeValue;
    if (!t || t.length < 8 || t.indexOf("http") < 0 && t.indexOf("www.") < 0) return;

    URL_RE.lastIndex = 0;
    var m, son = 0, parca = null, bulundu = false;
    while ((m = URL_RE.exec(t))) {
      if (!parca) parca = document.createDocumentFragment();
      bulundu = true;
      if (m.index > son) parca.appendChild(document.createTextNode(t.slice(son, m.index)));
      parca.appendChild(baglanti(m[1]));
      son = m.index + m[1].length;
    }
    if (!bulundu || !parca) return;
    if (son < t.length) parca.appendChild(document.createTextNode(t.slice(son)));
    try { p.replaceChild(parca, dugum); } catch (e) {}
  }

  function tara(kok) {
    var y = kok || document.body;
    if (!y) return;
    var w = document.createTreeWalker(y, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue || n.nodeValue.length < 8) return NodeFilter.FILTER_REJECT;
        var p = n.parentNode;
        if (!p || ATLA[p.nodeName]) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var liste = [], n;
    while ((n = w.nextNode())) liste.push(n);
    for (var i = 0; i < liste.length; i++) isle(liste[i]);
  }

  var z = null;
  function planla() {
    if (z) return;
    z = setTimeout(function () { z = null; try { tara(); } catch (e) {} }, 350);
  }

  function basla() {
    tara();
    try {
      var mo = new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) {
          var ek = ms[i].addedNodes;
          for (var j = 0; j < ek.length; j++) {
            var nn = ek[j];
            if (nn.nodeType === 1) { if (!nn.closest || !nn.closest("a")) planla(); }
            else if (nn.nodeType === 3) planla();
          }
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    window.P2PLinkFix = { tara: tara };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", basla);
  else basla();
})();
