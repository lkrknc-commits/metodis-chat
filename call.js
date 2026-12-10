/* ============================================================
   call_fix.js  (10.12.2026)
   Sesli / goruntulu arama duzeltmeleri
   1) ICE listesine TURN ekler  (yalniz STUN ile NAT arkasinda medya kurulmaz)
   2) peer.call("p2ptransfer-v1-<uid>") cagrisini gercek cihaz kimligine cevirir
      app.js cihazi  "p2ptransfer-v1-<uid>~<cihazAnahtari>"  ile acar,
      arama ise "~" olmadan gidiyordu -> peer-unavailable
   ============================================================ */
(function () {
  if (window.__p2pCallFix) return;
  window.__p2pCallFix = true;

  var PREFIX = "p2ptransfer-v1-";
  var STUN = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ];
  var TURN = [
    { urls: "turn:openrelay.metered.ca:80",  username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" }
  ];

  function addIce(opt) {
    opt = opt || {};
    var cfg = opt.config || (opt.config = {});
    var cur = cfg.iceServers || [];
    var seen = {};
    cur.forEach(function (s) { seen[(s.urls || "") + "|" + (s.username || "")] = 1; });
    STUN.concat(TURN).forEach(function (s) {
      var k = s.urls + "|" + (s.username || "");
      if (!seen[k]) { cur.push(s); seen[k] = 1; }
    });
    cfg.iceServers = cur;
    if (!cfg.iceCandidatePoolSize) cfg.iceCandidatePoolSize = 4;
    if (!cfg.bundlePolicy) cfg.bundlePolicy = "max-bundle";
    return opt;
  }
  window.__p2pAddIce = addIce;

  /* uid -> tam peer kimligi */
  var KEY = "p2p_peermap";
  var MAP = {};
  try { MAP = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { MAP = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(MAP)); } catch (e) {} }

  function uidOfPeerId(pid) {
    if (!pid || String(pid).indexOf(PREFIX) !== 0) return "";
    var r = String(pid).slice(PREFIX.length);
    var i = r.indexOf("~");
    return i > 0 ? r.slice(0, i) : r;
  }
  function remember(pid) {
    pid = String(pid || "");
    if (pid.indexOf(PREFIX) !== 0) return;
    var uid = uidOfPeerId(pid);
    if (uid && pid.indexOf("~") > 0) { MAP[uid] = pid; save(); }
  }

  function knownUids() {
    var out = {};
    try {
      var c = JSON.parse(localStorage.getItem("p2p_contacts") || "{}");
      Object.keys(c || {}).forEach(function (k) { out[k] = 1; });
    } catch (e) {}
    Object.keys(MAP).forEach(function (k) { out[k] = 1; });
    return Object.keys(out);
  }

  var lastWarm = 0;
  function warm() {
    if (Date.now() - lastWarm < 8000) return;
    lastWarm = Date.now();
    var C = window.P2PCloud;
    if (!C || typeof C.devicePeers !== "function") return;
    knownUids().slice(0, 40).forEach(function (uid) {
      try {
        Promise.resolve(C.devicePeers(uid)).then(function (list) {
          (list || []).forEach(function (pid) { remember(pid); });
        })['catch'](function () {});
      } catch (e) {}
    });
  }
  setInterval(warm, 10000);

  function resolveId(uid) { warm(); return MAP[uid] || ""; }
  window.__p2pResolvePeer = resolveId;

  function patch(inst) {
    if (!inst || inst.__p2pPatched) return inst;
    inst.__p2pPatched = true;

    if (typeof inst.call === "function") {
      var call0 = inst.call.bind(inst);
      inst.call = function (target, stream, opts) {
        var t = String(target || "");
        if (t.indexOf("~") < 0) {
          var full = resolveId(uidOfPeerId(t));
          if (full) t = full;
        }
        return call0(t, stream, opts);
      };
    }

    if (typeof inst.connect === "function") {
      var con0 = inst.connect.bind(inst);
      inst.connect = function (pid, o) {
        try { remember(pid); } catch (e) {}
        return con0(pid, o);
      };
    }

    if (typeof inst.on === "function") {
      var on0 = inst.on.bind(inst);
      inst.on = function (ev, fn) {
        if ((ev === "connection" || ev === "call") && typeof fn === "function") {
          return on0(ev, function (c) {
            try { remember(c && c.peer); } catch (e) {}
            return fn.apply(this, arguments);
          });
        }
        return on0(ev, fn);
      };
    }
    return inst;
  }

  var Orig = window.Peer;
  if (typeof Orig === "function" && !Orig.__p2pWrap) {
    var PeerWrap = function (id, opt) { return patch(new Orig(id, addIce(opt))); };
    PeerWrap.prototype = Orig.prototype;
    PeerWrap.__p2pWrap = true;
    PeerWrap.__orig = Orig;
    window.Peer = PeerWrap;
  }

  setTimeout(warm, 2000);
  var n = 0;
  var poll = setInterval(function () {
    n++;
    if (window.__p2pPeer) patch(window.__p2pPeer);
    if (n > 180) clearInterval(poll);
  }, 1000);
})();
