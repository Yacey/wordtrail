import { Core, api, send, escapeHtml as e, dateLabel, dueLabel, speak, download } from "./shared/client.mjs";
const $ = selector => document.querySelector(selector);
let state, currentWord = null, revealed = false, editing = null, filter = "all", query = "", sessionCount = 0, toastTimer;
const main = $("#main");
function toast(message) { clearTimeout(toastTimer); $("#toast").textContent = message; $("#toast").hidden = false; toastTimer = setTimeout(() => $("#toast").hidden = true, 4500); }
function view() { return ["review", "library", "settings"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "review"; }
function sourceHtml(source, word = "", details = false) {
  let quote = e(source.context || "这条记录尚未保留原句，可在下次遇到时补充收藏。");
  if (word && source.context) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Match before escaping, so markup never comes from a page or an import.
    const parts = source.context.split(new RegExp(`(${escaped})`, "ig"));
    quote = parts.map((part, i) => i % 2 ? `<mark>${e(part)}</mark>` : e(part)).join("");
  }
  const label = `${source.kind === "pdf" ? "PDF" : "网页"} · ${source.title || (source.url ? new URL(source.url).hostname : "手动记录")}${source.page ? ` · 第 ${source.page} 页` : ""}`;
  const link = source.url ? `<a href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e(label)} ↗</a>` : e(label);
  const body = `<div class="quote">${quote}</div><div class="source-label">${link}</div>`;
  return details ? `<details class="source-detail"><summary>${e(label)}</summary>${body}</details>` : body;
}
function header(eyebrow, title, subtitle, action = "") {
  const date = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(Date.now());
  return `<div class="topline"><span>${e(date)} · 今天也记住一点</span><span class="tag">A LITTLE, EVERY DAY</span></div><div class="page-title"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>`;
}
function render() {
  if (!state) return;
  const stats = Core.stats(state); $("#nav-due").textContent = stats.due;
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("active", a.dataset.nav === view()));
  if (view() === "review") renderReview(stats);
  else if (view() === "library") renderLibrary();
  else renderSettings();
}
function renderReview(stats) {
  const due = state.words.filter(w => w.dueAt <= Date.now()).sort((a, b) => a.dueAt - b.dueAt);
  const existing = due.find(w => w.id === currentWord?.id);
  if (!existing || existing.version !== currentWord?.version) { currentWord = due[0] || null; revealed = false; }
  else currentWord = existing;
  const w = currentWord;
  let card;
  if (!w) {
    const next = state.words.filter(x => x.dueAt > Date.now()).sort((a, b) => a.dueAt - b.dueAt)[0];
    card = `<div class="empty"><div class="sprout">❧</div><h2>${stats.total ? "这一轮，记住了。" : "从遇见的第一个词开始"}</h2><p>${stats.total ? `今天已复习 ${stats.reviewedToday} 个词。<br>给记忆留一点时间，下一次再见。` : "在网页上选中英语单词，点「收藏到拾词」。<br>读 PDF 时，使用左侧的 PDF 阅读器。"}</p>${next ? `<p class="next-due">下一次复习：${e(dueLabel(next.dueAt))}</p>` : ""}<button class="button soft" id="add-word">＋ 手动收藏一个词</button></div>`;
  } else {
    const source = w.sources[0];
    card = `<div class="card-meta"><span>回想一下，再看答案</span><span class="pill">${w.stage === 0 ? "初次记忆" : w.stage >= state.settings.schedule.length ? "长期巩固" : `第 ${w.stage} 阶段`}</span></div><div class="word-line"><h2 class="review-word">${e(w.text)}</h2><button class="icon-button" id="speak" aria-label="朗读单词" title="系统英语发音">♬</button></div><p class="review-hint">它是什么意思？试着在原句里回想。</p>${source ? sourceHtml(source, w.text) : '<div class="quote">从你的单词本出发，为它想一个例句吧。</div>'}${revealed ? `<div class="answer"><p class="meaning">${e(w.meaning || "还没有释义，点下方「编辑」补充。")}</p>${w.note ? `<p class="note">${e(w.note)}</p>` : ""}<div class="source-label"><a href="https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${encodeURIComponent(w.key)}" target="_blank" rel="noopener noreferrer">去剑桥词典查释义 ↗</a><button class="text-button review-edit" id="edit-current">编辑释义与语境</button></div></div><div class="review-actions"><button class="button danger" data-grade="again"><span>1 忘记了<small>10 分钟后</small></span></button><button class="button ghost" data-grade="hard"><span>2 有点模糊<small>明天再见</small></span></button><button class="button soft" data-grade="good"><span>3 记得<small>${e(dueLabel(Core.scheduleReview(w, "good", Date.now(), state.settings).dueAt))}</small></span></button></div>` : '<div class="review-actions"><button class="button primary" id="reveal">看看释义 <span>↵</span></button></div>'}`;
  }
  const doneRatio = stats.reviewedToday + stats.due ? stats.reviewedToday / (stats.reviewedToday + stats.due) : 0;
  main.innerHTML = header("YOUR DAILY PRACTICE", "把读过的，变成记住的。", "不用一次记住所有。今天，再和这些单词见一面。") +
    `<div class="stats"><div class="stat"><small>现在待复习</small><strong>${stats.due}<span>个词</span></strong></div><div class="stat"><small>今天已复习</small><strong>${stats.reviewedToday}<span>个词</span></strong></div><div class="stat"><small>今天新遇见</small><strong>${stats.newToday}<span>个词</span></strong></div><div class="stat"><small>累计收藏</small><strong>${stats.total}<span>个词</span></strong></div></div><div class="section-head"><h2>今日的记忆片刻</h2><small>${sessionCount ? `本次完成 ${sessionCount} 次回想` : "不赶进度，只留印象"}</small></div><div class="review-layout"><section><div class="review-card">${card}</div>${w ? `<p class="keyboard-hint">${revealed ? "按 1 / 2 / 3 选择记忆程度" : "按空格或 Enter 查看释义"} · 按 E 编辑</p>` : ""}</section><aside class="review-aside"><div class="aside-card"><h3>让记忆，在间隔中生长</h3><div class="schedule">${state.settings.schedule.map((n, i) => `<span class="${w && i < w.stage ? "reached" : ""}">${n} 天</span>`).join("")}</div><p>顺利记住时，按这些节点逐步拉开间隔。忘记了，就再靠近一点。</p><a class="tiny-link" href="#settings">了解与调整复习节奏 ↗</a><div class="progress-track"><span style="width:${Math.round(doneRatio * 100)}%"></span></div><div class="review-footer"><span>今天的回想</span><span>${stats.reviewedToday} / ${stats.reviewedToday + stats.due}</span></div></div><p class="aside-caption">保留单词，也保留遇见它的那句话。<br>语境，会成为记忆的线索。</p></aside></div>`;
  $("#reveal")?.addEventListener("click", () => { revealed = true; render(); });
  $("#speak")?.addEventListener("click", () => { if (!speak(w.text)) toast("当前浏览器没有可用的语音功能。"); });
  $("#edit-current")?.addEventListener("click", () => editWord(w));
  $("#add-word")?.addEventListener("click", () => editWord());
  main.querySelectorAll("[data-grade]").forEach(b => b.addEventListener("click", () => grade(b.dataset.grade)));
}
async function grade(value) {
  if (!currentWord || !revealed) return;
  const word = currentWord; main.querySelectorAll("[data-grade]").forEach(b => b.disabled = true);
  try {
    const result = await send("REVIEW_WORD", { id: word.id, grade: value, expectedVersion: word.version });
    sessionCount++; currentWord = null; revealed = false;
    await refresh(); toast(`已记录 · 下次${dueLabel(result.word.dueAt)}`);
  } catch (err) { await refresh(); toast(err.message); }
}
function renderLibrary() {
  main.innerHTML = header("YOUR WORD COLLECTION", "每一个词，都有来处。", "留住它的意思，也留住第一次读懂它的那一刻。", '<button class="button primary" id="add-word">＋ 收藏新词</button>') +
    `<div class="toolbar"><input class="search" id="search" placeholder="搜索单词、释义或原句…" aria-label="搜索单词" value="${e(query)}"><div class="filters">${[["all", "全部"], ["due", "待复习"], ["learning", "记忆中"], ["longterm", "长期巩固"]].map(([v, label]) => `<button data-filter="${v}" class="${filter === v ? "active" : ""}">${label}</button>`).join("")}</div></div><div class="word-table"><div class="table-head"><span>单词</span><span>释义 / 记忆提示</span><span class="due-cell">下次复习</span><span class="stage-cell">来源</span><span>管理</span></div><div id="word-rows"></div></div><p class="count-note" id="count-note"></p>`;
  renderRows(); $("#add-word").onclick = () => editWord();
  $("#search").oninput = event => { query = event.target.value; renderRows(); };
  main.querySelectorAll("[data-filter]").forEach(b => b.onclick = () => { filter = b.dataset.filter; renderLibrary(); });
}
function renderRows() {
  const needle = query.toLowerCase();
  const words = state.words.filter(w => {
    if (filter === "due" && w.dueAt > Date.now()) return false;
    if (filter === "learning" && w.stage >= state.settings.schedule.length) return false;
    if (filter === "longterm" && w.stage < state.settings.schedule.length) return false;
    return `${w.text} ${w.meaning} ${w.note} ${w.sources.map(s => s.context + " " + s.title).join(" ")}`.toLowerCase().includes(needle);
  }).sort((a, b) => b.createdAt - a.createdAt);
  $("#word-rows").innerHTML = words.length ? words.map(w => `<div class="word-row"><span class="term">${e(w.text)}</span><span class="meaning-cell" title="${e(w.meaning)}">${e(w.meaning || "待补充释义")}</span><span class="due-cell ${w.dueAt <= Date.now() ? "is-due" : ""}">${e(dueLabel(w.dueAt))}</span><span class="stage-cell"><span class="pill">${w.sources.some(s => s.kind === "pdf") ? "PDF" : w.sources.length ? "网页" : "手动"}${w.sources.length > 1 ? ` · ${w.sources.length}` : ""}</span></span><div class="row-actions"><button class="text-button" data-edit="${e(w.id)}">查看</button><button class="text-button delete" data-delete="${e(w.id)}">移除</button></div></div>`).join("") : '<div class="plain-empty">这里还没有单词。换个关键词，或去阅读中遇见一些新词。</div>';
  $("#count-note").textContent = `显示 ${words.length} / ${state.words.length} 个词 · 同一个词的多个出处会保存在一起`;
  main.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editWord(state.words.find(w => w.id === b.dataset.edit)));
  main.querySelectorAll("[data-delete]").forEach(b => b.onclick = async () => {
    const dialog = $("#delete-dialog"); dialog.returnValue = "cancel"; dialog.showModal();
    dialog.addEventListener("close", async () => {
      if (dialog.returnValue !== "delete") return;
      try { await send("DELETE_WORD", { id: b.dataset.delete }); await refresh(); toast("已移除单词。"); } catch (err) { toast(err.message); }
    }, { once: true });
  });
}
function renderSettings() {
  const s = state.settings;
  main.innerHTML = header("MAKE IT YOUR RHYTHM", "找到适合自己的节奏。", "复习不必机械。根据记忆的反馈，让下一次相遇刚刚好。") +
  `<div class="settings-grid"><section class="settings-panel"><h2>间隔复习计划</h2><p>默认节点为首次记忆后的第 1、2、4、7、15、30 天。连续选择「记得」时，间隔依次为 1、1、2、3、8、15 天。</p><form id="settings-form"><label>复习节点 · 累计天数<input id="schedule" required value="${s.schedule.join(", ")}"></label><label>完成所有节点后，每隔多少天巩固<input id="maintenance" type="number" min="1" max="365" value="${s.maintenanceDays}" required></label><div class="switch-row"><input id="selection-enabled" type="checkbox" ${s.selectionEnabled ? "checked" : ""}><label for="selection-enabled">在网页和 PDF 阅读器中显示划词收藏框</label></div><p class="small-note">关闭浮窗后，网页右键收藏依然可用。</p><div class="switch-row" style="margin-top:24px"><input id="reminder-enabled" type="checkbox" ${s.reminderEnabled ? "checked" : ""}><label for="reminder-enabled">每天提醒我复习</label></div><label>提醒起始时间（本地时间）<select id="reminder-hour">${Array.from({ length: 24 }, (_, i) => `<option value="${i}" ${i === s.reminderHour ? "selected" : ""}>${String(i).padStart(2, "0")}:00</option>`).join("")}</select></label><p class="form-error" id="settings-error" role="alert"></p><button class="button primary" type="submit">保存设置</button></form><div class="help-box"><strong>记忆程度会改变下一次复习</strong><br>忘记：回到起点，10 分钟后再见。<br>模糊：停留在当前阶段，明天再见。<br>记得：进入下一阶段，按节点差值安排。<br>逾期后从实际复习时间重新计时，已有到期时间不会因修改计划立即改变。<br><br>这是一套参考遗忘规律的间隔复习计划，并非对个人记忆效果的保证。提醒需要浏览器运行，并获得系统通知许可。</div></section><div><section class="settings-panel"><h2>让单词本有一份备份</h2><p>所有内容保存在当前浏览器的扩展存储中。导出 JSON 可完整保留出处、原句与复习进度，换浏览器时可重新导入。</p><div class="backup-actions"><button class="button soft" id="export-json">↓ 导出完整备份</button><button class="button ghost" id="import-json">↑ 导入备份</button><button class="button ghost" id="export-csv">↓ 导出词表 CSV</button></div><p class="small-note">导入会合并相同单词，采用较新的记录并保留来源。当前复习计划和提醒设置保持原值。CSV 用于阅读整理，不用于恢复进度。</p></section><section class="settings-panel"><h2>阅读、划词与语境</h2><p>网页：选中一个英语单词或短语，点「收藏到拾词」，也可用右键菜单收藏。</p><p>PDF：从插件内的 PDF 阅读器打开本地文件或在线 PDF，再划词收藏。记录包含文件名、页码和所在句子。</p><p>复习时会显示原句，并标出当前词。点单词本中的「查看」可看到全部出处。</p><a class="button ghost" href="pdf.html" target="_blank" rel="noopener">打开 PDF 阅读器 ↗</a><div class="help-box">拾词不自动上传单词或阅读内容。点击外部词典链接时，会打开对应网站查询该词。扫描版 PDF 需先识别成可选中的文字；加密文件需要你输入密码。</div></section></div></div>`;
  $("#reminder-enabled").onchange = async event => {
    if (!event.target.checked) return;
    try { if (!await api.permissions.request({ permissions: ["notifications"] })) { event.target.checked = false; toast("没有开启通知权限，仍可从插件角标查看待复习数量。"); } }
    catch (err) { event.target.checked = false; toast(err.message); }
  };
  $("#settings-form").onsubmit = async event => {
    event.preventDefault(); const error = $("#settings-error"); error.textContent = "";
    try {
      const settings = { schedule: $("#schedule").value.split(/[,，\s]+/).filter(Boolean).map(Number), maintenanceDays: Number($("#maintenance").value),
        selectionEnabled: $("#selection-enabled").checked, reminderEnabled: $("#reminder-enabled").checked, reminderHour: Number($("#reminder-hour").value) };
      Core.validateSettings(settings);
      await send("UPDATE_SETTINGS", { settings }); await refresh(); toast("复习节奏已保存。");
    } catch (err) { error.textContent = err.message; }
  };
  $("#export-json").onclick = () => {
    const backup = { format: "wordtrail-backup", version: 1, exportedAt: new Date().toISOString(), data: { settings: state.settings, words: state.words } };
    download(`拾词备份-${Core.localDate()}.json`, JSON.stringify(backup, null, 2), "application/json;charset=utf-8"); toast("备份已导出，请妥善保存。");
  };
  $("#import-json").onclick = () => $("#import-file").click();
  $("#export-csv").onclick = () => {
    const cell = v => { let t = String(v ?? ""); if (/^[\s]*[=+@-]/.test(t) || /^[\t\r\n]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    const rows = [["单词", "释义", "笔记", "出处类型", "出处标题", "页码", "链接", "所在整句", "下次复习", "阶段"]];
    for (const w of state.words) for (const s of w.sources.length ? w.sources : [{}]) rows.push([w.text, w.meaning, w.note, s.kind || "手动", s.title, s.page, s.url, s.context, new Date(w.dueAt).toISOString(), w.stage]);
    download(`拾词词表-${Core.localDate()}.csv`, "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  };
}
function editWord(word = null) {
  editing = word; $("#word-text").value = word?.text || ""; $("#word-text").readOnly = !!word;
  $("#word-meaning").value = word?.meaning || ""; $("#word-note").value = word?.note || "";
  $("#dialog-title").textContent = word ? word.text : "收藏一个新词";
  $("#word-sources").innerHTML = word?.sources.map(s => sourceHtml(s, word.text, true)).join("") || "";
  $("#word-error").textContent = ""; $("#word-dialog").showModal();
  (word ? $("#word-meaning") : $("#word-text")).focus();
}
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => $("#word-dialog").close());
$("#word-form").onsubmit = async event => {
  event.preventDefault(); const button = event.submitter; if (button) button.disabled = true;
  try {
    const fields = { meaning: $("#word-meaning").value, note: $("#word-note").value };
    if (editing) await send("UPDATE_WORD", { ...fields, id: editing.id, expectedVersion: editing.version });
    else await send("SAVE_WORD", { ...fields, text: $("#word-text").value });
    $("#word-dialog").close(); await refresh(); toast(editing ? "已保存单词。" : "已收藏，今天可以开始复习。");
  } catch (err) { $("#word-error").textContent = err.message; }
  finally { if (button) button.disabled = false; }
};
$("#import-file").onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("备份文件超过 20 MB，请先拆分整理。");
    const backup = JSON.parse(await file.text());
    const result = await send("IMPORT_BACKUP", { backup }); await refresh(); toast(`导入完成：新增 ${result.added} 个，合并 ${result.merged} 个词。`);
  } catch (err) { toast(err instanceof SyntaxError ? "文件不是有效的 JSON 备份。" : err.message); }
  event.target.value = "";
};
async function refresh() { state = await send("GET_STATE"); render(); }
window.addEventListener("hashchange", () => { revealed = false; render(); });
window.addEventListener("focus", () => { if (!$("dialog[open]") && !$("#settings-form")?.contains(document.activeElement)) refresh().catch(err => toast(err.message)); });
document.addEventListener("keydown", event => {
  if (view() !== "review" || $("dialog[open]") || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(document.activeElement?.tagName)) return;
  if (!revealed && [" ", "Enter"].includes(event.key) && currentWord) { event.preventDefault(); revealed = true; render(); }
  else if (revealed && ["1", "2", "3"].includes(event.key)) { event.preventDefault(); grade({ 1: "again", 2: "hard", 3: "good" }[event.key]); }
  else if (event.key.toLowerCase() === "e" && currentWord) editWord(currentWord);
});
// Minute updates make 10-minute relearning cards appear without reopening the page.
setInterval(() => { if (view() === "review" && !$("dialog[open]")) refresh().catch(() => {}); }, 60000);
refresh().then(() => { if (new URLSearchParams(location.search).has("captureError")) toast("右键选词未能收藏，请使用手动收藏或选择一个较短的英语词组。"); })
  .catch(err => { main.innerHTML = `<div class="empty"><h1>暂时无法打开单词本</h1><p>${e(err.message)}</p></div>`; });
