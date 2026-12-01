const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const Insights = require('../src/shared/insights.js');
const Core = require('../src/shared/core.js');
const Capture = require('../src/shared/capture.js');
const Dictionary = require('../src/shared/dictionary.js');
const engine = Dictionary.create({ fetcher: async url => ({ ok: true, json: async () => JSON.parse(await fs.readFile(path.join(__dirname, '../src', url), 'utf8')) }) });

test('pronunciation delimiters and POS abbreviations are consistent for raw and previously stored values', () => {
  for (const phonetic of ['pleɪ', '/pleɪ/', '|pleɪ|', '[pleɪ]', ' /pleɪ/ ']) assert.equal(Insights.phoneticLabel(phonetic), '/pleɪ/');
  assert.equal(Insights.phoneticLabel(''), ''); assert.equal(Insights.phoneticLabel('||'), '');
  for (const [input, expected] of [['adjective', 'adj. 形容词'], ['a.', 'adj. 形容词'], ['形容词', 'adj. 形容词'], ['verb', 'v. 动词'], ['vt.', 'vt. 及物动词'], ['noun', 'n. 名词'], ['adverb', 'adv. 副词']]) assert.equal(Insights.partOfSpeechLabel(input), expected);
});
test('play shows complete supplied forms and useful structures without inventing inflections', async () => {
  const play = await engine.lookup('play');
  const forms = Object.fromEntries(play.forms.map(f => [f.label, f.text]));
  assert.equal(forms['过去式'], 'played'); assert.equal(forms['过去分词'], 'played'); assert.equal(forms['现在分词'], 'playing'); assert.equal(forms['第三人称单数'], 'plays');
  const patterns = Insights.verbPatterns(play);
  assert.ok(patterns.some(p => p.text === 'have / has / had + played'));
  assert.ok(patterns.some(p => p.text === 'be + playing'));
  assert.equal(Insights.verbPatterns({ meanings: [{ partOfSpeech: 'adjective' }], forms: play.forms }).length, 0);
});
test('known exam labels follow inflected lemmas, survive backup, and never imply exclusion when absent', async () => {
  const ability = await engine.lookup('ability'), abilities = await engine.lookup('abilities');
  assert.ok(ability.tags.some(t => t.code === 'ky' && t.label === '考研'));
  assert.ok(abilities.tags.some(t => t.code === 'ky')); assert.equal(abilities.lemma, 'ability');
  const resilience = await engine.lookup('resilience'); assert.ok(resilience.tags.some(t => t.code === 'ielts'));
  assert.equal(Insights.clean({}).tags.length, 0);
  assert.deepEqual(Insights.cleanTags([{ code: 'fake' }, 'ky']).map(t => t.code), ['ky']);
  let state = Core.applyAction(Core.emptyState(), { type: 'SAVE_WORD', text: 'abilities' }).state;
  state = Core.applyAction(state, { type: 'APPLY_INSIGHTS', id: state.words[0].id, insights: abilities }).state;
  const backup = { format: 'wordtrail-backup', version: 1, data: state };
  const restored = Core.applyAction(Core.emptyState(), { type: 'IMPORT_BACKUP', backup }).state;
  assert.deepEqual(restored.words[0].insights.tags, abilities.tags);
});
test('four dictionary references use official domains and encode lookup text', () => {
  const references = Insights.dictionaryLinks('look up'); assert.equal(references.length, 4);
  assert.deepEqual(references.map(r => new URL(r.url).hostname), ['www.oxfordlearnersdictionaries.com', 'dictionary.cambridge.org', 'www.collinsdictionary.com', 'www.merriam-webster.com']);
  assert.ok(references.every(r => r.url.includes('look%20up')));
  assert.ok(Insights.dictionaryLinks('<script>').every(r => !r.url.includes('<script>')));
});
test('hover word boundaries handle punctuation, contractions and Latin accents', () => {
  assert.deepEqual(Capture.wordAt('We play, every day.', 5), { text: 'play', start: 3, end: 7 });
  assert.equal(Capture.wordAt("I can't go.", 4).text, "can't");
  assert.equal(Capture.wordAt('a naïve idea', 5).text, 'naïve');
  assert.equal(Capture.wordAt('中文', 1), null); assert.equal(Capture.wordAt('word', -1), null);
  assert.equal(Core.validateSettings({}).hoverMode, 'alt'); assert.equal(Core.validateSettings({ hoverMode: 'off' }).hoverMode, 'off');
});
