(function () {
  "use strict";
  if (globalThis.__wordtrailCapture) return;
  globalThis.__wordtrailCapture = true;
  const api = globalThis.browser || globalThis.chrome;
  if (!api?.runtime?.id) return;
  const Insights = globalThis.WordTrailInsights;
  let enabled = true, hoverMode = "alt", host = null, captured = null, contextCapture = null;
  let hoverTimer, lastPoint = null, altHeld = false, lastHoverRange = null;
  const request = async (type, payload = {}) => {
    const result = await api.runtime.sendMessage({ ...payload, type, channel: "wordtrail" });
    if (!result?.ok) throw new Error(result?.error || "无法连接拾词，请刷新页面后重试。");
    return result.data;
  };
  request("GET_STATE").then(s => { enabled = s.settings.selectionEnabled; hoverMode = s.settings.hoverMode || "alt"; }).catch(() => {});
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes["wordtrail.data.v1"]?.newValue) {
      enabled = changes["wordtrail.data.v1"].newValue.settings.selectionEnabled;
      hoverMode = changes["wordtrail.data.v1"].newValue.settings.hoverMode || "alt";
      clearTimeout(hoverTimer); if (!enabled || (hoverMode === "off" && captured?.mode === "hover")) hide();
    }
  });
  function hide() { clearTimeout(hoverTimer); host?.remove(); host = null; captured = null; lastHoverRange = null; }
  function source(selection) {
    return globalThis.WordTrailCapture.getSource(selection);
  }
  document.addEventListener("contextmenu", () => {
    const selection = window.getSelection();
    contextCapture = selection && !selection.isCollapsed && selection.rangeCount
      ? { text: selection.toString().trim(), source: source(selection) } : null;
  });
  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id === api.runtime.id && message?.channel === "wordtrail-context" && message.type === "GET_CAPTURE") {
      respond(contextCapture); return false;
    }
    return false;
  });
  function show() {
    if (!enabled) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    const element = selection.anchorNode?.parentElement;
    if (["chrome-extension:", "moz-extension:"].includes(location.protocol) && location.pathname.endsWith("/pdf.html") && !element?.closest(".textLayer")) return;
    if (element?.closest("input,textarea,[contenteditable]:not([contenteditable='false'])") || element?.getRootNode() === host?.shadowRoot) return;
    const text = selection.toString().trim().replace(/\s+/g, " ").replace(/^[.,;:!?"“”]+|[.,;:!?"“”]+$/g, "");
    if (!text || text.length > 80 || text.split(" ").length > 8 || !/^[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M}\s'’‘‐‑–-]*$/u.test(text)) { hide(); return; }
    showCandidate(text, source(selection), selection.getRangeAt(0).getBoundingClientRect(), "selection");
  }
  function showCandidate(text, source, rect, mode) {
    const saved = { text, source, mode }; hide(); captured = saved;
    host = document.createElement("div"); host.id = "wordtrail-capture";
    host.style.cssText = `all:initial!important;position:fixed!important;z-index:2147483647!important;left:${Math.max(8, Math.min(rect.left, innerWidth - 304))}px!important;top:${Math.max(8, Math.min(rect.bottom + 10, innerHeight - 210))}px!important;`;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      :host{color-scheme:light}*{box-sizing:border-box}.panel{width:min(288px,calc(100vw - 16px));background:#fffef9;color:#263c33;border:1px solid #d9e2d9;border-radius:16px;box-shadow:0 12px 44px #152f282b;padding:16px;font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      header{display:flex;align-items:center;gap:8px;margin-bottom:10px}.brand{color:#477563;font-size:11px;letter-spacing:2px}.term{font:600 21px/1.3 Georgia,serif;overflow-wrap:anywhere;flex:1}button{font:inherit;cursor:pointer;border:0;border-radius:8px}.close{background:transparent;color:#76867c;padding:2px 7px;font-size:20px}input{display:block;background:#f4f6ef;border:1px solid #dfe5dc;border-radius:8px;padding:10px;width:100%;font:inherit;color:#263c33;outline-color:#36735d}.actions{display:flex;align-items:center;gap:8px;margin-top:12px}.save{background:#26705d;color:white;padding:9px 16px;flex:1}.book{background:transparent;color:#43715f;padding:7px 4px}.status{font-size:11px;color:#697e72;display:block;margin-top:10px;min-height:16px}.save:disabled{opacity:.65;cursor:default}
      .panel{max-height:min(560px,calc(100vh - 32px));overflow:auto}.lookup{color:#536a59;font-size:12px;white-space:pre-wrap;max-height:330px;overflow:auto}.lookup p{margin:5px 0}.lookup small{display:block;font-size:10px;color:#8b9c87}.lookup .forms{color:#71896e;font-size:10px}.lookup .translation{line-height:1.8}.lookup .phonetic{color:#6d896b;font:13px Georgia}.lookup .origin{font-size:9px;color:#99a68d}.lookup .tags{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}.tags span{background:#e8efdb;color:#6d8454;border-radius:5px;font-size:10px;padding:2px 6px}.forms .form{display:flex;gap:8px;margin:4px 0}.forms .form small{min-width:90px;font-size:9px}.dict-links{display:flex;gap:9px;flex-wrap:wrap;margin:8px 0}.dict-links a{font-size:10px;color:#577951;text-decoration:none}.lookup .lookup-label{font-size:10px;font-weight:600;margin-top:10px;color:#789267}
      </style><div class="panel" role="dialog" aria-label="收藏到拾词"><header><span class="term"></span><button class="close" title="关闭" aria-label="关闭">×</button></header><div class="lookup" aria-live="polite">正在查询释义…</div><div class="actions"><button class="save">＋ 收藏到拾词</button><button class="book">单词本 ↗</button></div><span class="status">自动补全学习线索，并保留原句与来源。</span></div>`;
    shadow.querySelector(".term").textContent = text;
    shadow.querySelector(".close").onclick = hide;
    shadow.querySelector(".book").onclick = () => request("OPEN_APP", { view: "library" }).catch(() => {});
    shadow.querySelector(".save").onclick = async () => {
      const button = shadow.querySelector(".save"), status = shadow.querySelector(".status"), data = captured;
      if (!data) return; button.disabled = true; status.textContent = "正在保存…";
      try {
        const result = await request("SAVE_WORD", data);
        button.textContent = "✓ 已收藏";
        status.textContent = result.duplicate ? "已补充来源，原复习进度已保留。" : "已加入单词本，今天就可以开始复习。";
      } catch (err) { status.textContent = err.message; button.disabled = false; }
    };
    document.documentElement.append(host);
    const reposition = () => {
      if (!shadow.host.isConnected) return;
      const height = shadow.host.getBoundingClientRect().height;
      shadow.host.style.setProperty("top", `${Math.max(8, Math.min(rect.bottom + 10, innerHeight - height - 8))}px`, "important");
    };
    reposition();
    request("LOOKUP_TERM", { text }).then(insights => {
      const container = shadow.querySelector(".lookup"); if (!container.isConnected) return;
      container.replaceChildren();
      const add = (tag, className, value) => { const node = document.createElement(tag); node.className = className; node.textContent = value; container.append(node); };
      if (insights.phonetic) add("p", "phonetic", Insights.phoneticLabel(insights.phonetic));
      const parts = [...new Set((insights.meanings || []).map(m => Insights.partOfSpeechLabel(m.partOfSpeech)).filter(Boolean))];
      if (parts.length) add("small", "pos", parts.join(" / "));
      if (insights.tags?.length) {
        const tags = document.createElement("div"); tags.className = "tags"; tags.title = "ECDICT 参考词表标注，不等同于当年官方完整考试范围";
        insights.tags.forEach(tag => { const node = document.createElement("span"); node.textContent = tag.label; node.dataset.vocabularyTag = tag.code; tags.append(node); }); container.append(tags);
      }
      add("p", "translation", insights.meaning || "本地词典未收录，可在设置中开启在线补充。");
      if (insights.forms?.length) {
        add("p", "lookup-label", "词形变化");
        const forms = document.createElement("div"); forms.className = "forms";
        [{ label: "原形", text: insights.lemma || text }, ...insights.forms].forEach(f => {
          const row = document.createElement("div"), label = document.createElement("small"), value = document.createElement("span"); row.className = "form";
          label.textContent = f.label === "现在分词" ? "现在分词 / 动名词" : f.label; value.textContent = f.text; row.append(label, value); forms.append(row);
        }); container.append(forms);
      }
      if (insights.examples?.[0]) add("p", "example", insights.examples[0].text);
      if (insights.phrases?.length) add("small", "phrases", insights.phrases.slice(0, 3).map(p => p.text).join(" · "));
      add("p", "lookup-label", "查阅官方词典");
      const links = document.createElement("div"); links.className = "dict-links";
      Insights.dictionaryLinks(insights.lemma || text).forEach(d => { const a = document.createElement("a"); a.textContent = d.name + " ↗"; a.title = d.fullName + " 官方网站"; a.href = d.url; a.target = "_blank"; a.rel = "noopener noreferrer"; links.append(a); }); container.append(links);
      if (insights.sources?.length) add("small", "origin", insights.sources.map(s => s.name).join(" / "));
      reposition();
    }).catch(error => { const container = shadow.querySelector(".lookup"); if (container.isConnected) { container.textContent = error.message; reposition(); } });
  }
  function scheduleHover() {
    clearTimeout(hoverTimer);
    if (!enabled || hoverMode === "off" || !lastPoint || (hoverMode !== "auto" && !altHeld)) return;
    if (!window.getSelection()?.isCollapsed) return;
    const point = { ...lastPoint };
    hoverTimer = setTimeout(() => {
      if (!enabled || hoverMode === "off" || (hoverMode !== "auto" && !altHeld)) return;
      if (!window.getSelection()?.isCollapsed) return;
      const found = globalThis.WordTrailCapture.rangeAtPoint(point.x, point.y); if (!found) return;
      const element = found.range.startContainer.parentElement;
      if (["chrome-extension:", "moz-extension:"].includes(location.protocol) && location.pathname.endsWith("/pdf.html") && !element?.closest(".textLayer")) return;
      if (captured?.mode === "hover" && lastHoverRange?.startContainer === found.range.startContainer && lastHoverRange?.startOffset === found.range.startOffset && captured.text === found.text) return;
      showCandidate(found.text, source(found), found.range.getBoundingClientRect(), "hover");
      lastHoverRange = found.range.cloneRange();
    }, hoverMode === "auto" ? 700 : 350);
  }
  document.addEventListener("pointermove", event => {
    if (event.pointerType && event.pointerType !== "mouse") return;
    if (host && event.composedPath().includes(host)) { clearTimeout(hoverTimer); return; }
    lastPoint = { x: event.clientX, y: event.clientY }; altHeld = event.altKey; scheduleHover();
  }, { passive: true });
  document.addEventListener("pointerup", event => {
    if (host && event.composedPath().includes(host)) return;
    setTimeout(show, 25);
  });
  document.addEventListener("pointerdown", event => { if (host && !event.composedPath().includes(host)) hide(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") hide();
    if (event.key === "Alt" && !event.repeat && !event.target?.closest?.("input,textarea,select,[contenteditable]:not([contenteditable='false'])")) { altHeld = true; scheduleHover(); }
  });
  document.addEventListener("keyup", event => { if (event.key === "Alt") { altHeld = false; clearTimeout(hoverTimer); } if (event.key === "Shift" && !event.composedPath().includes(host)) show(); });
  window.addEventListener("blur", () => { altHeld = false; clearTimeout(hoverTimer); });
  document.documentElement.addEventListener("pointerleave", () => clearTimeout(hoverTimer));
  document.addEventListener("scroll", event => { if (!host || !event.composedPath().includes(host)) { hide(); lastPoint = null; } }, { passive: true, capture: true });
  window.addEventListener("resize", hide, { passive: true });
})();
