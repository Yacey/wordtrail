(function (root) {
  "use strict";
  const Core = root.WordTrail, Insights = root.WordTrailInsights;
  const FORM_LABELS = { p: "过去式", d: "过去分词", i: "现在分词", 3: "第三人称单数", r: "比较级", t: "最高级", s: "复数" };
  const ECDICT = { name: "ECDICT 英汉词典", url: "https://github.com/skywind3000/ECDICT", license: "MIT", licenseUrl: "https://github.com/skywind3000/ECDICT/blob/master/LICENSE" };
  const WORDNET = { name: "Princeton WordNet", url: "https://wordnet.princeton.edu/", license: "WordNet 许可", licenseUrl: "https://wordnet.princeton.edu/license-and-commercial-use" };
  const DICTIONARY_ORIGINS = ["https://api.dictionaryapi.dev/*"];
  const EDGE_ORIGINS = ["https://edge.microsoft.com/*"];
  const MYMEMORY_ORIGINS = ["https://api.mymemory.translated.net/*"];
  const GOOGLE_ORIGINS = ["https://translate.googleapis.com/*"];
  const MICROSOFT_ORIGINS = ["https://api.cognitive.microsofttranslator.com/*"];
  const DEFAULT_CONFIG = { onlineEnabled: false, provider: "edge", region: "", key: "" };
  const originsFor = provider => [...DICTIONARY_ORIGINS, ...(provider === "microsoft" ? MICROSOFT_ORIGINS : provider === "mymemory" ? MYMEMORY_ORIGINS : provider === "google" ? GOOGLE_ORIGINS : EDGE_ORIGINS)];
  function create({ fetcher = (...args) => fetch(...args), resourceUrl = path => path, now = () => Date.now() } = {}) {
    const shards = new Map(), cache = new Map(), inFlight = new Map(); let supplement;
    async function extras() {
      if (!supplement) supplement = fetcher(resourceUrl("data/dictionary/supplement.json")).then(r => { if (!r.ok) return {}; return r.json(); }).catch(() => { supplement = null; return {}; });
      return supplement;
    }
    async function shard(key) {
      const initial = /^[a-z]{2}/.test(key) ? key.slice(0, 2) : /^[a-z]/.test(key) ? key[0] : "_";
      if (shards.has(initial)) { const hit = shards.get(initial); shards.delete(initial); shards.set(initial, hit); return hit; }
      const pending = fetcher(resourceUrl(`data/dictionary/${initial}.json`)).then(r => { if (r.status === 404) return { entries: {}, aliases: {} }; if (!r.ok) throw new Error("本地词典未能载入，请重新加载插件。"); return r.json(); });
      shards.set(initial, pending);
      if (shards.size > 4) shards.delete(shards.keys().next().value);
      try { return await pending; } catch (error) { shards.delete(initial); throw error; }
    }
    async function localLookup(key) {
      let data = await shard(key), entry = data.entries[key], lemma = key;
      if (!entry && data.aliases[key]) { lemma = data.aliases[key]; data = await shard(lemma); entry = data.entries[lemma]; }
      const original = entry;
      const rootForm = entry && String(entry[3] || "").match(/(?:^|\/)0:([^/]+)/)?.[1];
      if (rootForm && rootForm !== lemma && /^[a-z][a-z '-]{0,79}$/.test(rootForm)) {
        const rootData = await shard(rootForm);
        if (rootData.entries[rootForm]) { entry = rootData.entries[rootForm]; lemma = rootForm; }
      }
      if (!entry) return Insights.clean({ lemma: key, status: "unavailable", message: "本地词典未收录；可在设置中开启在线补充释义。", fetchedAt: now() });
      // Compact dictionary entry: translation, phonetic, POS, exchange, English definitions, phrases, examples, exam tags.
      const [meaning, phonetic, pos, exchange, definitions, phrases, examples, tags] = entry;
      const forms = String(exchange || "").split("/").map(item => item.split(":"))
        .filter(([type, word]) => FORM_LABELS[type] && word).map(([type, word]) => ({ label: FORM_LABELS[type], text: word }));
      const definitionLines = String(definitions || "").split("\n").filter(Boolean).slice(0, 6);
      const result = Insights.clean({ lemma, phonetic: original?.[1] || phonetic, meaning, forms, tags: [...(tags || []), ...(original?.[7] || [])],
        meanings: (pos || []).map(partOfSpeech => ({ partOfSpeech, meaning: "", definition: definitionLines.find(s => s.toLowerCase().startsWith(partOfSpeech + ".")) || "" })),
        phrases: (phrases || []).map(([text, meaning]) => ({ text, meaning })),
        examples: (examples || []).map(text => ({ text, source: WORDNET.name, url: WORDNET.url, license: WORDNET.license, licenseUrl: WORDNET.licenseUrl })),
        sources: [ECDICT, ...(examples?.length ? [WORDNET] : [])], status: "ready", fetchedAt: now(), message: "" });
      const added = (await extras())[lemma];
      if (!added) return result;
      return Insights.merge(result, { ...added, examples: (added.examples || []).map(x => ({ ...x, source: "拾词学习例句" })),
        sources: [{ name: "拾词学习示例", url: "https://github.com/Yacey/wordtrail", license: "MIT", licenseUrl: "https://github.com/Yacey/wordtrail/blob/main/LICENSE" }] });
    }
    async function request(url, options = {}) {
      let response;
      try { response = await fetcher(url, { ...options, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(8000) }); }
      catch (error) {
        if (["TimeoutError", "AbortError"].includes(error.name)) throw new Error("在线查询超时，已保留本地结果，可稍后重试。");
        throw new Error("无法连接在线服务，请检查网络或切换翻译服务。");
      }
      if (!response.ok) {
        if (response.status === 404) return null;
        if ([401, 403].includes(response.status)) throw new Error("在线服务授权失败，请检查密钥和区域。");
        if (response.status === 429) throw new Error("在线服务额度已用完或请求过于频繁，请稍后再试。");
        throw new Error(`在线服务暂时不可用（${response.status}）。`);
      }
      const result = await response.json();
      return result;
    }
    async function englishLookup(lemma) {
      const records = await request(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lemma)}`);
      if (!Array.isArray(records)) return null;
      const meanings = [], examples = [], synonyms = [], sources = [];
      for (const record of records.slice(0, 3)) {
        const source = { name: "Free Dictionary / Wiktionary", url: Core.safeUrl(record.sourceUrls?.[0]) || `https://en.wiktionary.org/wiki/${encodeURIComponent(lemma)}`,
          license: String(record.license?.name || ""), licenseUrl: Core.safeUrl(record.license?.url) };
        sources.push(source);
        for (const m of (record.meanings || []).slice(0, 8)) {
          for (const d of (m.definitions || []).slice(0, 3)) {
            meanings.push({ partOfSpeech: m.partOfSpeech, definition: d.definition || "", meaning: "" });
            if (d.example) examples.push({ text: d.example, source: source.name, url: source.url, license: source.license, licenseUrl: source.licenseUrl });
          }
          synonyms.push(...(m.synonyms || []));
        }
      }
      return Insights.clean({ lemma, phonetic: records[0]?.phonetic, meanings, examples, synonyms, sources, fetchedAt: now() });
    }
    async function translate(text, config) {
      if (config.provider === "google") {
        const data = await request(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`);
        const meaning = Array.isArray(data?.[0]) ? data[0].map(s => typeof s?.[0] === "string" ? s[0] : "").join("") : "";
        if (!meaning) throw new Error("谷歌翻译未返回有效释义，请稍后重试。");
        return { meaning, source: { name: "Google 机器翻译", url: "https://translate.google.com/" } };
      }
      if (config.provider === "edge") {
        const data = await request("https://edge.microsoft.com/translate/translatetext?from=en&to=zh-Hans&isEnterpriseClient=false", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([text])
        });
        const meaning = data?.[0]?.translations?.find(t => t.to === "zh-Hans")?.text;
        if (!meaning) throw new Error("微软免费翻译未返回有效释义，请稍后重试。");
        return { meaning, source: { name: "Microsoft Edge 机器翻译", url: "https://www.microsoft.com/translator/" } };
      }
      if (config.provider === "microsoft") {
        if (!config.key) throw new Error("请先在设置中填写微软翻译密钥。");
        const headers = { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": config.key };
        if (config.region) headers["Ocp-Apim-Subscription-Region"] = config.region;
        const data = await request("https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=en&to=zh-Hans", { method: "POST", headers, body: JSON.stringify([{ Text: text }]) });
        const meaning = data?.[0]?.translations?.find(t => t.to === "zh-Hans")?.text;
        if (!meaning) throw new Error("微软翻译没有返回有效释义。");
        return { meaning, source: { name: "Microsoft Translator", url: "https://azure.microsoft.com/products/ai-services/ai-translator" } };
      }
      if (new TextEncoder().encode(text).length > 500) throw new Error("MyMemory 单次文本限 500 字节，请在设置中切换微软或谷歌翻译后重试长句。");
      const data = await request(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en%7Czh-CN`);
      if (!data || Number(data.responseStatus) !== 200 || data.quotaFinished) throw new Error("免费在线翻译额度已用完或暂时不可用，请稍后重试。");
      const meaning = data.responseData?.translatedText;
      if (!meaning) throw new Error("在线翻译未返回有效释义。");
      return { meaning, source: { name: "MyMemory 机器翻译", url: "https://mymemory.translated.net/" } };
    }
    async function lookup(value, options = {}) {
      const term = Core.normalizeTerm(value), key = term.key, config = { ...DEFAULT_CONFIG, ...options };
      const fingerprint = JSON.stringify([term.text, config.onlineEnabled, config.provider, config.region, config.key]);
      if (cache.has(fingerprint)) { const hit = cache.get(fingerprint); if (now() - hit.fetchedAt < 86400000) return hit; cache.delete(fingerprint); }
      if (inFlight.has(fingerprint)) return inFlight.get(fingerprint);
      const pending = (async () => {
        const sentence = Core.selectionKind(term.text) === "sentence";
        let result = sentence ? null : await localLookup(key);
        if (sentence || (!result.meaning && /\s/.test(term.text))) {
          result = Insights.clean({ kind: "sentence", analysis: Insights.analyzeSentence(term.text), status: "partial",
            needsOnline: !config.onlineEnabled, fetchedAt: now(),
            message: config.onlineEnabled ? "" : "整句翻译需要联网，请在设置中开启在线翻译。仅发送你选中的文字，句子阅读提示可离线查看。" });
        }
        if (!config.onlineEnabled) return result;
        const errors = [];
        // Free Dictionary is a headword API; never send a selected sentence to it.
        const jobs = Core.selectionKind(term.text) === "word" ? [englishLookup(result.lemma || key).then(extra => { if (extra) result = Insights.merge(result, extra); })] : [];
        if (!result.meaning || config.provider !== "mymemory") jobs.push(translate(term.text, config).then(t => { result = Insights.merge(result, { meaning: t.meaning, sources: [t.source], fetchedAt: now() }); }));
        const outcomes = await Promise.allSettled(jobs);
        for (const outcome of outcomes) if (outcome.status === "rejected") errors.push(outcome.reason?.message || "在线补充失败，已保留本地释义。");
        // Example sentences come from the dictionary, not the surrounding page.
        await Promise.all(result.examples.slice(0, 4).map(async example => {
          if (example.translation) return;
          try { const translated = await translate(example.text, config); example.translation = translated.meaning; example.translationSource = translated.source.name; }
          catch { errors.push("部分例句译文暂未获取，已保留英文例句。"); }
        }));
        result.message = errors.length ? [...new Set(errors)].join(" ") : result.meaning ? "" : "未找到译文，可稍后重试或切换翻译服务。";
        result.status = result.meaning ? "ready" : result.meanings.length ? "partial" : "unavailable";
        result.fetchedAt = now();
        if (result.meaning && !errors.length) { cache.set(fingerprint, result); if (cache.size > 100) cache.delete(cache.keys().next().value); }
        return Insights.clean(result);
      })();
      inFlight.set(fingerprint, pending);
      try { return await pending; } finally { inFlight.delete(fingerprint); }
    }
    return { lookup, localLookup, clearCache: () => cache.clear() };
  }
  root.WordTrailDictionary = { create, DEFAULT_CONFIG, DICTIONARY_ORIGINS, MICROSOFT_ORIGINS, EDGE_ORIGINS, MYMEMORY_ORIGINS, GOOGLE_ORIGINS, originsFor };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailDictionary;
})(globalThis);
