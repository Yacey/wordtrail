(function () {
  "use strict";
  if (globalThis.__wordtrailCapture) return;
  globalThis.__wordtrailCapture = true;
  const api = globalThis.browser || globalThis.chrome;
  if (!api?.runtime?.id) return;
  const Insights = globalThis.WordTrailInsights;
  const Core = globalThis.WordTrail, Speech = globalThis.WordTrailSpeech;
  let enabled = true, hoverMode = "alt", host = null, captured = null, contextCapture = null;
  let hoverTimer, lastPoint = null, altHeld = false, lastHoverRange = null;
  let panelObserver = null, repositionPopup = null;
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
  function hide() { clearTimeout(hoverTimer); panelObserver?.disconnect(); panelObserver = null; repositionPopup = null; if (host) Speech.stop(); host?.remove(); host = null; captured = null; lastHoverRange = null; }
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
    try {
      const { text } = Core.normalizeTerm(selection.toString());
      showCandidate(text, source(selection), selection.getRangeAt(0).getBoundingClientRect(), "selection");
    } catch { hide(); }
  }
  function showCandidate(text, source, rect, mode) {
    const saved = { text, source, mode }; hide(); captured = saved;
    host = document.createElement("div"); host.id = "wordtrail-capture";
    const sentence = Core.selectionKind(text) === "sentence", width = sentence ? 400 : 336;
    host.style.cssText = `all:initial!important;position:fixed!important;z-index:2147483647!important;left:${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px!important;top:${Math.max(8, Math.min(rect.bottom + 10, innerHeight - 210))}px!important;`;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      :host{color-scheme:light}*{box-sizing:border-box}.panel{width:min(288px,calc(100vw - 16px));background:#fffef9;color:#263c33;border:1px solid #d9e2d9;border-radius:16px;box-shadow:0 12px 44px #152f282b;padding:16px;font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      header{display:flex;align-items:center;gap:8px;margin-bottom:10px}.brand{color:#477563;font-size:11px;letter-spacing:2px}.term{font:600 21px/1.3 Georgia,serif;overflow-wrap:anywhere;flex:1}button{font:inherit;cursor:pointer;border:0;border-radius:8px}.close{background:transparent;color:#76867c;padding:2px 7px;font-size:20px}input{display:block;background:#f4f6ef;border:1px solid #dfe5dc;border-radius:8px;padding:10px;width:100%;font:inherit;color:#263c33;outline-color:#36735d}.actions{display:flex;align-items:center;gap:8px;margin-top:12px}.save{background:#26705d;color:white;padding:9px 16px;flex:1}.book{background:transparent;color:#43715f;padding:7px 4px}.status{font-size:11px;color:#697e72;display:block;margin-top:10px;min-height:16px}.save:disabled{opacity:.65;cursor:default}
      .panel{max-height:min(560px,calc(100vh - 32px));overflow:auto}.lookup{color:#536a59;font-size:12px;white-space:pre-wrap;max-height:330px;overflow:auto}.lookup p{margin:5px 0}.lookup small{display:block;font-size:10px;color:#8b9c87}.lookup .forms{color:#71896e;font-size:10px}.lookup .translation{line-height:1.8}.lookup .phonetic{color:#6d896b;font:13px Georgia}.lookup .origin{font-size:9px;color:#99a68d}.lookup .tags{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}.tags span{background:#e8efdb;color:#6d8454;border-radius:5px;font-size:10px;padding:2px 6px}.forms .form{display:flex;gap:8px;margin:4px 0}.forms .form small{min-width:90px;font-size:9px}.dict-links{display:flex;gap:9px;flex-wrap:wrap;margin:8px 0}.dict-links a{font-size:10px;color:#577951;text-decoration:none}.lookup .lookup-label{font-size:10px;font-weight:600;margin-top:10px;color:#789267}
      .panel{width:min(${width}px,calc(100vw - 16px));max-height:min(600px,calc(100vh - 32px));display:flex;flex-direction:column;overflow:hidden}header{flex:none}.term{min-width:0}.sentence-title{font:600 17px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.save{flex:none;font-size:11px;padding:7px 9px;white-space:nowrap}.lookup{flex:1;min-height:0;max-height:430px;overflow:auto;overflow-wrap:anywhere}.actions{flex:none;justify-content:flex-end;margin-top:5px}.book{font-size:11px}.status{flex:none}.pronunciation{display:flex;align-items:center;gap:9px;margin:5px 0}.pronunciation .phonetic{margin:0}.speak{background:#edf2e5;color:#426f50;padding:4px 8px;font-size:12px}.speak[aria-pressed=true]{background:#d7e6cb}.selected-text{font:14px/1.75 Georgia;color:#4d6756;border-left:2px solid #c6d6b9;padding-left:10px}.analysis{margin-top:14px;border-top:1px solid #e3e9da;padding-top:8px}.analysis dl{margin:7px 0}.analysis dt{font-size:11px;font-weight:600;color:#627f53}.analysis dd{margin:3px 0 9px;font-size:11px}.lookup .notice{color:#88734f;font-size:11px}.open-settings{background:#e8efdc;color:#4f7344;padding:7px 10px;margin:6px 0}button:focus-visible,a:focus-visible{outline:2px solid #6d967b;outline-offset:2px}
      ${globalThis.WordTrailSyntaxUI.styles}.analyze-sentence{font:inherit;font-size:11px;background:#e7efdc;color:#416d48;padding:8px 10px;margin-top:10px}.analyze-sentence:disabled{opacity:.6}.syntax-error{font-size:11px;color:#95664c}.syntax-settings-link{background:none;color:#708c5f;padding:5px;font-size:10px}
      .panel{max-height:min(570px,calc(100vh - 32px))}.lookup{max-height:456px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#b5c8af transparent;padding-right:6px}.lookup::-webkit-scrollbar{width:6px}.lookup::-webkit-scrollbar-track{background:transparent}.lookup::-webkit-scrollbar-thumb{background:#b5c8af;border-radius:8px}.lookup::-webkit-scrollbar-thumb:hover{background:#8fa78a}.status:empty,.syntax-error:empty{display:none}.lookup:focus-visible{outline:2px solid #73947a;outline-offset:2px}.learning-block{border-top:1px solid #dce5d5;margin-top:12px;padding-top:7px}.lookup .example-translation{font-size:11px;color:#7c8f73;line-height:1.7}
      </style><div class="panel" role="dialog" aria-label="收藏到拾词"><header><span class="term"></span><button class="save" title="收藏当前文字及出处">＋ 收藏到拾词</button><button class="close" title="关闭" aria-label="关闭">×</button></header><div class="lookup" aria-live="polite" tabindex="0" role="region" aria-label="释义与句子分析">正在查询释义…</div><span class="status" role="status"></span><div class="actions"><button class="book">单词本 ↗</button></div></div>`;
    shadow.querySelector(".term").textContent = sentence ? "句子翻译" : text;
    if (sentence) shadow.querySelector(".term").classList.add("sentence-title");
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
      shadow.host.style.setProperty("left", `${Math.max(8, Math.min(rect.left, innerWidth - Math.min(width, innerWidth - 16) - 8))}px`, "important");
      shadow.host.style.setProperty("top", `${Math.max(8, Math.min(rect.bottom + 10, innerHeight - height - 8))}px`, "important");
    };
    repositionPopup = reposition;
    panelObserver = new ResizeObserver(reposition);
    panelObserver.observe(shadow.querySelector(".panel"));
    reposition();
    const render = insights => {
      const container = shadow.querySelector(".lookup"); if (!container.isConnected) return;
      container.replaceChildren();
      if (insights.kind === "sentence") { shadow.querySelector(".term").textContent = "句子翻译"; shadow.querySelector(".term").classList.add("sentence-title"); }
      const add = (tag, className, value) => { const node = document.createElement(tag); node.className = className; node.textContent = value; container.append(node); };
      if (insights.kind === "sentence") add("p", "selected-text", text);
      const pronunciation = document.createElement("div"); pronunciation.className = "pronunciation";
      if (insights.phonetic) { const phonetic = document.createElement("span"); phonetic.className = "phonetic"; phonetic.textContent = Insights.phoneticLabel(insights.phonetic); pronunciation.append(phonetic); }
      const speaker = document.createElement("button"); speaker.className = "speak"; speaker.textContent = "🔊";
      speaker.title = insights.kind === "sentence" ? "朗读选中句子" : "朗读单词"; speaker.setAttribute("aria-label", speaker.title); speaker.setAttribute("aria-pressed", "false");
      speaker.onclick = () => {
        if (speaker.getAttribute("aria-pressed") === "true") { Speech.stop(); return; }
        const reset = () => { speaker.setAttribute("aria-pressed", "false"); speaker.textContent = "🔊"; };
        speaker.setAttribute("aria-pressed", "true"); speaker.textContent = "■";
        Speech.speak(text, { onEnd: reset, onError: error => { reset(); shadow.querySelector(".status").textContent = error?.message || "暂时无法朗读，请检查浏览器或系统中的英语语音。"; } });
      };
      pronunciation.append(speaker); container.append(pronunciation);
      const parts = [...new Set((insights.meanings || []).map(m => Insights.partOfSpeechLabel(m.partOfSpeech)).filter(Boolean))];
      if (parts.length) add("small", "pos", parts.join(" / "));
      if (insights.tags?.length) {
        const tags = document.createElement("div"); tags.className = "tags"; tags.title = "ECDICT 参考词表标注，不等同于当年官方完整考试范围";
        insights.tags.forEach(tag => { const node = document.createElement("span"); node.textContent = tag.label; node.dataset.vocabularyTag = tag.code; tags.append(node); }); container.append(tags);
      }
      add("p", "translation", insights.meaning || (insights.kind === "sentence" ? insights.needsOnline ? "开启在线翻译后显示整句译文。" : "暂未获得译文，可稍后重试。" : "本地词典暂无此词，可开启在线翻译补充。"));
      if (insights.message) add("p", "notice", insights.message);
      if (insights.needsOnline || (!insights.meaning && insights.kind !== "sentence")) {
        const settings = document.createElement("button"); settings.className = "open-settings"; settings.textContent = "设置在线翻译 ↗";
        settings.onclick = () => request("OPEN_APP", { view: "settings" }).catch(error => { shadow.querySelector(".status").textContent = error.message; }); container.append(settings);
      }
      if (insights.kind === "sentence") {
        const analysis = document.createElement("section"); analysis.className = "analysis";
        const title = document.createElement("p"); title.textContent = "简要句子分析"; title.className = "lookup-label"; analysis.append(title);
        const list = document.createElement("dl");
        (insights.analysis || []).forEach(item => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = item.label; dd.textContent = item.text; list.append(dt, dd); });
        analysis.append(list); const note = document.createElement("small"); note.textContent = "本地规则提供阅读线索，复杂嵌套与歧义需结合语境判断。"; analysis.append(note); container.append(analysis);
        const results = document.createElement("div"), control = document.createElement("button"), settings = document.createElement("button"), error = document.createElement("p");
        results.className = "professional-syntax"; error.className = "syntax-error"; error.setAttribute("role", "status");
        control.className = "analyze-sentence"; control.textContent = "使用所选服务分析句子";
        settings.className = "syntax-settings-link"; settings.textContent = "选择分析服务 ↗";
        settings.onclick = () => request("OPEN_APP", { view: "settings" }).catch(err => { error.textContent = err.message; });
        request("GET_SYNTAX_STATUS").then(config => { if (control.isConnected) control.textContent = `分析句子 · ${config.name}`; }).catch(() => {});
        control.onclick = async () => {
          control.disabled = true; error.textContent = ""; const label = control.textContent; control.textContent = "正在分析…";
          try { const data = await request("ANALYZE_SENTENCE", { text }); if (!results.isConnected) return;
            results.innerHTML = globalThis.WordTrailSyntaxUI.html(data.syntax); analysis.hidden = true;
          } catch (err) { if (error.isConnected) error.textContent = err.message; }
          finally { control.disabled = false; control.textContent = label; reposition(); }
        };
        container.append(control, settings, error, results);
      }
      if (insights.forms?.length) {
        add("p", "lookup-label", "词形变化");
        const forms = document.createElement("div"); forms.className = "forms";
        [{ label: "原形", text: insights.lemma || text }, ...insights.forms].forEach(f => {
          const row = document.createElement("div"), label = document.createElement("small"), value = document.createElement("span"); row.className = "form";
          label.textContent = f.label === "现在分词" ? "现在分词 / 动名词" : f.label; value.textContent = f.text; row.append(label, value); forms.append(row);
        }); container.append(forms);
      }
      if (insights.examples?.[0]) {
        const section = document.createElement("section"); section.className = "example-section learning-block";
        const title = document.createElement("p"); title.className = "lookup-label"; title.textContent = "例句与译文";
        const example = document.createElement("p"); example.className = "example"; example.textContent = insights.examples[0].text;
        const translation = document.createElement("p"); translation.className = "example-translation"; translation.textContent = insights.examples[0].translation || "此例句暂无译文，开启在线补充后可获取。";
        section.append(title, example, translation); container.append(section);
      }
      if (insights.phrases?.length) { add("p", "lookup-label learning-block", "相关词组"); add("small", "phrases", insights.phrases.slice(0, 3).map(p => p.text).join(" · ")); }
      if (insights.kind !== "sentence") { add("p", "lookup-label", "查阅官方词典");
      const links = document.createElement("div"); links.className = "dict-links";
      Insights.dictionaryLinks(insights.lemma || text).forEach(d => { const a = document.createElement("a"); a.textContent = d.name + " ↗"; a.title = d.fullName + " 官方网站"; a.href = d.url; a.target = "_blank"; a.rel = "noopener noreferrer"; links.append(a); }); container.append(links); }
      if (insights.sources?.length) add("small", "origin", insights.sources.map(s => s.name).join(" / "));
      reposition();
    };
    request("LOOKUP_TERM", { text }).then(render).catch(error => { const container = shadow.querySelector(".lookup"); if (container.isConnected) { container.textContent = error.message; reposition(); } });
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
  document.addEventListener("scroll", event => {
    if (!host || !event.composedPath().includes(host)) { clearTimeout(hoverTimer); lastPoint = null; }
  }, { passive: true, capture: true });
  window.addEventListener("resize", () => { clearTimeout(hoverTimer); lastPoint = null; repositionPopup?.(); }, { passive: true });
})();
