(function (root) {
  "use strict";
  const text = (v, max = 1000) => String(v ?? "").trim().slice(0, max);
  const list = (v, max, fn) => Array.isArray(v) ? v.slice(0, max).filter(x => x && typeof x === "object").map(fn) : [];
  const url = v => { try { const u = new URL(v); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } };
  const POS = { n: "名词", noun: "名词", v: "动词", verb: "动词", vt: "及物动词", vi: "不及物动词", adj: "形容词", a: "形容词", adjective: "形容词", s: "形容词", adv: "副词", adverb: "副词", prep: "介词", preposition: "介词", pron: "代词", pronoun: "代词", conj: "连词", conjunction: "连词", det: "限定词", determiner: "限定词", int: "感叹词", interjection: "感叹词", num: "数词", numeral: "数词", art: "冠词", aux: "助动词" };
  function partOfSpeech(value) { const key = text(value, 40).toLowerCase().replace(/\.$/, ""); return POS[key] || text(value, 40); }
  function clean(value) {
    if (!value || typeof value !== "object") return null;
    return {
      lemma: text(value.lemma, 80), phonetic: text(value.phonetic, 150),
      meaning: text(value.meaning, 1000),
      meanings: list(value.meanings, 12, m => ({ partOfSpeech: partOfSpeech(m.partOfSpeech), meaning: text(m.meaning), definition: text(m.definition) })),
      forms: list(value.forms, 12, f => ({ label: text(f.label, 40), text: text(f.text, 100) })).filter(f => f.text),
      examples: list(value.examples, 6, x => ({ text: text(x.text, 1500), translation: text(x.translation, 1500), source: text(x.source, 100), url: url(x.url), license: text(x.license, 80), licenseUrl: url(x.licenseUrl) })).filter(x => x.text),
      phrases: list(value.phrases, 10, p => ({ text: text(p.text, 150), meaning: text(p.meaning, 500) })).filter(p => p.text),
      synonyms: Array.isArray(value.synonyms) ? [...new Set(value.synonyms.map(s => text(s, 80)).filter(Boolean))].slice(0, 10) : [],
      sources: list(value.sources, 6, s => ({ name: text(s.name, 100), url: url(s.url), license: text(s.license, 80), licenseUrl: url(s.licenseUrl) })),
      status: ["ready", "partial", "unavailable"].includes(value.status) ? value.status : "partial",
      message: text(value.message, 300), fetchedAt: Number.isFinite(value.fetchedAt) ? value.fetchedAt : 0
    };
  }
  function merge(base, extra) {
    base = clean(base) || clean({}); extra = clean(extra) || clean({});
    const unique = (a, b, key, max) => { const seen = new Set(); return [...b, ...a].filter(x => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max); };
    const result = { ...base, lemma: extra.lemma || base.lemma, phonetic: extra.phonetic || base.phonetic, meaning: extra.meaning || base.meaning,
      meanings: unique(base.meanings, extra.meanings, m => JSON.stringify(m), 12),
      forms: extra.forms.length ? extra.forms : base.forms,
      examples: unique(base.examples, extra.examples, x => x.text.toLowerCase(), 6),
      phrases: unique(base.phrases, extra.phrases, x => x.text.toLowerCase(), 10),
      synonyms: [...new Set([...base.synonyms, ...extra.synonyms])].slice(0, 10),
      sources: unique(base.sources, extra.sources, s => s.url || s.name, 6),
      fetchedAt: Math.max(base.fetchedAt, extra.fetchedAt), message: extra.message || base.message };
    result.status = result.meaning ? "ready" : result.meanings.length ? "partial" : "unavailable";
    return result;
  }
  root.WordTrailInsights = { clean, merge, partOfSpeech };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailInsights;
})(globalThis);
