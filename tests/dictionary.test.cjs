const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const Insights = require('../src/shared/insights.js');
const Core = require('../src/shared/core.js');
const Dictionary = require('../src/shared/dictionary.js');
const dataRoot = path.join(__dirname, '../src');
const response = (value, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
const local = async url => response(JSON.parse(await fs.readFile(path.join(dataRoot, url), 'utf8')));
function service(network) {
  const calls = [];
  const engine = Dictionary.create({ fetcher: async (url, options) => {
    if (!url.startsWith('https:')) return local(url);
    calls.push({ url, options }); return network(url, options);
  } });
  return { engine, calls };
}
test('offline lookup provides Chinese, POS, real forms, examples, related phrases and source licenses without network', async () => {
  const { engine, calls } = service(() => { throw new Error('No network is allowed'); });
  const learn = await engine.lookup('learn');
  assert.match(learn.meaning, /学习/); assert.ok(learn.meanings.some(m => /动词/.test(m.partOfSpeech)));
  assert.ok(learn.forms.some(f => f.label === '过去式' && f.text.includes('learnt')));
  assert.ok(learn.examples.length); assert.ok(learn.phrases.some(p => p.text.includes('learn')));
  const went = await engine.lookup('went'); assert.equal(went.lemma, 'go'); assert.ok(went.forms.some(f => f.text === 'gone'));
  const resilience = await engine.lookup('resilience'); assert.ok(resilience.examples[0].source); assert.ok(resilience.phrases.length);
  const phrase = await engine.lookup('look up'); assert.ok(phrase.meaning);
  assert.equal(calls.length, 0);
});
test('Microsoft free service uses the observed Edge format without credentials or any document context', async () => {
  const { engine, calls } = service((url, options) => {
    if (url.includes('dictionaryapi.dev')) return response({ title: 'No Definitions Found' }, 404);
    assert.match(url, /^https:\/\/edge\.microsoft\.com\/translate\/translatetext\?/);
    assert.deepEqual(JSON.parse(options.body), ['resilience']);
    assert.equal(options.headers.Authorization, undefined); assert.equal(options.headers['Ocp-Apim-Subscription-Key'], undefined);
    assert.equal(options.credentials, 'omit');
    return response([{ translations: [{ text: '韧性', to: 'zh-Hans' }] }]);
  });
  const result = await engine.lookup('resilience', { onlineEnabled: true, provider: 'edge' });
  assert.equal(result.meaning, '韧性'); assert.ok(result.sources.some(s => s.name === 'Microsoft Edge 机器翻译'));
  assert.equal(calls.length, 2);
});
test('Google handles translated segments, encodes a phrase and never reuses another provider cache', async () => {
  const { engine, calls } = service(url => url.includes('dictionaryapi.dev') ? response(null, 404) : response([[['放弃', 'give up', null, null, 10]], null, 'en']));
  const result = await engine.lookup('give up', { onlineEnabled: true, provider: 'google' });
  assert.equal(result.meaning, '放弃'); assert.ok(calls.some(c => c.url.includes('q=give%20up')));
  assert.ok(result.sources.some(s => s.name === 'Google 机器翻译'));
  const before = calls.length; await engine.lookup('give up', { onlineEnabled: true, provider: 'google' }); assert.equal(calls.length, before);
  await engine.lookup('give up', { onlineEnabled: true, provider: 'edge' }); assert.ok(calls.length > before);
});
test('Azure key is sent only to the official endpoint and never returned in learner data', async () => {
  const key = 'example-secret-do-not-export';
  const { engine } = service((url, options) => {
    if (url.includes('dictionaryapi.dev')) return response(null, 404);
    assert.match(url, /^https:\/\/api\.cognitive\.microsofttranslator\.com\/translate\?/);
    assert.equal(options.headers['Ocp-Apim-Subscription-Key'], key);
    assert.equal(options.headers['Ocp-Apim-Subscription-Region'], 'eastasia');
    assert.deepEqual(JSON.parse(options.body), [{ Text: 'serendipity' }]);
    return response([{ translations: [{ text: '机缘巧合', to: 'zh-Hans' }] }]);
  });
  const result = await engine.lookup('serendipity', { onlineEnabled: true, provider: 'microsoft', key, region: 'eastasia' });
  assert.equal(result.meaning, '机缘巧合'); assert.ok(!JSON.stringify(result).includes(key));
});
test('rate limits, bad network responses and missing terms retain local data and allow retry', async () => {
  let failing = true;
  const { engine, calls } = service(url => {
    if (url.includes('dictionaryapi.dev')) return response(null, 404);
    return failing ? response({}, 429) : response([[['新词', 'newword']], null, 'en']);
  });
  const first = await engine.lookup('learn', { onlineEnabled: true, provider: 'google' });
  assert.match(first.meaning, /学习/); assert.match(first.message, /额度/);
  const unknown = await engine.lookup('zzunknownword', { onlineEnabled: true, provider: 'google' }); assert.equal(unknown.status, 'unavailable');
  failing = false;
  const retried = await engine.lookup('zzunknownword', { onlineEnabled: true, provider: 'google' }); assert.equal(retried.meaning, '新词');
  assert.ok(calls.length >= 6);
});
test('dictionary updates preserve manual corrections, review dates and every field through JSON restore', () => {
  const time = Date.now(), apply = (s, action) => Core.applyAction(s, action, time, () => 'word-1').state;
  let state = apply(Core.emptyState(), { type: 'SAVE_WORD', text: 'learn', meaning: '自己的理解' });
  const original = state.words[0];
  const insights = { lemma: 'learn', meaning: '学习', forms: [{ label: '过去式', text: 'learned' }], examples: [{ text: 'We learn every day.', source: 'Test source' }], phrases: [{ text: 'learn from', meaning: '向……学习' }], meanings: [{ partOfSpeech: 'verb' }], fetchedAt: time };
  state = apply(state, { type: 'APPLY_INSIGHTS', id: original.id, insights });
  assert.equal(state.words[0].meaning, '自己的理解'); assert.equal(state.words[0].dueAt, original.dueAt);
  assert.equal(state.words[0].insights.forms[0].text, 'learned');
  const backup = { format: 'wordtrail-backup', version: 1, data: state };
  const restored = apply(Core.emptyState(), { type: 'IMPORT_BACKUP', backup });
  assert.deepEqual(restored.words[0].insights, state.words[0].insights);
  assert.equal(restored.words[0].meaningSource, 'manual');
  state = apply(state, { type: 'DELETE_WORD', id: original.id });
  state = apply(state, { type: 'APPLY_INSIGHTS', id: original.id, insights }); assert.equal(state.words.length, 0);
});
test('old backups remain compatible, automatic meaning can refresh, and malformed data is bounded', () => {
  let state = Core.applyAction(Core.emptyState(), { type: 'SAVE_WORD', text: 'learn' }).state;
  state = Core.applyAction(state, { type: 'APPLY_INSIGHTS', id: state.words[0].id, insights: { meaning: '学习' } }).state;
  assert.equal(state.words[0].meaning, '学习'); assert.equal(state.words[0].meaningSource, 'auto');
  const old = { ...state.words[0] }; delete old.insights; delete old.meaningSource;
  const backup = { format: 'wordtrail-backup', version: 1, data: { settings: state.settings, words: [old] } };
  const restored = Core.applyAction(Core.emptyState(), { type: 'IMPORT_BACKUP', backup }).state;
  assert.equal(restored.words[0].insights, null); assert.equal(restored.words[0].meaningSource, 'manual');
  const cleaned = Insights.clean({ sources: [{ name: 'Bad link', url: 'javascript:alert(1)' }], examples: Array.from({ length: 1000 }, () => ({ text: 'x'.repeat(5000) })) });
  assert.equal(cleaned.sources[0].url, ''); assert.equal(cleaned.examples.length, 6); assert.equal(cleaned.examples[0].text.length, 1500);
});
