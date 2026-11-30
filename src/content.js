(function () {
  "use strict";
  if (globalThis.__wordtrailCapture) return;
  globalThis.__wordtrailCapture = true;
  const api = globalThis.browser || globalThis.chrome;
  if (!api?.runtime?.id) return;
  let enabled = true, host = null, captured = null, contextCapture = null;
  const request = async (type, payload = {}) => {
    const result = await api.runtime.sendMessage({ ...payload, type, channel: "wordtrail" });
    if (!result?.ok) throw new Error(result?.error || "无法连接拾词，请刷新页面后重试。");
    return result.data;
  };
  request("GET_STATE").then(s => { enabled = s.settings.selectionEnabled; }).catch(() => {});
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes["wordtrail.data.v1"]?.newValue) {
      enabled = changes["wordtrail.data.v1"].newValue.settings.selectionEnabled;
      if (!enabled) hide();
    }
  });
  function hide() { host?.remove(); host = null; captured = null; }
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
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const saved = { text, source: source(selection) }; hide(); captured = saved;
    host = document.createElement("div"); host.id = "wordtrail-capture";
    host.style.cssText = `all:initial!important;position:fixed!important;z-index:2147483647!important;left:${Math.max(8, Math.min(rect.left, innerWidth - 304))}px!important;top:${Math.max(8, Math.min(rect.bottom + 10, innerHeight - 210))}px!important;`;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      :host{color-scheme:light}*{box-sizing:border-box}.panel{width:288px;background:#fffef9;color:#263c33;border:1px solid #d9e2d9;border-radius:16px;box-shadow:0 12px 44px #152f282b;padding:16px;font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      header{display:flex;align-items:center;gap:8px;margin-bottom:10px}.brand{color:#477563;font-size:11px;letter-spacing:2px}.term{font:600 21px/1.3 Georgia,serif;overflow-wrap:anywhere;flex:1}button{font:inherit;cursor:pointer;border:0;border-radius:8px}.close{background:transparent;color:#76867c;padding:2px 7px;font-size:20px}input{display:block;background:#f4f6ef;border:1px solid #dfe5dc;border-radius:8px;padding:10px;width:100%;font:inherit;color:#263c33;outline-color:#36735d}.actions{display:flex;align-items:center;gap:8px;margin-top:12px}.save{background:#26705d;color:white;padding:9px 16px;flex:1}.book{background:transparent;color:#43715f;padding:7px 4px}.status{font-size:11px;color:#697e72;display:block;margin-top:10px;min-height:16px}.save:disabled{opacity:.65;cursor:default}
      .panel{max-height:min(450px,calc(100vh - 32px));overflow:auto}.lookup{color:#536a59;font-size:12px;white-space:pre-wrap;max-height:180px;overflow:auto}.lookup p{margin:5px 0}.lookup small{display:block;font-size:10px;color:#8b9c87}.lookup .forms{color:#71896e;font-size:10px}.lookup .translation{line-height:1.8}.lookup .phonetic{color:#8c9b86;font:11px Georgia}.lookup .origin{font-size:9px;color:#99a68d}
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
    request("LOOKUP_TERM", { text }).then(insights => {
      const container = shadow.querySelector(".lookup"); if (!container.isConnected) return;
      container.replaceChildren();
      const add = (tag, className, value) => { const node = document.createElement(tag); node.className = className; node.textContent = value; container.append(node); };
      if (insights.phonetic) add("p", "phonetic", insights.phonetic);
      const parts = [...new Set((insights.meanings || []).map(m => m.partOfSpeech).filter(Boolean))];
      if (parts.length) add("small", "pos", parts.join(" / "));
      add("p", "translation", insights.meaning || "本地词典未收录，可在设置中开启在线补充。");
      if (insights.forms?.length) add("p", "forms", insights.forms.slice(0, 4).map(f => `${f.label} ${f.text}`).join(" · "));
      if (insights.examples?.[0]) add("p", "example", insights.examples[0].text);
      if (insights.phrases?.length) add("small", "phrases", insights.phrases.slice(0, 3).map(p => p.text).join(" · "));
      if (insights.sources?.length) add("small", "origin", insights.sources.map(s => s.name).join(" / "));
    }).catch(error => { const container = shadow.querySelector(".lookup"); if (container.isConnected) container.textContent = error.message; });
  }
  document.addEventListener("pointerup", event => {
    if (host && event.composedPath().includes(host)) return;
    setTimeout(show, 25);
  });
  document.addEventListener("pointerdown", event => { if (host && !event.composedPath().includes(host)) hide(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  document.addEventListener("keyup", event => { if (event.key === "Shift" && !event.composedPath().includes(host)) show(); });
  window.addEventListener("scroll", hide, { passive: true });
})();
