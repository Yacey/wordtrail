/* Shared, deterministic data rules. No browser or network dependency. */
(function (root) {
  "use strict";
  const Insights = root.WordTrailInsights || (typeof require === "function" ? require("./insights.js") : null);
  const DAY = 86400000;
  const DEFAULT_SETTINGS = Object.freeze({
    schedule: [1, 2, 4, 7, 15, 30], maintenanceDays: 30,
    selectionEnabled: true, hoverMode: "alt", reminderEnabled: false, reminderHour: 9
  });
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const trim = (value, max = 1000) => String(value ?? "").trim().slice(0, max);
  const MAX_TEXT = 2000, MAX_WORDS = 300;
  function normalizeTerm(value) {
    let text = String(value ?? "").trim().normalize("NFKC").replace(/[‘’]/g, "'")
      .replace(/[‐‑–]/g, "-").replace(/^[\s"“”]+|[\s"“”]+$/g, "")
      .replace(/\s+/g, " ");
    const words = text.match(/[\p{Script=Latin}\p{M}]+(?:['-][\p{Script=Latin}\p{M}]+)*/gu) || [];
    if (words.length === 1) text = text.replace(/^[\s.,;:!?()[\]{}]+|[\s.,;:!?()[\]{}]+$/g, "");
    if (!words.length || text.length > MAX_TEXT || words.length > MAX_WORDS || (words.length === 1 && text.length > 80) ||
      !/^[\p{Script=Latin}\p{M}\p{N}\s.,;:!?'"“”()[\]{}—\-/%&$€£+=…]+$/u.test(text)) {
      throw new Error(`请选择英语单词、短语或句子（最多 ${MAX_TEXT} 字符、${MAX_WORDS} 个词）。`);
    }
    const key = text.replace(/^[\s.,;:!?"“”()[\]{}]+|[\s.,;:!?"“”()[\]{}]+$/g, "").toLocaleLowerCase("en-US");
    return { text, key };
  }
  function selectionKind(value) {
    const words = String(value).trim().split(/\s+/);
    if (words.length === 1 && !/[.!?;,:\d]/.test(value)) return "word";
    return words.length > 8 || /[.!?;,:]/.test(value) ? "sentence" : "phrase";
  }
  function safeUrl(value) {
    try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; }
    catch { return ""; }
  }
  function cleanSource(source = {}) {
    const page = Number(source.page);
    return {
      kind: source.kind === "pdf" ? "pdf" : "web",
      title: trim(source.title, 300), url: safeUrl(source.url),
      context: trim(source.context, 6000),
      page: Number.isSafeInteger(page) && page > 0 ? page : null
    };
  }
  function sourceKey(s) { return JSON.stringify([s.url, s.title, s.page, s.context]); }
  function mergeSources(a = [], b = []) {
    const seen = new Set();
    return [...b, ...a].map(cleanSource).filter(s => {
      if (!s.url && !s.title && !s.context) return false;
      const k = sourceKey(s); if (seen.has(k)) return false; seen.add(k); return true;
    }).slice(0, 20);
  }
  function validateSettings(input) {
    const s = { ...copy(DEFAULT_SETTINGS), ...input };
    if (!Array.isArray(s.schedule) || s.schedule.length < 2 || s.schedule.length > 12 ||
      s.schedule.some((n, i, a) => !Number.isSafeInteger(n) || n < 1 || n > 365 || (i > 0 && n <= a[i - 1]))) {
      throw new Error("复习节点须为递增的整数天数，例如 1,2,4,7,15,30（2–12 个，范围 1–365）。");
    }
    if (!Number.isSafeInteger(s.maintenanceDays) || s.maintenanceDays < 1 || s.maintenanceDays > 365 ||
      !Number.isSafeInteger(s.reminderHour) || s.reminderHour < 0 || s.reminderHour > 23) {
      throw new Error("长期巩固间隔或提醒时间无效。");
    }
    return { schedule: [...s.schedule], maintenanceDays: s.maintenanceDays,
      selectionEnabled: !!s.selectionEnabled, hoverMode: ["off", "alt", "auto"].includes(s.hoverMode) ? s.hoverMode : "alt",
      reminderEnabled: !!s.reminderEnabled, reminderHour: s.reminderHour };
  }
  function emptyState() { return { schemaVersion: 1, revision: 0, settings: copy(DEFAULT_SETTINGS), words: [] }; }
  function addDays(time, days) { const d = new Date(time); d.setDate(d.getDate() + days); return d.getTime(); }
  function localDate(time = Date.now()) {
    const d = new Date(time);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function scheduleReview(word, grade, now, settings) {
    if (!["again", "hard", "good"].includes(grade)) throw new Error("无效的复习选项。");
    let stage = Math.min(word.stage || 0, settings.schedule.length), dueAt;
    if (grade === "again") { stage = 0; dueAt = now + 10 * 60000; }
    else if (grade === "hard") { dueAt = addDays(now, 1); }
    else {
      const gap = stage < settings.schedule.length
        ? settings.schedule[stage] - (stage ? settings.schedule[stage - 1] : 0)
        : settings.maintenanceDays;
      dueAt = addDays(now, gap);
      stage = Math.min(stage + 1, settings.schedule.length);
    }
    return { ...word, stage, dueAt, lastReviewedAt: now, updatedAt: now,
      version: (word.version || 0) + 1, reviewCount: (word.reviewCount || 0) + 1,
      lapses: (word.lapses || 0) + (grade === "again" ? 1 : 0),
      reviews: [...(word.reviews || []), { at: now, grade }].slice(-100) };
  }
  function checkedWord(raw, settings, id) {
    if (!raw || typeof raw !== "object") throw new Error("备份中的单词格式无效。");
    const term = normalizeTerm(raw.text);
    for (const field of ["createdAt", "updatedAt", "dueAt"]) {
      if (!Number.isFinite(raw[field]) || raw[field] < 0 || raw[field] > 8640000000000000) throw new Error("备份中的日期无效。");
    }
    if (!Number.isSafeInteger(raw.stage) || raw.stage < 0 || raw.stage > 12) throw new Error("备份中的复习进度无效。");
    if (raw.sources && (!Array.isArray(raw.sources) || raw.sources.length > 100)) throw new Error("备份中的来源格式无效。");
    const reviews = Array.isArray(raw.reviews) ? raw.reviews.filter(r => r && Number.isFinite(r.at) && r.at >= 0 && r.at <= 8640000000000000 && ["again", "hard", "good"].includes(r.grade)).slice(-100).map(r => ({ at: r.at, grade: r.grade })) : [];
    const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
    return { id, ...term, meaning: trim(raw.meaning, 4000), note: trim(raw.note, 4000),
      meaningSource: raw.meaningSource === "auto" ? "auto" : "manual", insights: Insights.clean(raw.insights),
      createdAt: raw.createdAt, updatedAt: raw.updatedAt, dueAt: raw.dueAt,
      stage: Math.min(raw.stage, settings.schedule.length), version: count(raw.version) + 1,
      lastReviewedAt: reviews.length ? reviews[reviews.length - 1].at : null,
      reviewCount: Math.max(count(raw.reviewCount), reviews.length), lapses: count(raw.lapses),
      sources: mergeSources([], raw.sources || []), reviews };
  }
  function parseBackup(backup, idFactory, now = Date.now()) {
    if (backup?.format === "wordtrail-wordbook" && backup.version === 1) {
      if (!Array.isArray(backup.words) || backup.words.length > 10000) throw new Error("分享词本格式无效（最多 10,000 条）。");
      const settings = validateSettings();
      const words = backup.words.map(raw => checkedWord({ ...raw, createdAt: now, updatedAt: now, dueAt: now, stage: 0,
        reviews: [], reviewCount: 0, lapses: 0, version: 0, lastReviewedAt: null }, settings, idFactory()));
      return { settings, words, shared: true };
    }
    if (!backup || backup.format !== "wordtrail-backup" || backup.version !== 1 || !backup.data ||
      !Array.isArray(backup.data.words) || backup.data.words.length > 10000) throw new Error("请选择拾词导出的 JSON 备份（最多 10,000 个词）。");
    const settings = validateSettings(backup.data.settings);
    return { settings, words: backup.data.words.map(w => checkedWord(w, settings, idFactory())) };
  }
  function applyAction(current, action, now = Date.now(), idFactory = () => crypto.randomUUID()) {
    const state = copy(current); let result = {};
    const index = () => {
      const i = state.words.findIndex(w => w.id === action.id);
      if (i < 0) throw new Error("这个单词已被删除，请刷新后重试。");
      return i;
    };
    switch (action.type) {
      case "SAVE_WORD": {
        const term = normalizeTerm(action.text), source = cleanSource(action.source);
        const existing = state.words.find(w => w.key === term.key);
        if (existing) {
          existing.sources = mergeSources(existing.sources, [source]);
          if (!existing.meaning && action.meaning) existing.meaning = trim(action.meaning, 4000);
          existing.updatedAt = now; existing.version++;
          result = { word: existing, duplicate: true };
        } else {
          if (state.words.length >= 10000) throw new Error("单词本已达到 10,000 个词，请先导出整理。");
          const word = { id: idFactory(), ...term, meaning: trim(action.meaning, 4000), note: trim(action.note, 4000),
            meaningSource: action.meaning && action.meaningSource !== "auto" ? "manual" : "auto", insights: null,
            createdAt: now, updatedAt: now, version: 1, dueAt: now, stage: 0, lastReviewedAt: null,
            reviewCount: 0, lapses: 0, reviews: [], sources: mergeSources([], [source]) };
          state.words.unshift(word); result = { word, duplicate: false };
        }
        break;
      }
      case "UPDATE_WORD": {
        const w = state.words[index()];
        if (action.expectedVersion != null && w.version !== action.expectedVersion) throw new Error("这个单词刚在其他页面更新，请刷新后再编辑。");
        if (trim(action.meaning, 4000) !== w.meaning) w.meaningSource = "manual";
        w.meaning = trim(action.meaning, 4000); w.note = trim(action.note, 4000); w.updatedAt = now; w.version++;
        result = { word: w }; break;
      }
      case "APPLY_INSIGHTS": {
        const i = state.words.findIndex(w => w.id === action.id);
        if (i < 0) return { state: current, result: { deleted: true } };
        const w = state.words[i], insights = Insights.clean(action.insights);
        if (!insights) throw new Error("词典返回的数据格式无效。");
        w.insights = { ...Insights.merge(w.insights, insights), message: insights.message, fetchedAt: insights.fetchedAt };
        // A dictionary result must never overwrite a learner's own correction.
        if (insights.meaning && (!w.meaning || w.meaningSource === "auto")) { w.meaning = insights.meaning; w.meaningSource = "auto"; }
        w.updatedAt = now; w.version++;
        result = { word: w }; break;
      }
      case "DELETE_WORD": state.words.splice(index(), 1); break;
      case "REVIEW_WORD": {
        const i = index();
        if (action.expectedVersion !== state.words[i].version) throw new Error("这个单词刚在其他页面复习或编辑过，已为你更新进度。");
        if (state.words[i].dueAt > now) throw new Error("这个单词尚未到复习时间，已为你更新进度。");
        state.words[i] = scheduleReview(state.words[i], action.grade, now, state.settings);
        result = { word: state.words[i] }; break;
      }
      case "UPDATE_SETTINGS":
        state.settings = validateSettings({ ...state.settings, ...action.settings });
        state.words.forEach(w => { w.stage = Math.min(w.stage, state.settings.schedule.length); });
        break;
      case "IMPORT_BACKUP": {
        const incoming = parseBackup(action.backup, idFactory, now);
        let added = 0, merged = 0;
        for (const w of incoming.words) {
          const i = state.words.findIndex(x => x.key === w.key);
          if (i < 0) { state.words.push({ ...w, stage: Math.min(w.stage, state.settings.schedule.length) }); added++; }
          else {
            const old = state.words[i];
            if (incoming.shared) {
              state.words[i] = { ...old, meaning: old.meaning || w.meaning, note: old.note || w.note, meaningSource: old.meaning ? old.meaningSource : w.meaningSource,
                insights: old.insights ? Insights.merge(w.insights, old.insights) : w.insights,
                sources: mergeSources(old.sources, w.sources), updatedAt: now, version: old.version + 1 };
              merged++; continue;
            }
            const newer = w.updatedAt > old.updatedAt ? w : old;
            state.words[i] = { ...newer, id: old.id, stage: Math.min(newer.stage, state.settings.schedule.length),
              sources: mergeSources(old.sources, w.sources), version: Math.max(old.version, w.version) + 1 };
            merged++;
          }
        }
        if (state.words.length > 10000) throw new Error("合并后将超过 10,000 个词，未导入任何数据。");
        // Existing settings are deliberate; imports merge words without changing reminder/site choices.
        result = { added, merged }; break;
      }
      default: throw new Error("不支持的操作。");
    }
    state.revision = (state.revision || 0) + 1;
    return { state, result };
  }
  function stats(state, now = Date.now()) {
    const today = localDate(now), due = state.words.filter(w => w.dueAt <= now);
    const reviewedToday = state.words.filter(w => (w.reviews || []).some(r => localDate(r.at) === today)).length;
    return { total: state.words.length, due: due.length, newToday: state.words.filter(w => localDate(w.createdAt) === today).length,
      reviewedToday, longTerm: state.words.filter(w => w.stage >= state.settings.schedule.length).length };
  }
  root.WordTrail = { DAY, MAX_TEXT, MAX_WORDS, DEFAULT_SETTINGS, emptyState, normalizeTerm, selectionKind, safeUrl, cleanSource, mergeSources,
    validateSettings, scheduleReview, applyAction, parseBackup, localDate, stats, addDays };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrail;
})(globalThis);
