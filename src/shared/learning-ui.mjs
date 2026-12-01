import { escapeHtml as e } from "./client.mjs";
const Insights = globalThis.WordTrailInsights;

export function dictionaryLinksHtml(term) {
  return `<div class="dictionary-links" aria-label="四家官方词典查阅入口">${Insights.dictionaryLinks(term).map(d => `<a href="${e(d.url)}" title="${e(d.fullName)} 官方网站" target="_blank" rel="noopener noreferrer">${e(d.name)} ↗</a>`).join("")}</div>`;
}

export function learningHtml(value, { compact = false, hideMeaning = false } = {}) {
  const d = globalThis.WordTrailInsights.clean(value);
  if (!d) return '<div class="learning-empty">收藏后会自动补全释义、词性和词形。也可点击「补全学习线索」。</div>';
  const meaning = d.meaning ? `<div class="learning-meaning">${e(d.meaning)}</div>` : '<p class="learning-empty">暂未查到中文释义，可开启在线补充后重试。</p>';
  if (d.kind === "sentence") {
    return `<div class="learning-content sentence-learning">${hideMeaning ? "" : d.meaning ? meaning : '<p class="learning-empty">整句翻译需要开启在线翻译；可先查看下方阅读线索。</p>'}${d.syntax ? globalThis.WordTrailSyntaxUI.html(d.syntax) : `<section class="learning-section"><h3>简要句子分析</h3><dl class="sentence-analysis">${d.analysis.map(x => `<div><dt>${e(x.label)}</dt><dd>${e(x.text)}</dd></div>`).join("")}</dl><small>本地规则提供阅读线索，复杂嵌套与歧义需结合语境判断。</small></section>`}${d.message ? `<p class="learning-notice">${e(d.message)}</p>` : ""}<div class="learning-sources">${d.sources.map(s => `<span>${s.url ? `<a href="${e(s.url)}" target="_blank" rel="noopener noreferrer">${e(s.name)} ↗</a>` : e(s.name)}</span>`).join("")}</div></div>`;
  }
  const parts = [...new Set(d.meanings.map(m => Insights.partOfSpeechLabel(m.partOfSpeech)).filter(Boolean))];
  const meta = `<div class="learning-meta">${d.phonetic ? `<span class="phonetic">${e(Insights.phoneticLabel(d.phonetic))}</span>` : ""}${parts.map(p => `<span class="pos-tag">${e(p)}</span>`).join("")}</div>`;
  const tags = d.tags.length ? `<div class="vocabulary-tags" title="ECDICT 参考词表标注；不等同于当年官方完整考试范围">${d.tags.map(t => `<span data-vocabulary-tag="${e(t.code)}">${e(t.label)}</span>`).join("")}<small>参考词表 · ECDICT</small></div>` : "";
  const forms = d.forms.length ? `<section class="learning-section"><h3>词形变化</h3><div class="word-forms">${d.lemma ? `<span><small>原形</small>${e(d.lemma)}</span>` : ""}${d.forms.map(f => `<span><small>${e(f.label === "现在分词" ? "现在分词 / 动名词" : f.label)}</small>${e(f.text)}</span>`).join("")}</div></section>` : "";
  const patterns = Insights.verbPatterns(d);
  const grammar = patterns.length && !compact ? `<details class="verb-patterns"><summary>举一反三 · 动词形式怎么用</summary><dl>${patterns.map(p => `<div><dt>${e(p.label)}</dt><dd>${e(p.text)}</dd></div>`).join("")}</dl><small>结构提示须结合词义、语态和实际语境使用。</small></details>` : "";
  const examples = d.examples.length ? `<section class="learning-section"><h3>例句与译文</h3>${d.examples.slice(0, compact ? 2 : 4).map(x => `<div class="learning-example"><p>${e(x.text)}</p>${x.translation ? `<small>${e(x.translation)}</small>` : '<small>此例句暂无译文，开启在线补充后可获取。</small>'}<span class="example-source">${e(x.source)}</span></div>`).join("")}</section>` : '<p class="learning-empty">词典暂未提供例句；你收藏的原句会保存在下方出处中。</p>';
  const phrases = d.phrases.length ? `<section class="learning-section"><h3>相关词组</h3><div class="learning-phrases">${d.phrases.slice(0, compact ? 4 : 8).map(p => `<div><b>${e(p.text)}</b><span>${e(p.meaning)}</span></div>`).join("")}</div></section>` : "";
  const definitions = !compact && d.meanings.some(m => m.definition) ? `<details class="english-definitions"><summary>看看英语释义</summary>${d.meanings.filter(m => m.definition).slice(0, 5).map(m => `<p><span class="pos-tag">${e(Insights.partOfSpeechLabel(m.partOfSpeech))}</span> ${e(m.definition)}</p>`).join("")}</details>` : "";
  const synonyms = !compact && d.synonyms.length ? `<div class="learning-synonyms"><small>近义线索</small> ${d.synonyms.map(e).join(" · ")}</div>` : "";
  const sources = `<div class="learning-sources">${d.sources.map(s => `<span>${s.url ? `<a href="${e(s.url)}" target="_blank" rel="noopener noreferrer">${e(s.name)} ↗</a>` : e(s.name)}${s.license && s.licenseUrl ? ` · <a href="${e(s.licenseUrl)}" target="_blank" rel="noopener noreferrer">${e(s.license)}</a>` : ""}</span>`).join("")}</div>`;
  return `<div class="learning-content">${meta}${tags}${hideMeaning ? "" : meaning}${d.lemma ? `<small class="lemma-label">词典原形 · ${e(d.lemma)}</small>` : ""}${forms}${grammar}${examples}${phrases}${definitions}${synonyms}<section class="official-dictionaries"><h3>查阅官方词典</h3>${dictionaryLinksHtml(d.lemma)}<small>在对应官方网站查看词条，自动释义来源见下方。</small></section>${sources}${d.message ? `<p class="learning-notice">${e(d.message)}</p>` : ""}</div>`;
}
