import { Core, api, send, escapeHtml as e, dateLabel, dueLabel, speak, download } from "./shared/client.mjs";
import { learningHtml } from "./shared/learning-ui.mjs";
import "./shared/syntax.js";
import "./shared/speech-service.js";
const $ = selector => document.querySelector(selector);
let state, currentWord = null, revealed = false, editing = null, filter = "all", query = "", sessionCount = 0, toastTimer, vocabularyFilter = "all";
let lookupConfig = { onlineEnabled: false, provider: "edge", region: "", keyConfigured: false }, meaningEdited = false, lookupSequence = 0, lookupTimer;
let syntaxConfig = { provider: "local", stanzaUrl: "http://127.0.0.1:8765", keyConfigured: false, tokenConfigured: false }, dialogInsights = null;
let speechConfig = { provider: "system", region: "eastasia", voice: "en-US-JennyNeural", rate: 1, keyConfigured: false };
const main = $("#main");
globalThis.WordTrailSyntaxUI.mountStyles(document);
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
    card = `<div class="card-meta"><span>回想一下，再看答案</span><span class="pill">${w.stage === 0 ? "初次记忆" : w.stage >= state.settings.schedule.length ? "长期巩固" : `第 ${w.stage} 阶段`}</span></div><div class="word-line"><h2 class="review-word">${e(w.text)}</h2><button class="icon-button" id="speak" aria-label="朗读单词" title="使用已设置的英语声音朗读">♬</button></div><p class="review-hint">它是什么意思？试着在原句里回想。</p>${source ? sourceHtml(source, w.text) : '<div class="quote">从你的单词本出发，为它想一个例句吧。</div>'}${revealed ? `<div class="answer"><p class="meaning">${e(w.meaning || "释义尚未补全，点下方「查看学习线索」重试。")}</p>${w.note ? `<p class="note">${e(w.note)}</p>` : ""}<div class="review-learning">${learningHtml(w.insights, { compact: true, hideMeaning: true })}</div><div class="source-label"><a href="https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${encodeURIComponent(w.key)}" target="_blank" rel="noopener noreferrer">去剑桥词典查释义 ↗</a><button class="text-button review-edit" id="edit-current">查看学习线索</button></div></div><div class="review-actions"><button class="button danger" data-grade="again"><span>1 忘记了<small>10 分钟后</small></span></button><button class="button ghost" data-grade="hard"><span>2 有点模糊<small>明天再见</small></span></button><button class="button soft" data-grade="good"><span>3 记得<small>${e(dueLabel(Core.scheduleReview(w, "good", Date.now(), state.settings).dueAt))}</small></span></button></div>` : '<div class="review-actions"><button class="button primary" id="reveal">看看释义 <span>↵</span></button></div>'}`;
  }
  const doneRatio = stats.reviewedToday + stats.due ? stats.reviewedToday / (stats.reviewedToday + stats.due) : 0;
  main.innerHTML = header("YOUR DAILY PRACTICE", "把读过的，变成记住的。", "不用一次记住所有。今天，再和这些单词见一面。") +
    `<div class="stats"><div class="stat"><small>现在待复习</small><strong>${stats.due}<span>个词</span></strong></div><div class="stat"><small>今天已复习</small><strong>${stats.reviewedToday}<span>个词</span></strong></div><div class="stat"><small>今天新遇见</small><strong>${stats.newToday}<span>个词</span></strong></div><div class="stat"><small>累计收藏</small><strong>${stats.total}<span>个词</span></strong></div></div><div class="section-head"><h2>今日的记忆片刻</h2><small>${sessionCount ? `本次完成 ${sessionCount} 次回想` : "不赶进度，只留印象"}</small></div><div class="review-layout"><section><div class="review-card">${card}</div>${w ? `<p class="keyboard-hint">${revealed ? "按 1 / 2 / 3 选择记忆程度" : "按空格或 Enter 查看释义"} · 按 E 编辑</p>` : ""}</section><aside class="review-aside"><div class="aside-card"><h3>让记忆，在间隔中生长</h3><div class="schedule">${state.settings.schedule.map((n, i) => `<span class="${w && i < w.stage ? "reached" : ""}">${n} 天</span>`).join("")}</div><p>顺利记住时，按这些节点逐步拉开间隔。忘记了，就再靠近一点。</p><a class="tiny-link" href="#settings">了解与调整复习节奏 ↗</a><div class="progress-track"><span style="width:${Math.round(doneRatio * 100)}%"></span></div><div class="review-footer"><span>今天的回想</span><span>${stats.reviewedToday} / ${stats.reviewedToday + stats.due}</span></div></div><p class="aside-caption">保留单词，也保留遇见它的那句话。<br>语境，会成为记忆的线索。</p></aside></div>`;
  $("#reveal")?.addEventListener("click", () => { revealed = true; render(); });
  $("#speak")?.addEventListener("click", () => speak(w.text, { onError: error => toast(error?.message || "当前浏览器没有可用的语音功能。") }));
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
  main.innerHTML = header("YOUR WORD COLLECTION", "每一个词，都有来处。", "留住它的意思，也留住第一次读懂它的那一刻。", '<div class="library-actions"><button class="button ghost" id="library-transfer">导入 / 导出</button><button class="button primary" id="add-word">＋ 收藏新词</button></div>') +
    `<div class="toolbar"><input class="search" id="search" placeholder="搜索单词、释义或原句…" aria-label="搜索单词" value="${e(query)}"><select id="vocabulary-filter" aria-label="按词汇标签筛选"><option value="all">所有词表</option>${[["ky","考研"],["ielts","雅思"],["cet4","四级"],["cet6","六级"],["toefl","托福"],["gre","GRE"]].map(([code,label]) => `<option value="${code}" ${vocabularyFilter === code ? "selected" : ""}>${label}</option>`).join("")}</select><div class="filters">${[["all", "全部"], ["due", "待复习"], ["learning", "记忆中"], ["longterm", "长期巩固"]].map(([v, label]) => `<button data-filter="${v}" class="${filter === v ? "active" : ""}">${label}</button>`).join("")}</div></div><div class="word-table"><div class="table-head"><span>单词</span><span>释义 / 收藏时的原句</span><span class="due-cell">下次复习</span><span class="stage-cell">来源</span><span>管理</span></div><div id="word-rows"></div></div><p class="count-note" id="count-note"></p>`;
  renderRows(); $("#add-word").onclick = () => editWord();
  $("#library-transfer").onclick = () => $("#transfer-dialog").showModal();
  $("#vocabulary-filter").onchange = event => { vocabularyFilter = event.target.value; renderRows(); };
  $("#search").oninput = event => { query = event.target.value; renderRows(); };
  main.querySelectorAll("[data-filter]").forEach(b => b.onclick = () => { filter = b.dataset.filter; renderLibrary(); });
}
function contextPreview(word) {
  const source = word.sources.find(s => s.context);
  if (!source) return '<small class="context-missing">暂无阅读原句，可在下次遇见时划词补充。</small>';
  const label = `${source.title || (source.url ? new URL(source.url).hostname : "阅读出处")}${source.page ? ` · 第 ${source.page} 页` : ""}`;
  return `<div class="context-preview"><div class="context-snippet" title="${e(source.context)}">${highlightContext(source.context, word.text)}</div><small class="context-origin">${e(label)}${word.sources.length > 1 ? ` · 共 ${word.sources.length} 条出处` : ""}</small></div>`;
}
function highlightContext(text, word) {
  if (!word) return e(text);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${escaped})`, "ig")).map((part, i) => i % 2 ? `<mark>${e(part)}</mark>` : e(part)).join("");
}
function renderRows() {
  const needle = query.toLowerCase();
  const words = state.words.filter(w => {
    if (vocabularyFilter !== "all" && !w.insights?.tags?.some(t => t.code === vocabularyFilter)) return false;
    if (filter === "due" && w.dueAt > Date.now()) return false;
    if (filter === "learning" && w.stage >= state.settings.schedule.length) return false;
    if (filter === "longterm" && w.stage < state.settings.schedule.length) return false;
    return `${w.text} ${w.meaning} ${w.note} ${(w.insights?.tags || []).map(t => t.label).join(" ")} ${w.sources.map(s => s.context + " " + s.title).join(" ")}`.toLowerCase().includes(needle);
  }).sort((a, b) => b.createdAt - a.createdAt);
  $("#word-rows").innerHTML = words.length ? words.map(w => `<div class="word-row"><div class="word-cell"><span class="term">${e(w.text)}</span><div class="vocabulary-tags row-tags">${(w.insights?.tags || []).slice(0,4).map(t => `<span data-vocabulary-tag="${e(t.code)}">${e(t.label)}</span>`).join("")}</div></div><div class="meaning-cell"><span class="meaning-text" title="${e(w.meaning)}">${e(w.meaning || "待自动补全")}</span>${contextPreview(w)}</div><span class="due-cell ${w.dueAt <= Date.now() ? "is-due" : ""}">${e(dueLabel(w.dueAt))}</span><span class="stage-cell"><span class="pill">${w.sources.some(s => s.kind === "pdf") ? "PDF" : w.sources.length ? "网页" : "手动"}${w.sources.length > 1 ? ` · ${w.sources.length}` : ""}</span></span><div class="row-actions"><button class="text-button" data-edit="${e(w.id)}">查看</button><button class="text-button delete" data-delete="${e(w.id)}">移除</button></div></div>`).join("") : '<div class="plain-empty">这里还没有单词。换个关键词，或去阅读中遇见一些新词。</div>';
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
  `<div class="settings-grid"><section class="settings-panel"><h2>间隔复习计划</h2><p>默认节点为首次记忆后的第 1、2、4、7、15、30 天。连续选择「记得」时，间隔依次为 1、1、2、3、8、15 天。</p><form id="settings-form"><label>复习节点 · 累计天数<input id="schedule" required value="${s.schedule.join(", ")}"></label><label>完成所有节点后，每隔多少天巩固<input id="maintenance" type="number" min="1" max="365" value="${s.maintenanceDays}" required></label><div class="switch-row"><input id="selection-enabled" type="checkbox" ${s.selectionEnabled ? "checked" : ""}><label for="selection-enabled">在网页和 PDF 阅读器中显示划词与取词浮窗</label></div><p class="small-note">关闭浮窗后，网页右键收藏依然可用。</p><label>鼠标悬停取词<select id="hover-mode"><option value="alt" ${(s.hoverMode || "alt") === "alt" ? "selected" : ""}>按住 Alt / Option 后悬停（推荐）</option><option value="auto" ${s.hoverMode === "auto" ? "selected" : ""}>停留约 0.7 秒自动取词</option><option value="off" ${s.hoverMode === "off" ? "selected" : ""}>关闭悬停取词，仅使用划词</option></select></label><p class="small-note">按住 Alt（Mac 为 Option）并停留在单词上，无需选中文字。浮窗出现后可松开按键，再点击收藏。PDF 仅限插件阅读器的文字层。</p><div class="switch-row" style="margin-top:24px"><input id="reminder-enabled" type="checkbox" ${s.reminderEnabled ? "checked" : ""}><label for="reminder-enabled">每天提醒我复习</label></div><label>提醒起始时间（本地时间）<select id="reminder-hour">${Array.from({ length: 24 }, (_, i) => `<option value="${i}" ${i === s.reminderHour ? "selected" : ""}>${String(i).padStart(2, "0")}:00</option>`).join("")}</select></label><p class="form-error" id="settings-error" role="alert"></p><button class="button primary" type="submit">保存设置</button></form><div class="help-box"><strong>记忆程度会改变下一次复习</strong><br>忘记：回到起点，10 分钟后再见。<br>模糊：停留在当前阶段，明天再见。<br>记得：进入下一阶段，按节点差值安排。<br>逾期后从实际复习时间重新计时，已有到期时间不会因修改计划立即改变。<br><br>这是一套参考遗忘规律的间隔复习计划，并非对个人记忆效果的保证。提醒需要浏览器运行，并获得系统通知许可。</div></section><div><section class="settings-panel"><h2>让单词本有一份备份</h2><p>单词本只保存在当前浏览器，不会自动同步。卸载插件会清除本地数据，请先导出 JSON 备份。备份包含词形、例句、出处、原句与复习进度，可在其他浏览器中导入。</p><div class="backup-actions"><button class="button soft" id="export-json">↓ 导出完整备份</button><button class="button ghost" id="import-json">↑ 导入备份</button><button class="button ghost" id="export-csv">↓ 导出词表 CSV</button></div><p class="small-note">导入会合并相同单词，采用较新的记录并保留来源。当前复习计划和提醒设置保持原值。CSV 用于阅读整理，不用于恢复进度。</p></section><section class="settings-panel"><h2>阅读、划词与语境</h2><p>网页：选中单词或短语即可划词；按住 Alt / Option 悬停在单词上可直接取词。点「收藏到拾词」保留语境。</p><p>PDF：从插件内的 PDF 阅读器打开本地文件或在线 PDF，再划词收藏。记录包含文件名、页码和所在句子。</p><p>复习时会显示原句，并标出当前词。点单词本中的「查看」可看到全部出处。</p><a class="button ghost" href="pdf.html" target="_blank" rel="noopener">打开 PDF 阅读器 ↗</a><div class="help-box">默认使用随插件提供的本地词典。开启在线翻译后会发送选中的单词、短语或句子，以及待翻译的词典例句；单词查询不会附带周围原句，也不发送网址、PDF 文件或笔记。PDF 在插件内阅读，扫描版需先进行文字识别。</div></section></div></div>`;
  renderLookupSettings();
  renderSyntaxSettings();
  renderSpeechSettings();
  $("#reminder-enabled").onchange = async event => {
    if (!event.target.checked) return;
    try { if (!await api.permissions.request({ permissions: ["notifications"] })) { event.target.checked = false; toast("没有开启通知权限，仍可从插件角标查看待复习数量。"); } }
    catch (err) { event.target.checked = false; toast(err.message); }
  };
  $("#settings-form").onsubmit = async event => {
    event.preventDefault(); const error = $("#settings-error"); error.textContent = "";
    try {
      const settings = { schedule: $("#schedule").value.split(/[,，\s]+/).filter(Boolean).map(Number), maintenanceDays: Number($("#maintenance").value),
        selectionEnabled: $("#selection-enabled").checked, hoverMode: $("#hover-mode").value, reminderEnabled: $("#reminder-enabled").checked, reminderHour: Number($("#reminder-hour").value) };
      Core.validateSettings(settings);
      await send("UPDATE_SETTINGS", { settings }); await refresh(); toast("复习节奏已保存。");
    } catch (err) { error.textContent = err.message; }
  };
  $("#export-json").onclick = exportBackup;
  $("#import-json").onclick = () => $("#import-file").click();
  $("#export-csv").onclick = exportCsv;
}
async function exportBackup() {
  try {
    const state = await send("GET_STATE");
    const backup = { format: "wordtrail-backup", version: 1, exportedAt: new Date().toISOString(), data: { settings: state.settings, words: state.words } };
    download(`拾词备份-${Core.localDate()}.json`, JSON.stringify(backup, null, 2), "application/json;charset=utf-8"); toast("备份已导出，请妥善保存。");
  } catch (error) { toast(error.message); }
}
async function exportCsv() {
  try {
    const state = await send("GET_STATE");
    const cell = v => { let t = String(v ?? ""); if (/^[\s]*[=+@-]/.test(t) || /^[\t\r\n]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    const rows = [["单词", "释义", "笔记", "出处类型", "出处标题", "页码", "链接", "所在整句", "下次复习", "阶段", "词性", "词形变化", "例句", "相关词组", "词汇标签", "句子分析", "学习线索来源与许可"]];
    for (const w of state.words) for (const s of w.sources.length ? w.sources : [{}]) rows.push([w.text, w.meaning, w.note, s.kind || "手动", s.title, s.page, s.url, s.context, new Date(w.dueAt).toISOString(), w.stage, (w.insights?.meanings || []).map(m => m.partOfSpeech).filter(Boolean).join(" / "), (w.insights?.forms || []).map(f => `${f.label}: ${f.text}`).join("; "), (w.insights?.examples || []).map(x => `${x.text}${x.translation ? `\n${x.translation}` : ""}`).join("\n"), (w.insights?.phrases || []).map(x => `${x.text}: ${x.meaning}`).join("; "), (w.insights?.tags || []).map(t => t.label).join(" / "), (w.insights?.analysis || []).map(x => `${x.label}: ${x.text}`).join("\n"), (w.insights?.sources || []).map(x => `${x.name} ${x.url} ${x.license || ""} ${x.licenseUrl || ""}`).join("; ")]);
    download(`拾词词表-${Core.localDate()}.csv`, "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  } catch (error) { toast(error.message); }
  }

function renderLookupSettings() {
  const s = lookupConfig, column = main.querySelector(".settings-grid > div");
  const panel = document.createElement("section"); panel.className = "settings-panel";
  panel.innerHTML = `<h2>自动释义与学习线索</h2><p>本地英汉词典自动提供释义、词性、词形、词组和已收录例句。开启微软或谷歌免费翻译后，无需密钥即可翻译单词、短语或整句，查单词时还可从在线词典获取更多例句。整句提供本地规则生成的简要阅读线索。服务不可用时保留本地结果。</p><form id="lookup-settings"><div class="switch-row"><input id="lookup-online" type="checkbox" ${s.onlineEnabled ? "checked" : ""}><label for="lookup-online">开启在线补充</label></div><label>在线翻译服务<select id="lookup-provider"><option value="edge" ${s.provider === "edge" ? "selected" : ""}>微软免费翻译 · 无需密钥</option><option value="google" ${s.provider === "google" ? "selected" : ""}>谷歌免费翻译 · 无需密钥</option><option value="mymemory" ${s.provider === "mymemory" ? "selected" : ""}>备用免费翻译 · MyMemory</option><option value="microsoft" ${s.provider === "microsoft" ? "selected" : ""}>Azure 官方翻译 · 需要密钥</option></select></label><div id="microsoft-fields" ${s.provider !== "microsoft" ? "hidden" : ""}><label>微软翻译密钥<input id="microsoft-key" type="password" autocomplete="off" maxlength="512" placeholder="${s.keyConfigured ? "密钥已保存；留空保持原值" : "填写 Azure Translator 的 Key 1 或 Key 2"}"></label><label>资源区域<input id="microsoft-region" value="${e(s.region)}" autocomplete="off" maxlength="80" placeholder="例如 eastasia；Global 资源可留空"></label><p class="small-note">在 Azure 翻译器资源的「密钥和终结点」页面获取。密钥只保存在本浏览器，不包含在单词本备份中。</p><button class="text-button" type="button" id="clear-microsoft-key">清除已保存的微软密钥</button></div><p class="small-note">开启时浏览器会请求对应网站权限。在线查询会发送选中的文字，以及最多四条缺少译文的词典例句；选中整句时发送该句。单词查询不附带周围语境，词典例句会标注来源和许可。</p><p class="form-error" id="lookup-error" role="alert"></p><button class="button primary" type="submit">保存词典设置</button></form>`;
  column.prepend(panel);
  $("#lookup-provider").onchange = event => { $("#microsoft-fields").hidden = event.target.value !== "microsoft"; };
  $("#lookup-settings").onsubmit = async event => {
    event.preventDefault(); const error = $("#lookup-error"), button = event.submitter; error.textContent = ""; button.disabled = true;
    try {
      const config = { onlineEnabled: $("#lookup-online").checked, provider: $("#lookup-provider").value, key: $("#microsoft-key").value.trim(), region: $("#microsoft-region").value.trim() };
      if (config.onlineEnabled) {
        const origins = ["https://api.dictionaryapi.dev/*", ...(config.provider === "microsoft" ? ["https://api.cognitive.microsofttranslator.com/*"] : config.provider === "mymemory" ? ["https://api.mymemory.translated.net/*"] : config.provider === "google" ? ["https://translate.googleapis.com/*"] : ["https://edge.microsoft.com/*"])];
        const request = { origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) };
        if (!await api.permissions.request(request)) throw new Error("未获得在线服务访问权限，仍可使用本地词典。");
      }
      lookupConfig = await send("SET_LOOKUP_CONFIG", { config });
      $("#microsoft-key").value = ""; toast("词典设置已保存。下一次查询时生效。");
    } catch (err) { error.textContent = err.message; }
    finally { button.disabled = false; }
  };
  $("#clear-microsoft-key").onclick = async () => {
    try { lookupConfig = await send("SET_LOOKUP_CONFIG", { config: { onlineEnabled: false, provider: "microsoft", region: s.region, clearKey: true } }); render(); toast("已清除密钥，在线补充已关闭。"); }
    catch (err) { $("#lookup-error").textContent = err.message; }
  };
}
function renderSyntaxSettings() {
  const s = syntaxConfig, column = main.querySelector(".settings-grid > div"), panel = document.createElement("section");
  panel.className = "settings-panel"; panel.id = "syntax-settings-panel";
  panel.innerHTML = `<h2>句子语法分析</h2><p>翻译服务与语法分析分别选择。划句后点击「分析句子」，或在词条详情中分析；成功结果会缓存并随收藏保存，重复分析同句可减少请求。复杂句仍需结合语境核对。</p><form id="syntax-settings"><label>语法分析服务<select id="syntax-provider"><option value="local" ${s.provider === "local" ? "selected" : ""}>本地规则 · 离线阅读线索</option><option value="textrazor" ${s.provider === "textrazor" ? "selected" : ""}>TextRazor · 需要免费账户密钥</option><option value="stanza" ${s.provider === "stanza" ? "selected" : ""}>Stanford Stanza · 本地或自己的服务</option></select></label><div id="textrazor-fields" ${s.provider !== "textrazor" ? "hidden" : ""}><label>TextRazor API Key<input id="textrazor-key" type="password" maxlength="512" autocomplete="off" placeholder="${s.keyConfigured ? "密钥已保存；留空保持原值" : "在 TextRazor 控制台获取 API Key"}"></label><p class="small-note"><a href="https://www.textrazor.com/" target="_blank" rel="noopener noreferrer">申请 TextRazor 账户 ↗</a>。免费方案当前为每日 500 次请求，实际以官网套餐为准。点击分析时才发送选中的句子，不附带原文网页、文件或笔记。</p></div><div id="stanza-fields" ${s.provider !== "stanza" ? "hidden" : ""}><label>Stanza 服务根地址<input id="stanza-url" type="url" value="${e(s.stanzaUrl)}" placeholder="http://127.0.0.1:8765"></label><label>访问令牌（可选）<input id="stanza-token" type="password" maxlength="512" autocomplete="off" placeholder="${s.tokenConfigured ? "令牌已保存；留空保持原值" : "本地默认服务可留空"}"></label><p class="small-note">先启动配套 Stanza 服务，再填写地址并保存；本机可离线分析。远程地址需 HTTPS，句子会发送到你指定的服务。<a href="syntax-help.html" target="_blank" rel="noopener">查看 Stanza 启动说明 ↗</a></p><button class="button ghost" type="button" id="test-stanza">检查已保存的 Stanza 连接</button></div><p class="form-error" id="syntax-error" role="status"></p><button class="button primary" type="submit">保存语法设置</button><button class="text-button" type="button" id="clear-syntax-credentials">清除语法服务凭据</button></form><p class="small-note">密钥和令牌只保存在当前浏览器，不进入词本备份；已分析结果会显示实际服务来源。</p>`;
  column.prepend(panel);
  $("#syntax-provider").onchange = event => { $("#textrazor-fields").hidden = event.target.value !== "textrazor"; $("#stanza-fields").hidden = event.target.value !== "stanza"; };
  $("#syntax-settings").onsubmit = async event => {
    event.preventDefault(); const button = event.submitter; button.disabled = true; $("#syntax-error").textContent = "";
    try {
      const config = { provider: $("#syntax-provider").value, key: $("#textrazor-key").value.trim(),
        stanzaUrl: $("#syntax-provider").value === "stanza" ? $("#stanza-url").value : s.stanzaUrl, stanzaToken: $("#stanza-token").value.trim() };
      const origins = globalThis.WordTrailSyntax.originsFor(config);
      if (origins.length && !await api.permissions.request({ origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) })) throw new Error("未获得语法服务访问权限，仍可使用本地规则。");
      syntaxConfig = await send("SET_SYNTAX_CONFIG", { config });
      $("#textrazor-key").value = ""; $("#stanza-token").value = ""; render(); toast("语法服务已保存，下一次点击分析时生效。");
    } catch (err) { $("#syntax-error").textContent = err.message; }
    finally { button.disabled = false; }
  };
  $("#test-stanza").onclick = async event => {
    event.target.disabled = true; $("#syntax-error").textContent = "正在检查已保存的服务…";
    try { const status = await send("TEST_SYNTAX_CONNECTION"); $("#syntax-error").textContent = `Stanza 已连接 · ${status.model}`; }
    catch (err) { $("#syntax-error").textContent = err.message; }
    finally { event.target.disabled = false; }
  };
  $("#clear-syntax-credentials").onclick = async () => {
    try { syntaxConfig = await send("SET_SYNTAX_CONFIG", { config: { provider: "local", stanzaUrl: s.stanzaUrl, clearKey: true, clearToken: true } }); render(); toast("已清除语法服务凭据，并切换到本地规则。"); }
    catch (err) { $("#syntax-error").textContent = err.message; }
  };
}
function renderSpeechSettings() {
  const s = speechConfig, service = globalThis.WordTrailSpeechService, panel = document.createElement("section");
  panel.className = "settings-panel"; panel.id = "speech-settings-panel";
  panel.innerHTML = `<h2>英语朗读</h2><p>与翻译和句法服务分别设置。系统语音优先选择可用的自然英语声音；在线服务只在点击朗读时发送当前单词或句子。</p><form id="speech-settings"><label>朗读服务<select id="speech-provider"><option value="system">系统语音 · 优先自然英语声音</option><option value="google">谷歌翻译朗读 · 无需密钥</option><option value="azure">微软 Azure 自然语音 · 需要 Speech 密钥</option></select></label><div id="azure-speech-fields" ${s.provider !== "azure" ? "hidden" : ""}><label>Azure Speech 密钥<input id="speech-key" type="password" maxlength="512" autocomplete="off" placeholder="${s.keyConfigured ? "已保存；留空保持原值" : "填写 Speech 资源密钥"}"></label><label>Speech 资源区域<input id="speech-region" value="${e(s.region)}" placeholder="eastasia"></label><label>微软声音<select id="speech-voice">${Object.entries(service.VOICES).map(([value,label]) => `<option value="${e(value)}">${e(label)}</option>`).join("")}</select></label><p class="small-note">使用你自己的 Azure Speech 资源，按资源额度计费；Translator 翻译密钥不能直接代替 Speech 密钥。<a href="https://learn.microsoft.com/azure/ai-services/speech-service/" target="_blank" rel="noopener noreferrer">微软官方说明 ↗</a></p></div><label>语速<select id="speech-rate"><option value="0.85">0.85 · 慢速</option><option value="1">1.0 · 自然</option><option value="1.1">1.1 · 稍快</option></select></label><p class="small-note">谷歌公开朗读入口可能限流或不可达，长句按短片段连续播放。在线服务失败会提示原因，可自行切回系统语音。</p><p class="form-error" id="speech-error" role="status"></p><button class="button primary" type="submit">保存朗读设置</button><button class="button ghost" type="button" id="test-speech">试听已保存的声音</button><button class="text-button" type="button" id="clear-speech-key">清除朗读密钥</button></form>`;
  main.querySelector(".settings-grid > div").prepend(panel);
  $("#speech-provider").value = s.provider; $("#speech-voice").value = s.voice; $("#speech-rate").value = String(s.rate);
  $("#speech-provider").onchange = ev => { $("#azure-speech-fields").hidden = ev.target.value !== "azure"; };
  $("#speech-settings").onsubmit = async ev => {
    ev.preventDefault(); const button = ev.submitter; button.disabled = true;
    try {
      const config = service.clean({ provider: $("#speech-provider").value, region: $("#speech-region").value, voice: $("#speech-voice").value, rate: Number($("#speech-rate").value), key: $("#speech-key").value }, s);
      const origins = service.originsFor(config);
      if (origins.length && !await api.permissions.request({ origins, ...(api.runtime.getBrowserInfo ? { data_collection: ["websiteContent"] } : {}) })) throw new Error("未获得朗读服务访问权限。");
      speechConfig = await send("SET_SPEECH_CONFIG", { config }); render(); toast("朗读设置已保存。");
    } catch(err) { $("#speech-error").textContent = err.message; } finally { button.disabled = false; }
  };
  $("#test-speech").onclick = () => {
    const button = $("#test-speech"); button.disabled = true; $("#speech-error").textContent = "正在准备声音…";
    speak("Learning English can be enjoyable.", { onStart: () => { if (button.isConnected) $("#speech-error").textContent = "正在试听…"; }, onEnd: () => { if (button.isConnected) { button.disabled = false; $("#speech-error").textContent = "试听结束。"; } }, onError: error => { if (button.isConnected) { button.disabled = false; $("#speech-error").textContent = error.message; } } });
  };
  $("#clear-speech-key").onclick = async () => { try { speechConfig = await send("SET_SPEECH_CONFIG", { config: { ...s, provider: "system", clearKey: true } }); render(); toast("朗读密钥已清除，已切回系统语音。"); } catch(err) { $("#speech-error").textContent = err.message; } };
}
async function fillWordInsights() {
  const sequence = ++lookupSequence, id = editing?.id, text = $("#word-text").value.trim();
  if (!text) return;
  const button = $("#enrich-word"); button.disabled = true; button.textContent = "正在补全…";
  try {
    const result = id ? await send("ENRICH_WORD", { id }) : { insights: await send("LOOKUP_TERM", { text }) };
    if (sequence !== lookupSequence || !$("#word-dialog").open) return;
    const insights = result.word?.insights || result.insights;
    // A slower translation must keep the parse already shown for this dialog.
    dialogInsights = { ...insights, syntax: dialogInsights?.syntax || insights?.syntax };
    $("#word-insights").innerHTML = learningHtml(dialogInsights);
    if (result.word && (!editing || result.word.version >= editing.version)) editing = result.word;
    if (!meaningEdited) $("#word-meaning").value = result.word?.meaning || insights?.meaning || "";
    if (result.deleted) $("#word-error").textContent = "这个单词已在其他页面移除。";
  } catch (err) { if (sequence === lookupSequence) $("#word-error").textContent = err.message; }
  finally { if (sequence === lookupSequence) { button.disabled = false; button.textContent = "↻ 补全学习线索"; } }
}
$("#enrich-word").onclick = fillWordInsights;
$("#word-meaning").oninput = () => { meaningEdited = true; };
$("#word-text").oninput = () => { if (editing) return; meaningEdited = false; dialogInsights = null; lookupSequence++; clearTimeout(lookupTimer); $("#word-meaning").value = ""; $("#word-insights").innerHTML = learningHtml(null); $("#analyze-word").disabled = false; lookupTimer = setTimeout(fillWordInsights, 450); };
function editWord(word = null) {
  dialogInsights = word?.insights || null;
  editing = word; meaningEdited = false; lookupSequence++; $("#enrich-word").disabled = false; $("#enrich-word").textContent = "↻ 补全学习线索"; $("#word-text").value = word?.text || ""; $("#word-text").readOnly = !!word;
  $("#word-meaning").value = word?.meaning || ""; $("#word-note").value = word?.note || "";
  $("#dialog-title").textContent = word ? word.text : "收藏一个新词";
  $("#word-sources").innerHTML = word?.sources.map(s => sourceHtml(s, word.text, true)).join("") || "";
  $("#word-insights").innerHTML = learningHtml(word?.insights);
  $("#word-error").textContent = ""; $("#word-dialog").showModal();
  $("#analyze-word").disabled = false;
  if (word && !word.insights) fillWordInsights();
  $("#word-text").focus({ preventScroll: true }); $("#word-dialog").scrollTop = 0;
}
$("#analyze-word").onclick = async () => {
  clearTimeout(lookupTimer);
  const button = $("#analyze-word"), text = $("#word-text").value, sequence = lookupSequence;
  button.disabled = true; $("#word-error").textContent = "";
  try {
    const data = editing ? await send("ANALYZE_WORD", { id: editing.id }) : await send("ANALYZE_SENTENCE", { text });
    if (sequence !== lookupSequence || !$("#word-dialog").open) return;
    if (data.word) editing = data.word;
    dialogInsights = { ...(data.word?.insights || dialogInsights || {}), kind: "sentence", syntax: data.syntax };
    $("#word-insights").innerHTML = learningHtml(dialogInsights);
  } catch (err) { if (sequence === lookupSequence && $("#word-dialog").open) $("#word-error").textContent = err.message; }
  finally { if (sequence === lookupSequence) button.disabled = false; }
};
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => $("#word-dialog").close());
$("#word-form").onsubmit = async event => {
  event.preventDefault(); const button = event.submitter; if (button) button.disabled = true;
  try {
    const fields = { meaning: $("#word-meaning").value, note: $("#word-note").value };
    if (editing) await send("UPDATE_WORD", { ...fields, id: editing.id, expectedVersion: editing.version });
    else await send("SAVE_WORD", { ...fields, meaningSource: meaningEdited ? "manual" : "auto", text: $("#word-text").value });
    $("#word-dialog").close(); await refresh(); toast(editing ? "已保存单词。" : "已收藏，今天可以开始复习。");
  } catch (err) { $("#word-error").textContent = err.message; }
  finally { if (button) button.disabled = false; }
};
$("#export-share").onclick = () => {
  const words = state.words.map(({ text, meaning, note, insights, sources }) => ({ text, meaning, note, insights, sources }));
  download(`拾词分享词本-${Core.localDate()}.json`, JSON.stringify({ format: "wordtrail-wordbook", version: 1, exportedAt: new Date().toISOString(), words }, null, 2), "application/json;charset=utf-8");
  toast("分享词本已导出，不含个人复习进度。");
};
$("#export-library-json").onclick = exportBackup;
$("#export-library-csv").onclick = exportCsv;
$("#import-wordbook").onclick = () => $("#import-file").click();
$("#close-transfer").onclick = () => $("#transfer-dialog").close();
$("#import-file").onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("备份文件超过 20 MB，请先拆分整理。");
    const backup = JSON.parse(await file.text());
    const result = await send("IMPORT_BACKUP", { backup }); $("#transfer-dialog").close(); await refresh(); toast(`导入完成：新增 ${result.added} 个，合并 ${result.merged} 个词。`);
  } catch (err) { toast(err instanceof SyntaxError ? "文件不是有效的 JSON 备份。" : err.message); }
  event.target.value = "";
};
async function refresh() {
  const [data, config, syntax, speech] = await Promise.all([send("GET_STATE"), send("GET_LOOKUP_CONFIG"), send("GET_SYNTAX_CONFIG"), send("GET_SPEECH_CONFIG")]);
  state = data; lookupConfig = config; syntaxConfig = syntax; speechConfig = speech; render();
}
window.addEventListener("hashchange", () => { revealed = false; refresh().catch(err => toast(err.message)); });
// Returning from a native permission prompt must not discard an in-progress key/settings form.
window.addEventListener("focus", () => { if (!$("dialog[open]") && view() !== "settings") refresh().catch(err => toast(err.message)); });
document.addEventListener("keydown", event => {
  if (view() !== "review" || $("dialog[open]") || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(document.activeElement?.tagName)) return;
  if (!revealed && [" ", "Enter"].includes(event.key) && currentWord) { event.preventDefault(); revealed = true; render(); }
  else if (revealed && ["1", "2", "3"].includes(event.key)) { event.preventDefault(); grade({ 1: "again", 2: "hard", 3: "good" }[event.key]); }
  else if (event.key.toLowerCase() === "e" && currentWord) editWord(currentWord);
});
// Minute updates make 10-minute relearning cards appear without reopening the page.
setInterval(() => { if (view() === "review" && !$("dialog[open]")) refresh().catch(() => {}); }, 60000);
refresh().then(() => { if (new URLSearchParams(location.search).has("captureError")) toast("右键收藏未完成，请使用浮窗重试；支持最多 2,000 字符、300 个词的英语内容。"); })
  .catch(err => { main.innerHTML = `<div class="empty"><h1>暂时无法打开单词本</h1><p>${e(err.message)}</p></div>`; });
