/* Native SpeechCaptions bridge (Capacitor). Web fallback YOK; mevcut webkitSpeechRecognition kullanilmaz. */
(function () {
  "use strict";
  function nativePlugin() {
    try {
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SpeechCaptions) return window.Capacitor.Plugins.SpeechCaptions;
      if (window.Capacitor && typeof window.Capacitor.registerPlugin === "function") return window.Capacitor.registerPlugin("SpeechCaptions");
      if (window.capacitor && typeof window.capacitor.registerPlugin === "function") return window.capacitor.registerPlugin("SpeechCaptions");
    } catch (e) {}
    return null;
  }
  var listeners = {};
  function addListener(ev, cb) {
    var p = nativePlugin();
    if (!p || typeof p.addListener !== "function") return { remove: function () {} };
    try {
      var h = p.addListener(ev, function (data) { try { cb(data || {}); } catch (e) {} });
      return h || { remove: function () {} };
    } catch (e) { return { remove: function () {} }; }
  }
  window.P2PSpeechCaptions = {
    isAvailable: function () {
      var p = nativePlugin(); if (!p || typeof p.isAvailable !== "function") return Promise.resolve(false);
      try { return Promise.resolve(p.isAvailable()).then(function (r) { return !!(r && r.available); }, function () { return false; }); }
      catch (e) { return Promise.resolve(false); }
    },
    start: function (opts) {
      var p = nativePlugin(); if (!p || typeof p.start !== "function") return Promise.reject(new Error("native plugin yok"));
      try { return Promise.resolve(p.start({ lang: (opts && opts.lang) || "tr-TR", pcm: !(opts && opts.pcm === false) })); } catch (e) { return Promise.reject(e); }
    },
    stop: function () {
      var p = nativePlugin(); if (!p || typeof p.stop !== "function") return Promise.resolve();
      try { return Promise.resolve(p.stop()); } catch (e) { return Promise.resolve(); }
    },
    on: addListener,
    hasNative: function () { return !!nativePlugin(); }
  };
})();
