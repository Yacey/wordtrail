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
    if (block && !block.contains(selected.endContainer)) {
      block = selected.commonAncestorContainer.nodeType === 1 ? selected.commonAncestorContainer : selected.commonAncestorContainer.parentElement;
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
  function wordAt(text, offset) {
    if (typeof text !== "string" || !Number.isInteger(offset) || offset < 0 || offset > text.length) return null;
    const letter = c => !!c && /[\p{Script=Latin}\p{M}'’‘-]/u.test(c);
    let start = offset, end = offset;
    while (start > 0 && letter(text[start - 1])) start--;
    while (end < text.length && letter(text[end])) end++;
    while (start < end && !/[\p{Script=Latin}]/u.test(text[start])) start++;
    while (end > start && !/[\p{Script=Latin}\p{M}]/u.test(text[end - 1])) end--;
    const word = text.slice(start, end);
    if (!word || word.length > 80) return null;
    return { text: word, start, end };
  }
  function rangeAtPoint(x, y) {
    const element = document.elementFromPoint(x, y);
    if (!element || element.closest("input,textarea,select,button,[contenteditable]:not([contenteditable='false']),#wordtrail-capture,script,style")) return null;
    let node, offset;
    if (document.caretPositionFromPoint) { const caret = document.caretPositionFromPoint(x, y); node = caret?.offsetNode; offset = caret?.offset; }
    else { const caret = document.caretRangeFromPoint?.(x, y); node = caret?.startContainer; offset = caret?.startOffset; }
    if (!node || node.nodeType !== 3 || !node.parentElement || node.parentElement.closest("input,textarea,[contenteditable]:not([contenteditable='false'])")) return null;
    const found = wordAt(node.textContent, offset); if (!found) return null;
    const range = document.createRange(); range.setStart(node, found.start); range.setEnd(node, found.end);
    if (![...range.getClientRects()].some(r => x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom)) return null;
    return { text: found.text, range, getRangeAt: () => range, toString: () => found.text };
  }
  root.WordTrailCapture = { sentenceAt, getSource, wordAt, rangeAtPoint };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WordTrailCapture;
})(globalThis);
