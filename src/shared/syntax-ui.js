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
    const words = String(source || "").slice(0, 20000).match(/\(|\)|[^\s()]+/g) || [];
    let index = 0, count = 0;
    const phrase = values => values.join(" ").replace(/-LRB-/g, "(").replace(/-RRB-/g, ")")
      .replace(/\s+([,.;:!?%\])}）】])/g, "$1").replace(/([([{（【])\s+/g, "$1").replace(/\s+(n't|'s|'re|'ve|'ll|'d|'m)\b/g, "$1");
    function parse(depth) {
      if (depth > 80 || count++ >= 1000 || words[index++] !== "(") throw new Error("Invalid tree");
      const label = words[index++], children = [], leaves = [];
      if (!label || /^[()]$/.test(label)) throw new Error("Missing label");
      while (index < words.length && words[index] !== ")") {
        if (words[index] === "(") children.push(parse(depth + 1)); else leaves.push(words[index++]);
      }
      if (words[index++] !== ")") throw new Error("Unclosed tree");
      return { label, children, text: phrase([...leaves, ...children.map(c => c.text)]) };
    }
    const chunkLabels = { ...labels, NP: "名词部分", VP: "动词部分", PP: "介词修饰", ADJP: "形容词部分", ADVP: "副词修饰", SBAR: "从句部分", TEXT: "词语", PAREN: "括号说明", CONJP: "连接部分", QP: "数量部分", PRT: "动词小品词" };
    function chunks(children) {
      const result = [];
      for (let i = 0; i < children.length; i++) {
        let child = children[i];
        if (["(", "[", "{", "（", "【"].includes(child.text)) {
          const close = { "(": ")", "[": "]", "{": "}", "（": "）", "【": "】" }[child.text];
          let depth = 1, end = i + 1;
          for (; end < children.length; end++) {
            if (children[end].text === child.text) depth++;
            if (children[end].text === close && --depth === 0) break;
          }
          if (end < children.length) { result.push({ label: "PAREN", text: phrase(children.slice(i, end + 1).map(c => c.text)), children: [] }); i = end; continue; }
        }
        if (/^[,.;:!?]+$/.test(child.text)) continue;
        while (child.children.length === 1 && (child.label === "ROOT" || child.label === child.children[0].label)) child = child.children[0];
        if (!Object.hasOwn(chunkLabels, child.label)) {
          const previous = result.at(-1);
          if (previous?.label === "TEXT") previous.text = phrase([previous.text, child.text]);
          else result.push({ label: "TEXT", text: child.text, children: [] });
        } else result.push(child);
      }
      return result;
    }
    function card(node, depth) {
      const children = chunks(node.children), expandable = depth < 4 && children.length > 1;
      const content = `<span class="syntax-tree-label">${e(Object.hasOwn(chunkLabels, node.label) ? chunkLabels[node.label] : "句子部分")}</span><span class="syntax-chunk-text">${e(node.text)}</span>`;
      if (!expandable) return `<div class="syntax-chunk syntax-chunk-leaf">${content}</div>`;
      return `<details class="syntax-chunk"><summary>${content}<span class="syntax-chunk-action" aria-hidden="true"></span></summary><div class="syntax-chunk-children">${children.map(c => card(c, depth + 1)).join("")}</div></details>`;
    }
    try {
      let tree = parse(0);
      if (index !== words.length) throw new Error("Trailing tree data");
      while (tree.children.length === 1 && ["ROOT", "TOP", "S"].includes(tree.label)) tree = tree.children[0];
      const parts = ["S", "SQ", "SINV"].includes(tree.label) ? chunks(tree.children) : [tree];
      return `<div class="syntax-tree-content"><p class="syntax-tree-help">先看句子分成哪几块，再点开一块看内部。各部分按原文顺序排列。</p><div class="syntax-chunks">${parts.map(n => card(n, 0)).join("")}</div></div>`;
    } catch { return '<p class="syntax-tree-help">暂时无法显示句子分块，可先看上方主干与从句。</p>'; }
  }
  function html(value) {
    const d = root.WordTrailInsights.cleanSyntax(value); if (!d) return "";
    let cursor = 0, sentence = "";
    d.tokens.forEach(t => {
      if (t.start < cursor) return;
      sentence += e(d.text.slice(cursor, t.start)) + `<span class="syntax-token ${role(t.relation)}" title="${e(tokenTitle(t))}">${e(d.text.slice(t.start,t.end))}</span>`; cursor = t.end;
    });
    sentence += e(d.text.slice(cursor));
    return `<section class="syntax-result" data-syntax-provider="${e(d.provider)}"><div class="syntax-heading"><strong>${d.provider === "local" ? "本地阅读线索" : "句法结构分析"}</strong><span>${e(names[d.provider])}</span></div>${d.tokens.length ? `<p class="syntax-sentence">${sentence}</p><div class="syntax-legend"><span class="subject">主语</span><span class="predicate">谓语</span><span class="object">宾语 / 补语</span><span class="clause">从句核心</span></div>` : ""}<dl class="syntax-notes">${d.notes.map(n => `<div><dt>${e(n.label)}</dt><dd>${e(n.text)}</dd></div>`).join("")}</dl>${d.sentences.map((s, i) => `<details class="syntax-tree-details"><summary>分块查看句子结构${d.sentences.length > 1 ? ` · 第 ${i + 1} 句` : ""}</summary>${treeHtml(s.tree)}</details>`).join("")}<small class="syntax-disclaimer">${d.provider === "local" ? "本地规则生成的阅读参考。" : "结构来自所选解析器，中文标签按句法关系转换；复杂语法仍可能误判。"}</small></section>`;
  }
  const styles = `.syntax-result{border:1px solid #dce5d3;border-radius:10px;padding:12px;margin:12px 0;background:#f7f9f0;color:#486046;overflow-wrap:anywhere}.syntax-heading{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px}.syntax-heading>span{font-size:10px;color:#86957d}.syntax-sentence{font:13px/2 Georgia,serif!important;margin:10px 0!important}.syntax-token.subject,.syntax-legend .subject{background:#dcebd9}.syntax-token.predicate,.syntax-legend .predicate{background:#f6e3c7}.syntax-token.object,.syntax-legend .object{background:#dce9f3}.syntax-token.clause,.syntax-legend .clause{border-bottom:2px solid #b4a7cf}.syntax-token{border-radius:3px;padding:1px}.syntax-legend{display:flex;gap:8px;flex-wrap:wrap;font-size:9px}.syntax-legend span{padding:2px 5px;border-radius:3px}.syntax-notes{margin:12px 0;font-size:12px}.syntax-notes dt{font-weight:600}.syntax-notes dd{margin:4px 0 10px;white-space:pre-wrap}.syntax-disclaimer{font-size:10px;color:#85937a;display:block}.syntax-tree-details{margin:12px 0;font-size:11px}.syntax-tree-details summary{cursor:pointer}.syntax-tree-content{white-space:normal}.syntax-tree-help{font:11px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;color:#798870;margin:10px 0!important}.syntax-chunks{display:grid;gap:8px}.syntax-chunk{border:1px solid #e0e7d7;border-radius:9px;overflow:hidden;background:#fffef9;min-width:0}.syntax-chunk>summary,.syntax-chunk-leaf{padding:10px;display:block;list-style:none}.syntax-chunk>summary::-webkit-details-marker{display:none}.syntax-tree-label{display:block;color:#6b8259;font:600 10px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.syntax-chunk-text{display:block;font:13px/1.7 Georgia,serif;color:#3d5f46;margin-top:4px;overflow-wrap:anywhere}.syntax-chunk-action{display:block;font:10px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#708964;margin-top:6px}.syntax-chunk-action:before{content:"＋ 拆开看"}.syntax-chunk[open]>summary .syntax-chunk-action:before{content:"− 收起这部分"}.syntax-chunk[open]>summary{background:#eef3e6}.syntax-chunk[open]>summary .syntax-chunk-text{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.syntax-chunk-children{padding:8px;display:grid;gap:7px}.syntax-chunk-children .syntax-chunk{border-color:#e7ecdf}.syntax-chunk summary:hover{background:#f0f5e9}.syntax-chunk summary:focus-visible,.syntax-tree-details>summary:focus-visible{outline:2px solid #73947a;outline-offset:-2px}`;
  function mountStyles(document) { if (document.getElementById("wordtrail-syntax-styles")) return; const node = document.createElement("style"); node.id = "wordtrail-syntax-styles"; node.textContent = styles; document.head.append(node); }
  root.WordTrailSyntaxUI = { html, styles, mountStyles, treeHtml };
})(globalThis);
