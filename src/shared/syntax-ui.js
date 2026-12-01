(function (root) {
  "use strict";
  const e = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const names = { local: "本地规则", textrazor: "TextRazor", stanza: "Stanford Stanza" };
  const labels = { ROOT: "整句", S: "陈述句", SBAR: "从句", SBARQ: "疑问从句", SQ: "疑问句", SINV: "倒装结构", NP: "名词短语", VP: "动词短语", PP: "介词短语", ADJP: "形容词短语", ADVP: "副词短语", WHNP: "关系 / 疑问词组", WHADVP: "关系 / 疑问副词组", FRAG: "片段", PRN: "插入语", NML: "名词修饰语" };
  function role(relation) {
    if (/^(nsubj|csubj)/.test(relation)) return "subject";
    if (/^(obj|dobj|iobj|attr|acomp)$/.test(relation)) return "object";
    if (relation === "root" || /^(aux|cop|neg)/.test(relation)) return "predicate";
    if (/^(acl|rcmod|advcl|ccomp|xcomp)/.test(relation)) return "clause";
    return "";
  }
  function tokenTitle(token) {
    const special = { PROPN: "n. 专有名词", ADP: "prep. 介词", CCONJ: "conj. 并列连词", SCONJ: "conj. 从属连词", PART: "助词", PUNCT: "标点", SYM: "符号", X: "其他", INTJ: "interj. 感叹词", DT: "det. 限定词", IN: "介词 / 从属连词", TO: "不定式 / 介词标记", CD: "num. 数词", POS: "所有格标记" };
    const pos = /^NN/.test(token.pos) ? "noun" : /^(?:VB|MD)/.test(token.pos) ? "verb" : /^JJ/.test(token.pos) ? "adjective" : /^(?:RB|WRB)/.test(token.pos) ? "adverb" : /^(?:PRP|WP)/.test(token.pos) ? "pronoun" : token.pos;
    const relations = { nsubj: "主语", "nsubj:pass": "被动句主语", obj: "宾语", dobj: "直接宾语", iobj: "间接宾语", det: "限定词", root: "核心谓词", cop: "系动词", aux: "助动词", advmod: "状语修饰", advcl: "状语从句", "acl:relcl": "定语从句", rcmod: "定语从句", ccomp: "从句补语", xcomp: "非限定补语", mark: "从句连接词", punct: "标点" };
    return `${special[token.pos] || root.WordTrailInsights.partOfSpeechLabel(pos)} · ${relations[token.relation] || "修饰关系"}`;
  }
  function treeHtml(source) {
    const words = source.match(/\(|\)|[^\s()]+/g) || []; let index = 0, count = 0;
    function node(depth) {
      if (depth > 80 || count++ > 1000) { index = words.length; return ""; }
      if (words[index++] !== "(") return "";
      const label = words[index++] || "", children = [], leaves = [];
      while (index < words.length && words[index] !== ")") {
        if (words[index] === "(") children.push(node(depth + 1)); else leaves.push(words[index++]);
      }
      index++;
      if (!children.length) return `<li class="syntax-leaf">${e(leaves.join(" "))}</li>`;
      return `<li><span class="syntax-tree-label">${e(labels[label] || "词组")}</span><ul>${children.join("")}</ul></li>`;
    }
    return `<ul class="syntax-tree">${node(0)}</ul>`;
  }
  function html(value) {
    const d = root.WordTrailInsights.cleanSyntax(value); if (!d) return "";
    let cursor = 0, sentence = "";
    d.tokens.forEach(t => {
      if (t.start < cursor) return;
      sentence += e(d.text.slice(cursor, t.start)) + `<span class="syntax-token ${role(t.relation)}" title="${e(tokenTitle(t))}">${e(d.text.slice(t.start,t.end))}</span>`; cursor = t.end;
    });
    sentence += e(d.text.slice(cursor));
    return `<section class="syntax-result" data-syntax-provider="${e(d.provider)}"><div class="syntax-heading"><strong>${d.provider === "local" ? "本地阅读线索" : "句法结构分析"}</strong><span>${e(names[d.provider])}</span></div>${d.tokens.length ? `<p class="syntax-sentence">${sentence}</p><div class="syntax-legend"><span class="subject">主语</span><span class="predicate">谓语</span><span class="object">宾语 / 补语</span><span class="clause">从句核心</span></div>` : ""}<dl class="syntax-notes">${d.notes.map(n => `<div><dt>${e(n.label)}</dt><dd>${e(n.text)}</dd></div>`).join("")}</dl>${d.sentences.map(s => `<details class="syntax-tree-details"><summary>展开句子层次结构</summary>${treeHtml(s.tree)}</details>`).join("")}<small class="syntax-disclaimer">${d.provider === "local" ? "本地规则生成的阅读参考。" : "结构来自所选解析器，中文标签按句法关系转换；复杂语法仍可能误判。"}</small></section>`;
  }
  const styles = `.syntax-result{border:1px solid #dce5d3;border-radius:10px;padding:12px;margin:12px 0;background:#f7f9f0;color:#486046;overflow-wrap:anywhere}.syntax-heading{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px}.syntax-heading>span{font-size:10px;color:#86957d}.syntax-sentence{font:13px/2 Georgia,serif!important;margin:10px 0!important}.syntax-token.subject,.syntax-legend .subject{background:#dcebd9}.syntax-token.predicate,.syntax-legend .predicate{background:#f6e3c7}.syntax-token.object,.syntax-legend .object{background:#dce9f3}.syntax-token.clause,.syntax-legend .clause{border-bottom:2px solid #b4a7cf}.syntax-token{border-radius:3px;padding:1px}.syntax-legend{display:flex;gap:8px;flex-wrap:wrap;font-size:9px}.syntax-legend span{padding:2px 5px;border-radius:3px}.syntax-notes{margin:12px 0;font-size:12px}.syntax-notes dt{font-weight:600}.syntax-notes dd{margin:4px 0 10px;white-space:pre-wrap}.syntax-disclaimer{font-size:10px;color:#85937a;display:block}.syntax-tree-details{margin:12px 0;font-size:11px}.syntax-tree-details summary{cursor:pointer}.syntax-tree,.syntax-tree ul{list-style:none;padding-left:13px;border-left:1px solid #cfdbc4}.syntax-tree li{margin:6px 0}.syntax-tree-label{color:#728961;font-size:10px}.syntax-leaf{display:inline-block;margin:2px 5px!important;color:#3d5f46}`;
  function mountStyles(document) { if (document.getElementById("wordtrail-syntax-styles")) return; const node = document.createElement("style"); node.id = "wordtrail-syntax-styles"; node.textContent = styles; document.head.append(node); }
  root.WordTrailSyntaxUI = { html, styles, mountStyles, treeHtml };
})(globalThis);
