/* ============================================================
   media_fix.js  (10.12.2026)
   Sesli mesaj kaydinda bazi Android WebView surumlerinde
   MediaRecorder varsayilan mimeType'i desteklemiyor ve kayit
   sessizce bos kaliyordu. Desteklenen bicimi kendimiz seciyoruz.
   ============================================================ */
(function () {
  if (window.__p2pMediaFix) return;
  window.__p2pMediaFix = true;

  var MR = window.MediaRecorder;
  if (typeof MR !== "function") return;

  var CAND = [
    "audio/webm;codecs=opus", "audio/webm",
    "audio/mp4", "audio/aac",
    "audio/ogg;codecs=opus", "audio/ogg"
  ];
  function pick() {
    for (var i = 0; i < CAND.length; i++) {
      try { if (!MR.isTypeSupported || MR.isTypeSupported(CAND[i])) return CAND[i]; } catch (e) {}
    }
    return "";
  }

  var Wrap = function (stream, opt) {
    if (!opt || !opt.mimeType) {
      var t = pick();
      opt = opt || {};
      if (t) opt.mimeType = t; else { try { delete opt.mimeType; } catch (e) {} }
    }
    return new MR(stream, opt);
  };
  Wrap.prototype = MR.prototype;
  Wrap.isTypeSupported = typeof MR.isTypeSupported === "function"
    ? MR.isTypeSupported.bind(MR)
    : function () { return false; };
  try { window.MediaRecorder = Wrap; } catch (e) {}

  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    var s = (r && (r.name + " " + r.message)) || "";
    if (/NotAllowed|Permission|Secure/i.test(s) && typeof window.toast === "function") {
      try { window.toast("Mikrofon izni verilmedi", "err"); } catch (err) {}
    }
  });
})();
