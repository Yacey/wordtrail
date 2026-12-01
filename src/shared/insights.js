(function (root) {
  "use strict";
  const text = (v, max = 1000) => String(v ?? "").trim().slice(0, max);
  const list = (v, max, fn) => Array.isArray(v) ? v.slice(0, max).filter(x => x && typeof x === "object").map(fn) : [];
  const url = v => { try { const u = new URL(v); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } };
  const POS = { n: "名词", noun: "名词", v: "动词", verb: "动词", vt: "及物动词", vi: "不及物动词", adj: "形容词", a: "形容词", adjective: "形容词", s: "形容词", adv: "副词", adverb: "副词", prep: "介词", preposition: "介词", pron: "代词", pronoun: "代词", conj: "连词", conjunction: "连词", det: "限定词", determiner: "限定词", int: "感叹词", interjection: "感叹词", num: "数词", numeral: "数词", art: "冠词", aux: "助动词" };
  const POS_CODES = { 名词: "n.", 动词: "v.", 及物动词: "vt.", 不及物动词: "vi.", 形容词: "adj.", 副词: "adv.", 介词: "prep.", 代词: "pron.", 连词: "conj.", 限定词: "det.", 感叹词: "interj.", 数词: "num.", 冠词: "art.", 助动词: "aux." };
  const TAGS = { ky: "考研", ielts: "雅思", toefl: "托福", cet4: "四级", cet6: "六级", gre: "GRE", gk: "高考", zk: "中考" };
  function partOfSpeech(value) { const key = text(value, 40).toLowerCase().replace(/\.$/, ""); return key === "interj" ? "感叹词" : POS[key] || text(value, 40); }
  function partOfSpeechLabel(value) { const label = partOfSpeech(value); return POS_CODES[label] ? `${POS_CODES[label]} ${label}` : label; }
  function phoneticLabel(value) {
    const phonetic = text(value, 150).replace(/^[\s/|｜\[\]［］]+|[\s/|｜\[\]［］]+$/g, "");
    return phonetic ? `/${phonetic}/` : "";
  }
  function cleanTags(value) {
    if (!Array.isArray(value)) return [];
    const codes = [...new Set(value.map(t => typeof t === "string" ? t : t?.code).filter(code => Object.hasOwn(TAGS, code)))];
    const priority = Object.keys(TAGS);
    return codes.sort((a, b) => priority.indexOf(a) - priority.indexOf(b)).map(code => ({ code, label: TAGS[code], source: "ECDICT 参考词表" }));
  }
  function dictionaryLinks(value) {
    const term = encodeURIComponent(text(value, 80));
    return [
      { name: "牛津", fullName: "Oxford Learner's Dictionaries", url: `https://www.oxfordlearnersdictionaries.com/search/english/direct/?q=${term}` },
      { name: "剑桥", fullName: "Cambridge Dictionary", url: `https://dictionary.cambridge.org/dictionary/english/${term}` },
      { name: "柯林斯", fullName: "Collins Dictionary", url: `https://www.collinsdictionary.com/dictionary/english/${term}` },
      { name: "韦氏", fullName: "Merriam-Webster", url: `https://www.merriam-webster.com/dictionary/${term}` }
    ];
  }
  function verbPatterns(value) {
    if (!value?.meanings?.some(m => /^(v\.|vt\.|vi\.)/.test(partOfSpeechLabel(m.partOfSpeech)))) return [];
    const find = label => value.forms?.find(f => f.label === label)?.text;
    const patterns = [];
    const participle = find("现在分词"), past = find("过去式"), perfect = find("过去分词"), third = find("第三人称单数");
    if (third) patterns.push({ label: "第三人称单数", text: `he / she / it + ${third}` });
    if (past) patterns.push({ label: "一般过去时", text: past });
    if (participle) patterns.push({ label: "进行时", text: `be + ${participle}` }, { label: "动名词形式", text: participle });
    if (perfect) patterns.push({ label: "完成时", text: `have / has / had + ${perfect}` });
    if (perfect && value.meanings.some(m => partOfSpeech(m.partOfSpeech) === "及物动词")) patterns.push({ label: "被动结构", text: `be + ${perfect}` });
    return patterns;
  }
  function analyzeSentence(value) {
    const input = text(value, 2000), result = [];
    const add = (label, content) => { if (content) result.push({ label, text: content }); };
    const relations = { "even though": "让步", although: "让步", though: "让步", because: "原因", unless: "条件", if: "条件", "even if": "让步条件", when: "时间", while: "时间或对比", after: "时间", before: "时间", once: "时间或条件", since: "时间或原因", whereas: "对比", "so that": "目的或结果" };
    let main = input;
    const leading = input.match(/^(even though|even if|although|though|because|unless|if|when|while|after|before|once|since)\b([^,;]+)[,;]\s*(.+)$/i);
    if (leading) { add(`${relations[leading[1].toLowerCase()]}从句线索`, leading[1] + leading[2]); main = leading[3]; }
    const inserted = main.match(/,\s*((?:which|who|whom|whose)\b[^,]+),/i);
    if (inserted) { add("插入的定语从句线索", inserted[1]); main = main.replace(inserted[0], " "); }
    const trailing = main.match(/\s+(because|even though|although|though|unless|if|whereas|so that)\s+(.+)/i);
    if (trailing) { add(`${relations[trailing[1].toLowerCase()]}从句线索`, trailing[1] + " " + trailing[2]); main = main.slice(0, trailing.index); }
    if (leading || inserted || trailing) add("主句候选", main.trim());
    const connectors = [...new Set((input.match(/\b(?:that|which|who|whom|whose|where|whether)\b/gi) || []).map(x => x.toLowerCase()))];
    if (connectors.length) add("连接词提示", `${connectors.join(" / ")} 可能连接修饰或补充说明；that 也可引导宾语、同位语从句，需结合前后词义判断。`);
    const participle = "(?:[a-z]+ed|known|given|seen|taken|made|written|shown|built|found|told|done|sent|kept|read|brought|left|put|set)";
    const passive = input.match(new RegExp(`\\b(?:am|is|are|was|were|be|been|being)\\s+(?:not\\s+)?(?:[a-z]+ly\\s+)?${participle}\\b`, "i"));
    if (passive) add("可能的被动结构", `${passive[0]}：be + 过去分词，关注动作的承受者；分词也可能表示状态。`);
    const perfect = input.match(new RegExp(`\\b(?:have|has|had)\\s+(?:not\\s+)?(?:been\\s+)?${participle}\\b`, "i"));
    if (perfect) add("完成时线索", `${perfect[0]}：have / has / had + 过去分词，结合时间状语理解。`);
    const modal = input.match(/\b(?:can|could|may|might|must|should|would|will)\s+(?:not\s+)?[a-z]+\b/i);
    if (modal) add("情态结构", `${modal[0]}：注意能力、可能性、建议或义务等语气。`);
    if (!result.length) add("阅读顺序", "先找主语与谓语，再看宾语或补语；介词短语、插入语等修饰成分可以稍后读。本段未识别出可靠的从句边界。");
    return result.slice(0, 8);
  }
  function cleanSyntax(value) {
    if (!value || !["local", "textrazor", "stanza"].includes(value.provider)) return null;
    const input = text(value.text, 2000), tokens = Array.isArray(value.tokens) ? value.tokens.slice(0, 600) : [];
    if (!input || (value.provider !== "local" && !tokens.length)) return null;
    if (tokens.some(t => !t || !Number.isInteger(t.start) || !Number.isInteger(t.end) || t.start < 0 || t.end <= t.start || t.end > input.length ||
      !Number.isInteger(t.head) || t.head < -1 || t.head >= tokens.length)) return null;
    return { provider: value.provider, text: input, model: text(value.model, 120),
      tokens: tokens.map(t => ({ text: input.slice(t.start, t.end), lemma: text(t.lemma, 100), pos: text(t.pos, 30), relation: text(t.relation, 50), head: t.head, start: t.start, end: t.end })),
      sentences: list(value.sentences, 30, s => ({ tree: text(s.tree, 20000) })).filter(s => s.tree),
      notes: list(value.notes, 12, n => ({ label: text(n.label, 80), text: text(n.text, 2000) })).filter(n => n.text),
      fetchedAt: Number.isFinite(value.fetchedAt) ? value.fetchedAt : 0 };
  }
  function clean(value) {
    if (!value || typeof value !== "object") return null;
    return {
      kind: value.kind === "sentence" ? "sentence" : "word", needsOnline: !!value.needsOnline,
      analysis: list(value.analysis, 8, x => ({ label: text(x.label, 60), text: text(x.text, 2000) })).filter(x => x.text),
      syntax: cleanSyntax(value.syntax),
      lemma: text(value.lemma, 80), phonetic: text(value.phonetic, 150),
      tags: cleanTags(value.tags),
      meaning: text(value.meaning, 4000),
      meanings: list(value.meanings, 12, m => ({ partOfSpeech: partOfSpeech(m.partOfSpeech), meaning: text(m.meaning), definition: text(m.definition) })),
      forms: list(value.forms, 12, f => ({ label: text(f.label, 40), text: text(f.text, 100) })).filter(f => f.text),
      examples: list(value.examples, 6, x => ({ text: text(x.text, 1500), translation: text(x.translation, 1500), translationSource: text(x.translationSource, 100), source: text(x.source, 100), url: url(x.url), license: text(x.license, 80), licenseUrl: url(x.licenseUrl) })).filter(x => x.text),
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
    const result = { ...base, kind: base.kind === "sentence" || extra.kind === "sentence" ? "sentence" : "word",
      needsOnline: extra.meaning ? false : extra.needsOnline || base.needsOnline,
      analysis: extra.analysis.length ? extra.analysis : base.analysis,
      syntax: extra.syntax || base.syntax,
      lemma: extra.lemma || base.lemma, phonetic: extra.phonetic || base.phonetic, meaning: extra.meaning || base.meaning,
      meanings: unique(base.meanings, extra.meanings, m => JSON.stringify(m), 12),
      forms: extra.forms.length ? extra.forms : base.forms,
      tags: cleanTags([...base.tags, ...extra.tags]),
      examples: unique(base.examples, extra.examples, x => x.text.toLowerCase(), 6),
      phrases: unique(base.phrases, extra.phrases, x => x.text.toLowerCase(), 10),
      synonyms: [...new Set([...base.synonyms, ...extra.synonyms])].slice(0, 10),
      sources: unique(base.sources, extra.sources, s => s.url || s.name, 6),
      fetchedAt: Math.max(base.fetchedAt, extra.fetchedAt), message: extra.message || base.message };
    result.status = result.meaning ? "ready" : result.meanings.length ? "partial" : "unavailable";
    return result;
  }
  root.WordTrailInsights = { clean, merge, partOfSpeech, partOfSpeechLabel, phoneticLabel, cleanTags, dictionaryLinks, verbPatterns, analyzeSentence, cleanSyntax };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailInsights;
})(globalThis);
