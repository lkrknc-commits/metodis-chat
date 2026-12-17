/* Metodis Chat - mikrofon / kamera izin yardimcisi */
(function () {
  if (window.P2Pizin) return;

  function nat() {
    var C = window.Capacitor;
    try { return !!(C && C.isNativePlatform && C.isNativePlatform()); } catch (e) { return false; }
  }

  window.P2Pizin = {
    istek: async function (kind) {
      kind = kind || "audio";
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          return { ok: false, kind: kind, hata: "desteklenmiyor" };
        }
        var c = kind === "video"
          ? { audio: true, video: { facingMode: "user" } }
          : { audio: true };
        var s = await navigator.mediaDevices.getUserMedia(c);
        s.getTracks().forEach(function (t) { t.stop(); });
        return { ok: true, kind: kind };
      } catch (e) {
        return { ok: false, kind: kind, hata: (e && e.name) || "hata", mesaj: (e && e.message) || "" };
      }
    }
  };

  async function sor() {
    if (!nat()) return;
    if (localStorage.getItem("p2p_izin_v1") === "1") return;
    var onay = window.confirm(
      "Sesli ve goruntulu arama icin mikrofon ve kamera izni gerekiyor.\n\n" +
      "Simdi izin verilsin mi?"
    );
    if (!onay) { localStorage.setItem("p2p_izin_v1", "1"); return; }
    var a = await window.P2Pizin.istek("audio");
    var v = await window.P2Pizin.istek("video");
    localStorage.setItem("p2p_izin_v1", "1");
    if (window.console) {
      console.log("izin audio:", JSON.stringify(a));
      console.log("izin video:", JSON.stringify(v));
    }
    if (!a.ok || !v.ok) {
      alert("Izin verilmedi.\n\nAyarlar > Uygulamalar > Metodis Chat > Izinler bolumunden\n" +
            "Mikrofon ve Kamera izinlerini acin, sonra uygulamayi yeniden acin.");
    }
  }

  /* Ilk acilista otomatik sorma kaldirildi: izinler kullanildigi anda (arama, ses, QR) istenir. */
})();
