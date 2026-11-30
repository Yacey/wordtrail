import { escapeHtml as e } from "./client.mjs";

export function learningHtml(value, { compact = false, hideMeaning = false } = {}) {
  const d = globalThis.WordTrailInsights.clean(value);
  if (!d) return '<div class="learning-empty">收藏后会自动补全释义、词性和词形。也可点击「补全学习线索」。</div>';
  const meaning = d.meaning ? `<div class="learning-meaning">${e(d.meaning)}</div>` : '<p class="learning-empty">暂未查到中文释义，可开启在线补充后重试。</p>';
  const parts = [...new Set(d.meanings.map(m => m.partOfSpeech).filter(Boolean))];
  const meta = `<div class="learning-meta">${d.phonetic ? `<span class="phonetic">/${e(d.phonetic.replace(/^\/+|\/+$/g, ""))}/</span>` : ""}${parts.map(p => `<span class="pos-tag">${e(p)}</span>`).join("")}</div>`;
  const forms = d.forms.length ? `<section class="learning-section"><h3>词形变化</h3><div class="word-forms">${d.forms.map(f => `<span><small>${e(f.label)}</small>${e(f.text)}</span>`).join("")}</div></section>` : "";
  const examples = d.examples.length ? `<section class="learning-section"><h3>例句与用法</h3>${d.examples.slice(0, compact ? 2 : 4).map(x => `<div class="learning-example"><p>${e(x.text)}</p>${x.translation ? `<small>${e(x.translation)}</small>` : ""}<span class="example-source">${e(x.source)}</span></div>`).join("")}</section>` : '<p class="learning-empty">词典暂未提供例句；你收藏的原句会保存在下方出处中。</p>';
  const phrases = d.phrases.length ? `<section class="learning-section"><h3>相关词组</h3><div class="learning-phrases">${d.phrases.slice(0, compact ? 4 : 8).map(p => `<div><b>${e(p.text)}</b><span>${e(p.meaning)}</span></div>`).join("")}</div></section>` : "";
  const definitions = !compact && d.meanings.some(m => m.definition) ? `<details class="english-definitions"><summary>看看英语释义</summary>${d.meanings.filter(m => m.definition).slice(0, 5).map(m => `<p><span class="pos-tag">${e(m.partOfSpeech)}</span> ${e(m.definition)}</p>`).join("")}</details>` : "";
  const synonyms = !compact && d.synonyms.length ? `<div class="learning-synonyms"><small>近义线索</small> ${d.synonyms.map(e).join(" · ")}</div>` : "";
  const sources = `<div class="learning-sources">${d.sources.map(s => `<span>${s.url ? `<a href="${e(s.url)}" target="_blank" rel="noopener noreferrer">${e(s.name)} ↗</a>` : e(s.name)}${s.license && s.licenseUrl ? ` · <a href="${e(s.licenseUrl)}" target="_blank" rel="noopener noreferrer">${e(s.license)}</a>` : ""}</span>`).join("")}</div>`;
  return `<div class="learning-content">${meta}${hideMeaning ? "" : meaning}${d.lemma ? `<small class="lemma-label">词典原形 · ${e(d.lemma)}</small>` : ""}${forms}${examples}${phrases}${definitions}${synonyms}${sources}${d.message ? `<p class="learning-notice">${e(d.message)}</p>` : ""}</div>`;
}
