(function (root) {
  "use strict";
  const Core = root.WordTrail, Insights = root.WordTrailInsights;
  const DEFAULT_CONFIG = { provider: "local", key: "", stanzaUrl: "http://127.0.0.1:8765", stanzaToken: "" };
  const NAMES = { local: "本地规则", textrazor: "TextRazor", stanza: "Stanford Stanza" };
  function endpoint(value) {
    let u; try { u = new URL(String(value || DEFAULT_CONFIG.stanzaUrl).trim()); } catch { throw new Error("请填写有效的 Stanza 服务地址。"); }
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error("Stanza 地址须为 HTTP / HTTPS，不能包含账号、查询参数或片段。");
    if (u.protocol === "http:" && !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) throw new Error("远程 Stanza 服务请使用 HTTPS；HTTP 仅用于本机地址。");
    return u.href.replace(/\/+$/, "");
  }
  function originsFor(config) {
    if (config.provider === "textrazor") return ["https://api.textrazor.com/*"];
    if (config.provider !== "stanza") return [];
    const u = new URL(endpoint(config.stanzaUrl)); return [`${u.protocol}//${u.hostname}/*`];
  }
  function publicConfig(config) { return { provider: config.provider, stanzaUrl: config.stanzaUrl, keyConfigured: !!config.key, tokenConfigured: !!config.stanzaToken }; }
  function explain(result) {
    const ts = result.tokens, notes = [], included = new Set();
    const children = ts.map(() => []);
    ts.forEach((t, i) => { if (t.head >= 0 && t.head !== i) children[t.head].push(i); });
    const span = (index, cutClauses = false) => {
      const ids = [], seen = new Set();
      function visit(i) { if (seen.has(i) || seen.size > 600) return; seen.add(i); ids.push(i);
        children[i].forEach(j => { if (!cutClauses || !/^(?:acl|rcmod|advcl|ccomp|xcomp|punct)/.test(ts[j].relation)) visit(j); }); }
      visit(index); return ids.sort((a,b) => a-b).map(i => ts[i].text).join(" ").replace(/\s+([,.;:!?])/g, "$1");
    };
    function add(label, value) { const key = label + value; if (!included.has(key) && notes.length < 12) { notes.push({ label, text: value }); included.add(key); } }
    ts.forEach((t, i) => {
      if (t.head !== -1 && t.relation !== "root") return;
      const subject = children[i].filter(j => /^(?:nsubj|csubj)/.test(ts[j].relation)).map(j => span(j, true)).join(" / ");
      const predicate = [i, ...children[i].filter(j => /^(?:aux|cop|neg|compound:prt|prt)/.test(ts[j].relation))].sort((a,b) => a-b).map(j => ts[j].text).join(" ");
      const objects = children[i].filter(j => /^(?:obj|dobj|iobj|attr|acomp)$/.test(ts[j].relation)).map(j => span(j, true)).join(" / ");
      if (subject) add("主语", subject);
      add(/^(?:NOUN|ADJ|PROPN|NN|JJ)/.test(t.pos) ? "核心表语 / 谓词" : "核心谓语", predicate);
      if (objects) add("宾语 / 补语", objects);
    });
    ts.forEach((t, i) => {
      if (/^(?:acl:relcl|rcmod)$/.test(t.relation)) add("定语从句", `${span(i)}${t.head >= 0 ? `；修饰 ${ts[t.head].text}` : ""}`);
      else if (t.relation === "advcl") add("状语从句", span(i));
      else if (t.relation === "ccomp") add("宾语 / 补语从句", span(i));
      else if (t.relation === "xcomp") add("非限定补语结构", span(i));
    });
    return notes;
  }
  function textRazorResult(data, text, now) {
    if (data?.ok === false || data?.error) throw new Error("TextRazor 未能完成分析，请检查账户额度后重试。");
    const sentences = data?.response?.sentences;
    if (!Array.isArray(sentences)) throw new Error("TextRazor 未返回有效的句法结果。");
    const tokens = [], cpToUTF16 = offset => Array.from(text).slice(0, offset).join("").length;
    sentences.slice(0,30).forEach(sentence => {
      if (!Array.isArray(sentence.words)) return;
      const offset = tokens.length, ids = new Map(sentence.words.map((w,i) => [w.position, offset+i]));
      sentence.words.forEach(w => tokens.push({ text: w.token, lemma: w.lemma, pos: w.partOfSpeech,
        relation: w.relationToParent || "root", head: w.parentPosition == null || w.parentPosition === w.position ? -1 : ids.get(w.parentPosition) ?? -1,
        start: cpToUTF16(w.startingPos), end: cpToUTF16(w.endingPos) }));
    });
    const result = Insights.cleanSyntax({ provider: "textrazor", text, tokens, model: "TextRazor dependency parser", fetchedAt: now() });
    if (!result) throw new Error("TextRazor 返回的句法数据不完整，未覆盖已有分析。");
    result.notes = explain(result); return result;
  }
  function create({ fetcher = (...args) => fetch(...args), now = () => Date.now() } = {}) {
    const cache = new Map(), inFlight = new Map();
    const fingerprint = (text, config) => JSON.stringify([text, config.provider, config.stanzaUrl, config.key, config.stanzaToken]);
    async function request(url, options) {
      let r; try { r = await fetcher(url, { ...options, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: AbortSignal.timeout(30000) }); }
      catch { throw new Error("句法服务连接失败或超时；Stanza 请先启动本地服务，TextRazor 请检查网络。"); }
      if (!r.ok) {
        if ([401,403].includes(r.status)) throw new Error("句法服务授权失败或额度不可用，请检查密钥、令牌与账户额度。");
        if (r.status === 429) throw new Error("句法分析请求过于频繁或额度已用完，请稍后重试。");
        if (r.status === 503) throw new Error("Stanza 正在加载模型，请稍后重试。");
        throw new Error(`句法服务暂时不可用（${r.status}）。`);
      }
      return r.json();
    }
    function cached(text, options = {}) {
      const config = { ...DEFAULT_CONFIG, ...options }, hit = cache.get(fingerprint(text, config));
      return hit && now() - hit.fetchedAt < 86400000 ? hit : null;
    }
    async function analyze(value, options = {}) {
      const text = Core.normalizeTerm(value).text, config = { ...DEFAULT_CONFIG, ...options };
      if (!/\s/.test(text)) throw new Error("请选择一个英语句子进行语法分析。");
      if (config.provider === "local") return Insights.cleanSyntax({ provider: "local", text, tokens: [], notes: Insights.analyzeSentence(text), fetchedAt: now() });
      const key = fingerprint(text, config), hit = cached(text, config); if (hit) return hit;
      if (inFlight.has(key)) return inFlight.get(key);
      const job = (async () => {
        let result;
        if (config.provider === "textrazor") {
          if (!config.key) throw new Error("请先在复习与设置中填写 TextRazor API Key。");
          const body = new URLSearchParams({ text, extractors: "words,dependency-trees", languageOverride: "eng" });
          result = textRazorResult(await request("https://api.textrazor.com/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-TextRazor-Key": config.key }, body: body.toString() }), text, now);
        } else if (config.provider === "stanza") {
          const headers = { "Content-Type": "application/json" }; if (config.stanzaToken) headers.Authorization = `Bearer ${config.stanzaToken}`;
          const raw = await request(endpoint(config.stanzaUrl) + "/analyze", { method: "POST", headers, body: JSON.stringify({ text }) });
          result = Insights.cleanSyntax({ ...raw, provider: "stanza", text, fetchedAt: now() });
          if (!result) throw new Error("Stanza 未返回有效的句法数据，请确认使用拾词兼容服务。");
          result.notes = explain(result);
        } else throw new Error("未知的语法分析服务。");
        cache.set(key, result); if (cache.size > 100) cache.delete(cache.keys().next().value); return result;
      })();
      inFlight.set(key, job); try { return await job; } finally { inFlight.delete(key); }
    }
    async function health(config) {
      if (config.provider !== "stanza") throw new Error("连接检查用于 Stanza；TextRazor 请保存密钥后分析一句话验证。");
      const headers = {}; if (config.stanzaToken) headers.Authorization = `Bearer ${config.stanzaToken}`;
      const data = await request(endpoint(config.stanzaUrl) + "/health", { headers });
      if (data.status !== "ready") throw new Error("Stanza 模型尚未就绪，请稍后重试。");
      return { status: "ready", model: String(data.model || "Stanford Stanza").slice(0,120) };
    }
    return { analyze, cached, health, clearCache: () => cache.clear() };
  }
  root.WordTrailSyntax = { DEFAULT_CONFIG, NAMES, endpoint, originsFor, publicConfig, create, explain, textRazorResult };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailSyntax;
})(globalThis);
