(function (root) {
  "use strict";
  function sentenceAt(text, start = 0, end = start + 1) {
    start = Math.max(0, Math.min(start, text.length)); end = Math.min(Math.max(start + 1, end), text.length);
    let from = 0, to = text.length;
    if (typeof Intl.Segmenter === "function") {
      const segments = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)];
      const first = segments.find(s => start < s.index + s.segment.length);
      const last = segments.find(s => end <= s.index + s.segment.length);
      if (first) from = first.index;
      if (last) to = last.index + last.segment.length;
    } else {
      const before = text.slice(0, start), after = text.slice(end);
      const boundaries = [...before.matchAll(/[.!?。！？]["'”’)]*\s+/g)];
      if (boundaries.length) from = boundaries.at(-1).index + boundaries.at(-1)[0].length;
      const next = after.match(/[.!?。！？](?:["'”’)]*)(?:\s|$)/);
      if (next) to = end + next.index + next[0].length;
    }
    return text.slice(from, to).replace(/\s+/g, " ").trim();
  }
  function getSource(selection) {
    if (["chrome-extension:", "moz-extension:"].includes(location.protocol) && typeof root.WordTrailResolveSelection === "function") {
      return root.WordTrailResolveSelection(selection);
    }
    const selected = selection.getRangeAt(0), element = selected.startContainer.nodeType === 1 ? selected.startContainer : selected.startContainer.parentElement;
    let block = element?.closest("p,li,blockquote,td,figcaption,h1,h2,h3,h4,pre");
    if (!block) {
      block = element;
      while (block?.parentElement && !["block", "list-item", "table-cell", "flex", "grid"].includes(getComputedStyle(block).display)) block = block.parentElement;
    }
    block ||= element || document.body;
    let full = block.textContent || selection.toString(), start = full.indexOf(selection.toString()), end = start + selection.toString().length;
    try {
      const range = document.createRange(); range.selectNodeContents(block); full = range.toString();
      range.setEnd(selected.startContainer, selected.startOffset); start = range.toString().length;
      end = start + selected.toString().length;
    } catch { /* Selection crossing separate blocks: use the closest available sentence. */ }
    return { kind: "web", title: document.title, url: location.href, context: sentenceAt(full, start, end) };
  }
  root.WordTrailCapture = { sentenceAt, getSource };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailCapture;
})(globalThis);
