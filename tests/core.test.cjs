const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/shared/core.js');
const Capture = require('../src/shared/capture.js');
const vm = require('node:vm');
const fs = require('node:fs');
const t0 = new Date('2026-11-30T10:00:00+08:00').getTime();
let nextId = 0;
function act(state, a, now = t0) { return C.applyAction(state, a, now, () => `test-${++nextId}`); }
function seed(text = 'serendipity') { return act(C.emptyState(), { type: 'SAVE_WORD', text, meaning: '不期而遇的美好', source: { title: 'A quiet discovery', url: 'https://example.org/story', context: 'A little serendipity changed our plans.' } }).state; }
test('normalizes words, preserves display case and rejects unsafe/long selections', () => {
  assert.deepEqual(C.normalizeTerm('  “Don’t   give up!”  '), { text: "Don't give up!", key: "don't give up" });
  for (const s of ['<script>', '中文', '1234', 'a '.repeat(301), 'x'.repeat(81)]) assert.throws(() => C.normalizeTerm(s));
});
test('six good recalls fall on cumulative days 1,2,4,7,15,30, then maintain', () => {
  let word = seed().words[0], now = t0;
  for (const day of [1, 2, 4, 7, 15, 30]) {
    word = C.scheduleReview(word, 'good', now, C.DEFAULT_SETTINGS);
    assert.equal(word.dueAt, C.addDays(t0, day)); now = word.dueAt;
  }
  assert.equal(word.stage, 6);
  word = C.scheduleReview(word, 'good', now, C.DEFAULT_SETTINGS);
  assert.equal(word.dueAt, C.addDays(t0, 60)); assert.equal(word.stage, 6);
});
test('forgotten words restart at ten minutes, hard words preserve their stage', () => {
  const word = { ...seed().words[0], stage: 4 };
  const hard = C.scheduleReview(word, 'hard', t0, C.DEFAULT_SETTINGS);
  assert.equal(hard.stage, 4); assert.equal(hard.dueAt, C.addDays(t0, 1));
  const again = C.scheduleReview(word, 'again', t0, C.DEFAULT_SETTINGS);
  assert.equal(again.stage, 0); assert.equal(again.dueAt - t0, 600000); assert.equal(again.lapses, 1);
});
test('calendar-day gaps preserve local time over daylight saving', () => {
  const before = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const date = new Date(2026, 2, 7, 10).getTime(), next = C.addDays(date, 1);
    assert.equal(new Date(next).getHours(), 10); assert.equal(next - date, 23 * 3600000);
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});
test('duplicate captures merge sentence/source without resetting the due date', () => {
  let state = seed(), w = state.words[0];
  state = act(state, { type: 'REVIEW_WORD', id: w.id, expectedVersion: w.version, grade: 'good' }).state;
  const dueAt = state.words[0].dueAt;
  state = act(state, { type: 'SAVE_WORD', text: 'Serendipity', source: { kind: 'pdf', title: 'book.pdf', page: 3, context: 'We call it serendipity.' } }, t0 + 10).state;
  assert.equal(state.words.length, 1); assert.equal(state.words[0].dueAt, dueAt); assert.equal(state.words[0].stage, 1);
  assert.equal(state.words[0].sources[0].kind, 'pdf'); assert.equal(state.words[0].sources[0].page, 3); assert.equal(state.words[0].sources.length, 2);
});
test('stale and premature reviews cannot advance the same word twice', () => {
  const state = seed(), w = state.words[0], action = { type: 'REVIEW_WORD', id: w.id, expectedVersion: w.version, grade: 'good' };
  const next = act(state, action).state;
  assert.throws(() => act(next, action), /其他页面/);
  assert.throws(() => act(next, { ...action, expectedVersion: next.words[0].version }), /尚未到/);
});
test('backup roundtrip retains all contexts and progress, merges rather than clears', () => {
  let state = seed(), w = state.words[0]; state = act(state, { type: 'REVIEW_WORD', id: w.id, expectedVersion: w.version, grade: 'again' }).state;
  const backup = { format: 'wordtrail-backup', version: 1, data: { settings: state.settings, words: state.words } };
  const restored = act(seed('resilience'), { type: 'IMPORT_BACKUP', backup }).state;
  const imported = restored.words.find(x => x.key === 'serendipity');
  assert.equal(restored.words.length, 2); assert.equal(imported.dueAt, state.words[0].dueAt);
  assert.deepEqual(imported.sources, state.words[0].sources); assert.equal(imported.reviews[0].grade, 'again');
  const onceMore = act(restored, { type: 'IMPORT_BACKUP', backup }).state;
  assert.equal(onceMore.words.length, 2); assert.equal(onceMore.words.find(x => x.key === 'serendipity').sources.length, 1);
});
test('invalid imports/settings fail atomically and source links are safe', () => {
  const state = seed(), snapshot = JSON.stringify(state);
  assert.throws(() => act(state, { type: 'IMPORT_BACKUP', backup: { format: 'wordtrail-backup', version: 1, data: { settings: state.settings, words: [{ ...state.words[0], dueAt: 'tomorrow' }] } } }));
  assert.equal(JSON.stringify(state), snapshot);
  assert.throws(() => C.validateSettings({ schedule: [1, 4, 3] }));
  assert.equal(C.cleanSource({ url: 'javascript:alert(1)' }).url, '');
  assert.equal(C.cleanSource({ url: 'https://example.org/x#page=2' }).url, 'https://example.org/x#page=2');
});
test('shared wordbooks start new words fresh and merge contexts without changing personal progress or edits', () => {
  let state = seed('learn'), old = state.words[0];
  state = act(state, { type: 'REVIEW_WORD', id: old.id, expectedVersion: old.version, grade: 'good' }).state;
  const before = structuredClone(state.words[0]);
  const share = { format: 'wordtrail-wordbook', version: 1, words: [
    { text: 'learn', meaning: '对方的理解', note: '对方笔记', sources: [{ title: 'Shared reading', context: 'We learn from each other.', url: 'https://example.org/shared' }], dueAt: 999999999999, stage: 6 },
    { text: 'Chinese', meaning: '中文', sources: [{ title: 'A book', context: 'We are learning Chinese.' }], stage: 6, reviews: [{ at: t0, grade: 'good' }] }
  ] };
  const imported = act(state, { type: 'IMPORT_BACKUP', backup: share }, t0 + 100);
  assert.deepEqual(imported.result, { added: 1, merged: 1 });
  const merged = imported.state.words.find(w => w.key === 'learn'), fresh = imported.state.words.find(w => w.key === 'chinese');
  assert.equal(merged.meaning, before.meaning); assert.equal(merged.dueAt, before.dueAt); assert.equal(merged.stage, before.stage); assert.deepEqual(merged.reviews, before.reviews);
  assert.equal(merged.sources.length, 2); assert.equal(fresh.stage, 0); assert.equal(fresh.dueAt, t0 + 100); assert.deepEqual(fresh.reviews, []);
  const again = act(imported.state, { type: 'IMPORT_BACKUP', backup: share }, t0 + 200);
  assert.equal(again.state.words.length, 2); assert.equal(again.state.words.find(w => w.key === 'learn').sources.length, 2);
  assert.equal(again.state.words.find(w => w.key === 'learn').dueAt, before.dueAt);
  assert.deepEqual(again.state.settings, state.settings);
});
test('malformed shared wordbooks fail atomically and imported content keeps safe source and insight bounds', () => {
  const state = seed(), snapshot = JSON.stringify(state);
  assert.throws(() => act(state, { type: 'IMPORT_BACKUP', backup: { format: 'wordtrail-wordbook', version: 1, words: [{ text: 'valid' }, { text: '<script>' }] } }));
  assert.equal(JSON.stringify(state), snapshot);
  const result = act(state, { type: 'IMPORT_BACKUP', backup: { format: 'wordtrail-wordbook', version: 1, words: [{ text: 'learn', sources: [{ title: 'Unsafe source', url: 'javascript:alert(1)', context: '<img src=x onerror=alert(1)>' }], insights: { sources: [{ url: 'javascript:alert(1)' }] } }] } });
  const imported = result.state.words.find(w => w.key === 'learn');
  assert.equal(imported.sources[0].url, ''); assert.equal(imported.insights.sources[0].url, '');
});
test('extracts the complete selected sentence, including repeated word occurrences', () => {
  const full = 'We tried it yesterday. Today serendipity brought us together. Tomorrow is another day.';
  const offset = full.indexOf('serendipity');
  assert.equal(Capture.sentenceAt(full, offset, offset + 11), 'Today serendipity brought us together.');
  const repeated = 'The word appears here. The word appears again in another context!';
  const second = repeated.lastIndexOf('word');
  assert.equal(Capture.sentenceAt(repeated, second, second + 4), 'The word appears again in another context!');
});
test('background serializes concurrent captures, persists reloads and limits page access', async () => {
  let listener, saved = {};
  const api = { runtime: { id: 'test', getURL: p => 'chrome-extension://test/' + p,
    onMessage: { addListener(fn) { listener = fn; } }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
    storage: { local: { async get(k) { await new Promise(r => setTimeout(r, 2)); return { [k]: saved[k] && structuredClone(saved[k]) }; },
      async set(value) { await new Promise(r => setTimeout(r, 2)); Object.assign(saved, structuredClone(value)); } } },
    action: { async setBadgeText() {}, async setBadgeBackgroundColor() {}, async setTitle() {} },
    contextMenus: { onClicked: { addListener() {} } }, alarms: { onAlarm: { addListener() {} } }, permissions: {}, tabs: {} };
  const context = vm.createContext({ chrome: api, WordTrail: C, console, crypto: require('node:crypto').webcrypto });
  vm.runInContext(fs.readFileSync(require.resolve('../src/background.js'), 'utf8'), context);
  const invoke = (message, url = 'chrome-extension://test/app.html') => new Promise(resolve => listener({ channel: 'wordtrail', ...message }, { id: 'test', url }, resolve));
  const replies = await Promise.all(Array.from({ length: 15 }, (_, i) => invoke({ type: 'SAVE_WORD', text: ['hello', 'world', 'memory'][i % 3], source: { title: `source ${i}`, context: 'Hello world.' } })));
  assert.ok(replies.every(x => x.ok));
  const data = (await invoke({ type: 'GET_STATE' })).data;
  assert.equal(data.words.length, 3); assert.ok(data.words.every(w => w.sources.length === 5));
  const pageView = await invoke({ type: 'GET_STATE' }, 'https://example.org');
  assert.equal(pageView.data.words, undefined);
  assert.equal((await invoke({ type: 'DELETE_WORD', id: data.words[0].id }, 'https://example.org')).ok, false);
  const context2 = vm.createContext({ chrome: api, WordTrail: C, console, crypto: require('node:crypto').webcrypto });
  vm.runInContext(fs.readFileSync(require.resolve('../src/background.js'), 'utf8'), context2);
  assert.equal((await invoke({ type: 'GET_STATE' })).data.words.length, 3);
});
