/* Chrome service worker / Firefox background event page share this file. */
if (!globalThis.WordTrail && typeof importScripts === "function") importScripts("shared/insights.js", "shared/core.js", "shared/dictionary.js", "shared/syntax.js", "shared/speech-service.js");
(function () {
  "use strict";
  const api = globalThis.browser || globalThis.chrome;
  const Core = globalThis.WordTrail, KEY = "wordtrail.data.v1";
  const Dictionary = globalThis.WordTrailDictionary;
  const dictionary = Dictionary?.create({ resourceUrl: path => api.runtime.getURL(path) });
  const LOOKUP_CONFIG = "wordtrail.lookupConfig.v1";
  const SYNTAX_CONFIG = "wordtrail.syntaxConfig.v1", Syntax = globalThis.WordTrailSyntax;
  const syntax = Syntax?.create();
  const SPEECH_CONFIG = "wordtrail.speechConfig.v1", SpeechService = globalThis.WordTrailSpeechService;
  const speechService = SpeechService?.create();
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
  async function lookupConfig() {
    const saved = await api.storage.local.get(LOOKUP_CONFIG);
    const config = { ...Dictionary.DEFAULT_CONFIG, ...saved[LOOKUP_CONFIG] };
    if (config.onlineEnabled) {
      const origins = Dictionary.originsFor(config.provider);
      const request = { origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) };
      if (!await api.permissions.contains(request)) config.onlineEnabled = false;
    }
    return config;
  }
  async function enrich(word) {
    if (!dictionary) return { word };
    const config = await lookupConfig();
    let insights;
    try { insights = await dictionary.lookup(word.text, config); }
    catch (error) { insights = { status: "unavailable", message: error.message, fetchedAt: Date.now() }; }
    if (syntax) { const hit = syntax.cached(word.text, await syntaxConfig()); if (hit) insights.syntax = hit; }
    return enqueue(() => transact({ type: "APPLY_INSIGHTS", id: word.id, insights }));
  }
  async function syntaxConfig() {
    const saved = await api.storage.local.get(SYNTAX_CONFIG);
    return { ...(Syntax?.DEFAULT_CONFIG || { provider: "local" }), ...saved[SYNTAX_CONFIG] };
  }
  async function speechConfig() {
    const saved = await api.storage.local.get(SPEECH_CONFIG);
    return SpeechService.clean(saved[SPEECH_CONFIG], SpeechService.DEFAULT_CONFIG);
  }
  async function speechPermission(config) {
    const origins = SpeechService.originsFor(config);
    if (origins.length && !await api.permissions.contains({ origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) })) throw new Error("请先在设置中保存朗读服务并授权访问。");
  }
  async function checkSyntaxPermission(config) {
    const origins = Syntax.originsFor(config);
    if (origins.length && !await api.permissions.contains({ origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) })) throw new Error("尚未获得该语法服务的访问权限，请在设置中重新保存授权。");
  }
  async function analyzeSentence(text) {
    if (!syntax) throw new Error("语法分析未初始化，请重新加载插件。");
    const config = await syntaxConfig(); await checkSyntaxPermission(config);
    const result = await syntax.analyze(text, config), key = Core.normalizeTerm(text).key;
    // Attach only the backend's verified result, including when a capture was
    // saved while parsing was still in flight. Never accept page-supplied parses.
    const extra = await enqueue(async () => {
      const state = await read(), word = state.words.find(w => w.key === key);
      return word ? transact({ type: "APPLY_INSIGHTS", id: word.id, insights: { kind: "sentence", syntax: result, fetchedAt: result.fetchedAt } }) : {};
    });
    return { syntax: result, ...(extra.word ? { word: extra.word } : {}) };
  }
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== api.runtime.id || !message || message.channel !== "wordtrail") return false;
    const privileged = ["UPDATE_WORD", "DELETE_WORD", "REVIEW_WORD", "UPDATE_SETTINGS", "IMPORT_BACKUP", "ENRICH_WORD", "GET_LOOKUP_CONFIG", "SET_LOOKUP_CONFIG", "GET_SYNTAX_CONFIG", "SET_SYNTAX_CONFIG", "TEST_SYNTAX_CONNECTION", "ANALYZE_WORD", "GET_SPEECH_CONFIG", "SET_SPEECH_CONFIG"];
    const extensionPage = sender.url?.startsWith(api.runtime.getURL("")) && !sender.tab?.url?.startsWith("http");
    if (privileged.includes(message.type) && !extensionPage) {
      sendResponse({ ok: false, error: "请在拾词单词本中完成此操作。" }); return false;
    }
    const job = (async () => {
      if (message.type === "APPLY_INSIGHTS") throw new Error("词典数据只能由插件后台更新。");
      if (message.type === "GET_SPEECH_CONFIG" || message.type === "GET_SPEECH_STATUS") return SpeechService.publicConfig(await speechConfig());
      if (message.type === "SET_SPEECH_CONFIG") return enqueue(async () => {
        const config = SpeechService.clean(message.config, await speechConfig());
        if (config.provider === "azure" && !config.key) throw new Error("请填写 Azure Speech 密钥。");
        await speechPermission(config); await api.storage.local.set({ [SPEECH_CONFIG]: config }); speechService.clearCache();
        return SpeechService.publicConfig(config);
      });
      if (message.type === "SYNTHESIZE_SPEECH") {
        if (sender.url?.split(/[?#]/)[0] === api.runtime.getURL("speech-player.html")) throw new Error("请通过拾词的朗读按钮生成语音。");
        const config = await speechConfig(); await speechPermission(config);
        return speechService.synthesize(Core.normalizeTerm(message.text).text, config);
      }
      if (message.type === "GET_SYNTAX_CONFIG") return Syntax.publicConfig(await syntaxConfig());
      if (message.type === "GET_SYNTAX_STATUS") { const config = await syntaxConfig(); return { provider: config.provider, name: Syntax.NAMES[config.provider] }; }
      if (message.type === "SET_SYNTAX_CONFIG") return enqueue(async () => {
        const previous = await syntaxConfig(), input = message.config || {};
        const config = { provider: ["textrazor", "stanza"].includes(input.provider) ? input.provider : "local",
          key: input.clearKey ? "" : String(input.key || previous.key || "").trim().slice(0,512),
          stanzaUrl: Syntax.endpoint(input.stanzaUrl || previous.stanzaUrl),
          stanzaToken: input.clearToken ? "" : String(input.stanzaToken || previous.stanzaToken || "").trim().slice(0,512) };
        if (config.provider === "textrazor" && !config.key) throw new Error("请先填写 TextRazor API Key；可在官网申请免费账户。");
        await checkSyntaxPermission(config);
        await api.storage.local.set({ [SYNTAX_CONFIG]: config }); syntax.clearCache();
        return Syntax.publicConfig(config);
      });
      if (message.type === "TEST_SYNTAX_CONNECTION") {
        const config = await syntaxConfig(); await checkSyntaxPermission(config); return syntax.health(config);
      }
      if (message.type === "ANALYZE_SENTENCE") return analyzeSentence(Core.normalizeTerm(message.text).text);
      if (message.type === "ANALYZE_WORD") {
        const state = await enqueue(read), word = state.words.find(w => w.id === message.id);
        if (!word) throw new Error("这个句子已被删除。"); return analyzeSentence(word.text);
      }
      if (message.type === "LOOKUP_TERM") {
        if (!dictionary) throw new Error("词典未初始化，请重新加载插件。");
        return dictionary.lookup(Core.normalizeTerm(message.text).text, await lookupConfig());
      }
      if (message.type === "GET_LOOKUP_CONFIG") {
        const config = await lookupConfig();
        return { onlineEnabled: config.onlineEnabled, provider: config.provider, region: config.region, keyConfigured: !!config.key };
      }
      if (message.type === "SET_LOOKUP_CONFIG") return enqueue(async () => {
        const previous = (await api.storage.local.get(LOOKUP_CONFIG))[LOOKUP_CONFIG] || Dictionary.DEFAULT_CONFIG;
        const input = message.config || {};
        const config = { onlineEnabled: !!input.onlineEnabled, provider: ["microsoft", "mymemory", "google"].includes(input.provider) ? input.provider : "edge",
          region: String(input.region || "").trim().slice(0, 80).toLowerCase(),
          key: input.clearKey ? "" : String(input.key || previous.key || "").trim().slice(0, 512) };
        if (config.region && !/^[a-z0-9-]+$/.test(config.region)) throw new Error("区域格式无效，例如 eastasia 或 eastus。");
        if (config.onlineEnabled && config.provider === "microsoft" && !config.key) throw new Error("请填写微软翻译密钥。");
        if (config.onlineEnabled) {
          const origins = Dictionary.originsFor(config.provider);
          const request = { origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) };
          if (!await api.permissions.contains(request)) throw new Error("尚未获得在线词典访问权限，请重新开启在线补充。");
        }
        await api.storage.local.set({ [LOOKUP_CONFIG]: config }); dictionary.clearCache();
        return { onlineEnabled: config.onlineEnabled, provider: config.provider, region: config.region, keyConfigured: !!config.key };
      });
      if (message.type === "SAVE_WORD") {
        const saved = await enqueue(() => transact(message));
        const extra = await enrich(saved.word);
        return { ...saved, ...(extra.word ? { word: extra.word } : {}) };
      }
      if (message.type === "ENRICH_WORD") {
        const state = await enqueue(read), word = state.words.find(w => w.id === message.id);
        if (!word) throw new Error("这个单词已被移除。");
        return enrich(word);
      }
      return enqueue(async () => {
        if (message.type === "GET_STATE") {
          const state = await read();
          return extensionPage ? state : { settings: { selectionEnabled: state.settings.selectionEnabled, hoverMode: state.settings.hoverMode || "alt" } };
        }
        if (message.type === "OPEN_APP") { await open(`app.html#${["review", "library", "settings"].includes(message.view) ? message.view : "review"}`); return {}; }
        if (message.type === "OPEN_PDF") { await open("pdf.html"); return {}; }
        return transact(message);
      });
    })();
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
      .then(result => enrich(result.word))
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
