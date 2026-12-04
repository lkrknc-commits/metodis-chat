/* ==========================================================
   Modül: Capacitor / Android WebView köprüsü
   - rehberi topluca okuma (@capacitor/contacts)
   - yerel bildirim + push (@capacitor/local-notifications, push-notifications)
   - uygulama rozeti
   Web'de zarifçe devre dışı kalır.
   ========================================================== */
(function () {
  "use strict";
  const CAP = window.Capacitor || null;
  function has(plugin) { return !!(CAP && CAP.Plugins && CAP.Plugins[plugin]); }
  function isNative() { return !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform()); }

  async function readContacts() {
    // 1) Capacitor Contacts
    if (has("Contacts")) {
      try {
        const perm = await CAP.Plugins.Contacts.requestPermissions();
        if (perm && perm.contacts === "denied") return { ok: false, reason: "permission" };
        const res = await CAP.Plugins.Contacts.getContacts({ projection: { name: true, phones: true } });
        const people = (res.contacts || []).map(c => ({
          name: ((c.name && (c.name.display || c.name.given)) || "").trim(),
          phones: (c.phones || []).map(p => p.number).filter(Boolean)
        })).filter(p => p.phones.length);
        return { ok: true, people };
      } catch (e) { return { ok: false, reason: e.message }; }
    }
    // 2) Web Contact Picker (tek tek seçim)
    if (navigator.contacts && navigator.contacts.select) {
      try {
        const picked = await navigator.contacts.select(["name", "tel"], { multiple: true });
        const people = picked.map(c => ({ name: (c.name || [])[0] || "", phones: (c.tel || []) })).filter(p => p.phones.length);
        return { ok: true, people, pickerOnly: true };
      } catch (e) { return { ok: false, reason: e.message }; }
    }
    return { ok: false, reason: "unsupported" };
  }

  async function initPush() {
    if (!has("PushNotifications")) return { ok: false, reason: "unsupported" };
    try {
      let perm = await CAP.Plugins.PushNotifications.checkPermissions();
      if (perm.receive !== "granted") perm = await CAP.Plugins.PushNotifications.requestPermissions();
      if (perm.receive !== "granted") return { ok: false, reason: "permission" };
      await CAP.Plugins.PushNotifications.register();
      return { ok: true };
    } catch (e) { return { ok: false, reason: e.message }; }
  }

  async function localNotify(title, body) {
    if (!has("LocalNotifications")) return false;
    try {
      await CAP.Plugins.LocalNotifications.schedule({ notifications: [{ title, body, id: Date.now() % 100000 }] });
      return true;
    } catch (e) { return false; }
  }

  async function setBadge(n) {
    if (has("Badge")) { try { n ? await CAP.Plugins.Badge.set({ count: n }) : await CAP.Plugins.Badge.clear(); return true; } catch (e) {} }
    return false;
  }

  window.P2PNative = { isNative, has, readContacts, initPush, localNotify, setBadge };
})();
