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
test('missing example translations use the chosen service and survive saved insights',async()=>{
  const {engine,calls}=service((url,options)=>url.includes('dictionaryapi.dev')?response([{meanings:[{partOfSpeech:'noun',definitions:[{definition:'a useful concept',example:'Intelligence helps people solve problems.'}]}]}]):response([{translations:[{text:JSON.parse(options.body)[0].includes('helps')?'智力帮助人们解决问题。':'智力',to:'zh-Hans'}]}]));
  const result=await engine.lookup('intelligence',{onlineEnabled:true,provider:'edge'});
  const example=result.examples.find(x=>x.text==='Intelligence helps people solve problems.');assert.equal(example.translation,'智力帮助人们解决问题。');assert.equal(example.translationSource,'Microsoft Edge 机器翻译');
  assert.ok(calls.some(x=>x.options?.body==='["Intelligence helps people solve problems."]'));
  // Actual persistence uses the background's APPLY_INSIGHTS path.
  let state=Core.applyAction(Core.emptyState(),{type:'SAVE_WORD',text:'intelligence'}).state;
  state=Core.applyAction(state,{type:'APPLY_INSIGHTS',id:state.words[0].id,insights:result}).state;
  assert.equal(Insights.clean(state.words[0].insights).examples.find(x=>x.text===example.text).translation,example.translation);
});
test('expanded dictionary retains capitalized headwords, uncommon vocabulary and unfiltered phrases offline', async () => {
  const { engine, calls } = service(() => { throw new Error('No network is allowed'); });
  for (const [word, expected] of [['Chinese', /中国|中文/], ['English', /英语/], ['British', /英国/], ['photosynthesis', /光合作用/], ['mitochondrion', /线粒体/]]) {
    const entry = await engine.lookup(word); assert.match(entry.meaning, expected, word);
    assert.equal((await engine.lookup(word.toUpperCase())).meaning, entry.meaning);
  }
  const metadata = JSON.parse(await fs.readFile(path.join(dataRoot, 'data/dictionary/metadata.json')));
  assert.ok(metadata.entries > 700000); assert.equal(metadata.selection, 'all-readable-translated-entries-case-insensitive');
  assert.equal((await engine.lookup('qxzunknownword')).status, 'unavailable');
  assert.equal((await engine.lookup('éxampleword')).status, 'unavailable');
  assert.equal(calls.length, 0);
});
test('sentences retain case and punctuation, translate only selected text, and never call a headword API', async () => {
  const sentence = 'Although Chinese students may find this book difficult, they can understand its main ideas with practice.';
  const { engine, calls } = service((url, options) => {
    assert.ok(!url.includes('dictionaryapi.dev'));
    assert.deepEqual(JSON.parse(options.body), [sentence]);
    return response([{ translations: [{ text: '虽然中国学生可能觉得这本书很难，但通过练习，他们能理解其主要观点。', to: 'zh-Hans' }] }]);
  });
  const offline = await engine.lookup(sentence);
  assert.equal(offline.kind, 'sentence'); assert.equal(offline.needsOnline, true);
  assert.ok(offline.analysis.some(x => x.label.includes('让步'))); assert.ok(offline.analysis.some(x => x.label === '主句候选'));
  assert.equal(calls.length, 0); assert.ok(!offline.message.includes('本地词典未收录'));
  const online = await engine.lookup(sentence, { onlineEnabled: true, provider: 'edge' });
  assert.match(online.meaning, /中国学生/); assert.equal(online.kind, 'sentence'); assert.equal(online.needsOnline, false);
  assert.equal(calls.length, 1); assert.ok(online.analysis.length);
  const google = service(url => { assert.ok(!url.includes('dictionaryapi.dev')); assert.ok(url.includes(encodeURIComponent(sentence))); return response([[['测试整句译文', sentence]], null, 'en']); });
  assert.equal((await google.engine.lookup(sentence, { onlineEnabled: true, provider: 'google' })).meaning, '测试整句译文');
  assert.equal(google.calls.length, 1);
});
test('long selected passages survive backup with analysis and respect input and translation service limits', async () => {
  const sentence = 'The book that I bought yesterday is useful because it explains how people learn new languages.';
  const normalized = Core.normalizeTerm(sentence); assert.equal(normalized.text, sentence);
  assert.equal(Core.selectionKind(sentence), 'sentence');
  assert.throws(() => Core.normalizeTerm('word '.repeat(301)));
  assert.throws(() => Core.normalizeTerm('a '.repeat(10) + 'x'.repeat(2000)));
  const offline = await service(() => { throw new Error('offline'); }).engine.lookup(sentence);
  let state = Core.applyAction(Core.emptyState(), { type: 'SAVE_WORD', text: sentence, source: { title: 'Book', context: sentence } }).state;
  state = Core.applyAction(state, { type: 'APPLY_INSIGHTS', id: state.words[0].id, insights: offline }).state;
  const restored = Core.applyAction(Core.emptyState(), { type: 'IMPORT_BACKUP', backup: { format: 'wordtrail-backup', version: 1, data: state } }).state;
  assert.equal(restored.words[0].text, sentence); assert.deepEqual(restored.words[0].insights.analysis, offline.analysis);
  const { engine, calls } = service(() => { throw new Error('Oversized MyMemory input must not be sent'); });
  const long = await engine.lookup('This sentence contains many familiar words. '.repeat(15), { onlineEnabled: true, provider: 'mymemory' });
  assert.match(long.message, /500 字节/); assert.equal(calls.length, 0);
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
