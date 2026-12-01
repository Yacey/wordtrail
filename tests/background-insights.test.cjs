const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const Insights = require('../src/shared/insights.js');
const Core = require('../src/shared/core.js');
const Dictionary = require('../src/shared/dictionary.js');

test('background automatically enriches saves, protects service keys, and keeps concurrent learner actions independent', async () => {
  let listener, store = {}, networkCalls = 0, allowOnline = true, releaseNetwork;
  const blocked = new Promise(resolve => { releaseNetwork = resolve; });
  const dictionary = Dictionary.create({ fetcher: async (url, options) => {
    if (!url.startsWith('https:')) return { ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(__dirname, '../src', url), 'utf8')) };
    networkCalls++;
    if (url.includes('dictionaryapi')) return { ok: false, status: 404 };
    await blocked;
    return { ok: true, json: async () => [{ translations: [{ text: '自动中文', to: 'zh-Hans' }] }] };
  } });
  const api = { runtime: { id: 'test', getURL: p => 'chrome-extension://test/' + p, onMessage: { addListener(fn) { listener = fn; } }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
    storage: { local: { async get(key) { return { [key]: store[key] && structuredClone(store[key]) }; }, async set(value) { Object.assign(store, structuredClone(value)); } } },
    action: { async setBadgeText() {}, async setBadgeBackgroundColor() {}, async setTitle() {} },
    contextMenus: { onClicked: { addListener() {} } }, alarms: { onAlarm: { addListener() {} } },
    permissions: { async contains() { return allowOnline; } }, tabs: {} };
  const context = vm.createContext({ chrome: api, WordTrail: Core, WordTrailInsights: Insights,
    WordTrailDictionary: { ...Dictionary, create: () => dictionary }, console, crypto: require('node:crypto').webcrypto });
  vm.runInContext(fs.readFileSync(require.resolve('../src/background.js'), 'utf8'), context);
  const invoke = (message, url = 'chrome-extension://test/app.html') => new Promise(resolve => listener({ channel: 'wordtrail', ...message }, { id: 'test', url }, resolve));
  const save = await invoke({ type: 'SAVE_WORD', text: 'learn' }, 'https://example.org');
  assert.equal(save.ok, true); assert.match(save.data.word.meaning, /学习/); assert.ok(save.data.word.insights.forms.length);
  const originalDue = save.data.word.dueAt;
  assert.equal((await invoke({ type: 'SET_LOOKUP_CONFIG', config: { onlineEnabled: true, provider: 'microsoft', key: 'test-secret', region: 'eastasia' } })).ok, true);
  const publicConfig = (await invoke({ type: 'GET_LOOKUP_CONFIG' })).data;
  assert.equal(publicConfig.keyConfigured, true); assert.ok(!JSON.stringify(publicConfig).includes('test-secret'));
  const exportedState = await invoke({ type: 'GET_STATE' }); assert.ok(!JSON.stringify(exportedState).includes('test-secret'));
  assert.equal((await invoke({ type: 'GET_LOOKUP_CONFIG' }, 'https://example.org')).ok, false);
  assert.equal((await invoke({ type: 'APPLY_INSIGHTS', id: save.data.word.id, insights: { meaning: 'fake' } })).ok, false);
  const inProgress = invoke({ type: 'ENRICH_WORD', id: save.data.word.id });
  await new Promise(resolve => setTimeout(resolve, 15));
  const changed = await invoke({ type: 'UPDATE_WORD', id: save.data.word.id, expectedVersion: save.data.word.version, meaning: '我自己的理解', note: '保留笔记' });
  assert.equal(changed.ok, true);
  releaseNetwork(); await inProgress;
  let state = (await invoke({ type: 'GET_STATE' })).data;
  assert.equal(state.words[0].meaning, '我自己的理解'); assert.equal(state.words[0].note, '保留笔记'); assert.equal(state.words[0].dueAt, originalDue);
  const before = networkCalls;
  allowOnline = false;
  await invoke({ type: 'LOOKUP_TERM', text: 'resilience' }); assert.equal(networkCalls, before);
  assert.equal((await invoke({ type: 'GET_LOOKUP_CONFIG' })).data.onlineEnabled, false);
  assert.equal((await invoke({ type: 'SET_LOOKUP_CONFIG', config: { onlineEnabled: false, provider: 'microsoft', clearKey: true } })).ok, true);
  assert.equal((await invoke({ type: 'GET_LOOKUP_CONFIG' })).data.keyConfigured, false);
});
