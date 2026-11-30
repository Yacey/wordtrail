/* Chrome service worker / Firefox background event page share this file. */
if (!globalThis.WordTrail && typeof importScripts === "function") importScripts("shared/core.js");
(function () {
  "use strict";
  const api = globalThis.browser || globalThis.chrome;
  const Core = globalThis.WordTrail, KEY = "wordtrail.data.v1";
  let queue = Promise.resolve();
  async function read() {
    const data = await api.storage.local.get(KEY);
    return data[KEY] || Core.emptyState();
  }
  async function badge(state) {
    const count = Core.stats(state).due;
    await api.action.setBadgeBackgroundColor({ color: "#26705d" });
    await api.action.setBadgeText({ text: count ? (count > 99 ? "99+" : String(count)) : "" });
    await api.action.setTitle({ title: count ? `拾词 · ${count} 个单词待复习` : "拾词 · 今天也记住一点" });
  }
  function open(path = "app.html") { return api.tabs.create({ url: api.runtime.getURL(path) }); }
  async function transact(action) {
    const changed = Core.applyAction(await read(), action);
    await api.storage.local.set({ [KEY]: changed.state });
    await badge(changed.state).catch(() => {});
    return changed.result;
  }
  // Serialize all writes, including read-modify-write imports, across every tab.
  function enqueue(operation) {
    const pending = queue.then(operation); queue = pending.catch(() => {}); return pending;
  }
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== api.runtime.id || !message || message.channel !== "wordtrail") return false;
    const privileged = ["UPDATE_WORD", "DELETE_WORD", "REVIEW_WORD", "UPDATE_SETTINGS", "IMPORT_BACKUP"];
    const extensionPage = sender.url?.startsWith(api.runtime.getURL("")) && !sender.tab?.url?.startsWith("http");
    if (privileged.includes(message.type) && !extensionPage) {
      sendResponse({ ok: false, error: "请在拾词单词本中完成此操作。" }); return false;
    }
    const job = enqueue(async () => {
      if (message.type === "GET_STATE") {
        const state = await read();
        return extensionPage ? state : { settings: { selectionEnabled: state.settings.selectionEnabled } };
      }
      if (message.type === "OPEN_APP") { await open(`app.html#${["review", "library", "settings"].includes(message.view) ? message.view : "review"}`); return {}; }
      if (message.type === "OPEN_PDF") { await open("pdf.html"); return {}; }
      return transact(message);
    });
    job.then(data => sendResponse({ ok: true, data }), err => sendResponse({ ok: false, error: err.message || "操作失败，请重试。" }));
    return true;
  });
  async function setup() {
    await api.contextMenus.removeAll();
    api.contextMenus.create({ id: "wordtrail-save", title: "收藏“%s”到拾词", contexts: ["selection"] });
    api.contextMenus.create({ id: "wordtrail-review", title: "打开拾词复习", contexts: ["action"] });
    api.alarms.create("wordtrail-check", { periodInMinutes: 5 });
    await badge(await read());
  }
  api.runtime.onInstalled.addListener(() => { setup().catch(console.error); });
  api.runtime.onStartup.addListener(() => { setup().catch(console.error); });
  api.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "wordtrail-review") { open(); return; }
    if (info.menuItemId !== "wordtrail-save") return;
    enqueue(async () => {
      let source = { url: info.frameUrl || info.pageUrl || tab?.url, title: tab?.title || "网页右键收藏", context: info.selectionText };
      try {
        const capture = await api.tabs.sendMessage(tab.id, { channel: "wordtrail-context", type: "GET_CAPTURE" }, { frameId: info.frameId || 0 });
        if (capture?.text?.replace(/\s+/g, " ") === info.selectionText?.trim().replace(/\s+/g, " ")) source = capture.source;
      } catch { /* Protected PDF/browser pages may not have a content script. */ }
      return transact({ type: "SAVE_WORD", text: info.selectionText, source });
    })
      .catch(() => open(`app.html?captureError=1#library`));
  });
  api.alarms.onAlarm.addListener(alarm => {
    if (alarm.name !== "wordtrail-check") return;
    enqueue(async () => {
      const state = await read(); await badge(state);
      if (!state.settings.reminderEnabled || !Core.stats(state).due || new Date().getHours() < state.settings.reminderHour) return;
      if (!await api.permissions.contains({ permissions: ["notifications"] })) return;
      const today = Core.localDate(), meta = await api.storage.local.get("wordtrail.lastReminder");
      if (meta["wordtrail.lastReminder"] === today) return;
      await api.notifications.create("wordtrail-daily", { type: "basic", iconUrl: api.runtime.getURL("icons/icon128.png"),
        title: "给单词一点回想的时间", message: `今天有 ${Core.stats(state).due} 个单词等你复习，花几分钟再见一面。` });
      await api.storage.local.set({ "wordtrail.lastReminder": today });
    }).catch(console.error);
  });
  if (api.notifications?.onClicked) api.notifications.onClicked.addListener(id => {
    if (id === "wordtrail-daily") open("app.html#review");
  });
})();
