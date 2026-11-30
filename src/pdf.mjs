import * as pdfjs from "./vendor/pdfjs/pdf.mjs";
import { api, Core } from "./shared/client.mjs";
pdfjs.GlobalWorkerOptions.workerSrc = api.runtime.getURL("vendor/pdfjs/pdf.worker.mjs");
const $ = s => document.querySelector(s), MAX_BYTES = 100 * 1024 * 1024;
let pdf = null, loadingTask = null, renderTask = null, textLayer = null, pageNumber = 1, zoom = 1,
  docTitle = "", sourceUrl = "", pageText = "", textOffsets = new WeakMap(), rendering = false, loading = false, passwordCallback;
function status(message, error = false) { $("#pdf-status").textContent = message; $("#pdf-status").classList.toggle("error", error); }
function controls(disabled) { for (const id of ["prev-page", "next-page", "page-number", "zoom-in", "zoom-out"]) $("#" + id).disabled = disabled; }
function selectedOffset(selection) {
  const range = selection.getRangeAt(0), node = range.startContainer;
  let span = node.nodeType === 1 ? node : node.parentElement;
  while (span && !textOffsets.has(span)) span = span.parentElement;
  if (span) {
    const prefix = document.createRange(); prefix.selectNodeContents(span); prefix.setEnd(node, range.startOffset);
    return textOffsets.get(span) + prefix.toString().length;
  }
  return Math.max(0, pageText.indexOf(selection.toString().trim()));
}
globalThis.WordTrailResolveSelection = selection => {
  const start = selectedOffset(selection);
  return { kind: "pdf", title: docTitle, url: sourceUrl ? sourceUrl.split("#")[0] + `#page=${pageNumber}` : "", page: pageNumber,
    context: globalThis.WordTrailCapture.sentenceAt(pageText, start, start + selection.toString().length) };
};
async function renderPage() {
  if (!pdf || rendering) return;
  rendering = true; controls(true); status("正在排版这一页…");
  window.getSelection()?.removeAllRanges(); $("#wordtrail-capture")?.remove();
  try {
    textLayer?.cancel(); renderTask?.cancel();
    const page = await pdf.getPage(pageNumber), base = page.getViewport({ scale: 1 });
    const scale = Math.min(1.65, Math.max(0.4, (innerWidth - 80) / base.width)) * zoom;
    const viewport = page.getViewport({ scale }), ratio = Math.min(devicePixelRatio || 1, 2);
    const canvas = $("#pdf-canvas"), container = $("#pdf-page"), text = $("#pdf-text");
    canvas.width = Math.floor(viewport.width * ratio); canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = `${viewport.width}px`; canvas.style.height = `${viewport.height}px`;
    container.style.width = `${viewport.width}px`; container.style.height = `${viewport.height}px`;
    container.style.setProperty("--scale-factor", String(viewport.scale * viewport.userUnit));
    text.replaceChildren();
    renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0] });
    const content = await page.getTextContent();
    textLayer = new pdfjs.TextLayer({ textContentSource: content, container: text, viewport });
    await Promise.all([renderTask.promise, textLayer.render()]);
    textOffsets = new WeakMap(); pageText = "";
    textLayer.textDivs.forEach((span, i) => {
      textOffsets.set(span, pageText.length);
      pageText += (textLayer.textContentItemsStr[i] || "") + " ";
    });
    $("#page-number").value = pageNumber; $("#page-count").textContent = `/ ${pdf.numPages}`;
    $("#zoom-label").textContent = `${Math.round(zoom * 100)}%`;
    status(pageText.trim() ? "选中英语单词，即可保存出处、页码和所在整句。" : "这一页没有可提取的文字层，可能是扫描图片。请先进行文字识别，再重新打开。");
  } catch (err) { if (err.name !== "RenderingCancelledException") status(`这一页未能显示：${err.message}`, true); }
  finally { rendering = false; controls(false); $("#prev-page").disabled = pageNumber <= 1; $("#next-page").disabled = pageNumber >= (pdf?.numPages || 1); }
}
function passwordReset() { passwordCallback = null; $("#pdf-password").value = ""; if ($("#password-dialog").open) $("#password-dialog").close(); }
async function loadBytes(bytes, title, url = "") {
  if (loading || rendering) { status("当前文档仍在加载，请稍候再打开另一份。"); return; }
  if (bytes.byteLength > MAX_BYTES) throw new Error("文件超过 100 MB，请先压缩或拆分。");
  loading = true; status("正在本地打开 PDF…");
  try {
    if (pdf) { await pdf.destroy(); pdf = null; }
    loadingTask = pdfjs.getDocument({ data: bytes, cMapUrl: api.runtime.getURL("vendor/pdfjs/cmaps/"), cMapPacked: true,
      standardFontDataUrl: api.runtime.getURL("vendor/pdfjs/standard_fonts/"), wasmUrl: api.runtime.getURL("vendor/pdfjs/wasm/"),
      isEvalSupported: false, enableXfa: false, useSystemFonts: true });
    loadingTask.onPassword = (callback, reason) => {
      passwordCallback = callback; $("#password-error").textContent = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? "密码不正确，请重试。" : "";
      $("#pdf-password").value = ""; if (!$("#password-dialog").open) $("#password-dialog").showModal(); $("#pdf-password").focus();
    };
    pdf = await loadingTask.promise; passwordReset(); docTitle = title; sourceUrl = Core.safeUrl(url); pageNumber = 1; zoom = 1;
    $("#pdf-title").textContent = title; document.title = `${title} · 拾词 PDF`;
    $("#pdf-start").hidden = true; $("#pdf-controls").hidden = false; $("#pdf-stage").hidden = false;
    $("#page-number").max = pdf.numPages; await renderPage();
  } catch (err) {
    passwordReset(); $("#pdf-start").hidden = false; $("#pdf-controls").hidden = true; $("#pdf-stage").hidden = true;
    status(`无法打开 PDF：${err.message || "文件可能已损坏，请换一份文件。"}`, true);
  } finally { loading = false; loadingTask = null; }
}
async function openFile(file) {
  if (!file) return;
  try {
    if (file.size > MAX_BYTES) throw new Error("文件超过 100 MB，请先压缩或拆分。");
    const data = new Uint8Array(await file.arrayBuffer());
    if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) throw new Error("请选择有效的 PDF 文件。");
    await loadBytes(data, file.name);
  } catch (err) { status(err.message, true); }
}
for (const id of ["choose-file", "choose-file-main"]) $("#" + id).onclick = () => $("#pdf-file").click();
$("#pdf-file").onchange = event => { openFile(event.target.files[0]); event.target.value = ""; };
$("#url-form").onsubmit = async event => {
  event.preventDefault(); const button = event.submitter;
  const url = Core.safeUrl($("#pdf-url").value); if (!url) { status("请输入 http 或 https 的 PDF 链接。", true); return; }
  button.disabled = true;
  try {
    const origin = new URL(url).origin + "/*";
    if (!await api.permissions.request({ origins: [origin] })) throw new Error("未授权访问该网站。也可以下载后作为本地 PDF 打开。");
    status("正在下载 PDF…");
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`服务器返回 ${response.status}，请先下载文件后打开。`);
    if (Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("文件超过 100 MB。");
    const reader = response.body.getReader(), chunks = []; let total = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; total += value.length;
      if (total > MAX_BYTES) { await reader.cancel(); throw new Error("文件超过 100 MB。"); } chunks.push(value); }
    const bytes = new Uint8Array(total); let offset = 0; for (const c of chunks) { bytes.set(c, offset); offset += c.length; }
    const filename = decodeURIComponent(new URL(url).pathname.split("/").pop() || "在线 PDF");
    await loadBytes(bytes, filename, url);
  } catch (err) { status(`${err.message} 如链接需要登录，请下载后打开本地文件。`, true); }
  finally { button.disabled = false; }
};
$("#password-form").onsubmit = event => { event.preventDefault(); const callback = passwordCallback; const password = $("#pdf-password").value; passwordReset(); callback?.(password); };
function cancelPassword() { passwordReset(); loadingTask?.destroy(); status("已取消打开加密文档。"); }
$("#cancel-password").onclick = cancelPassword;
$("#password-dialog").addEventListener("cancel", event => { event.preventDefault(); cancelPassword(); });
$("#prev-page").onclick = () => { if (!rendering && pageNumber > 1) { pageNumber--; renderPage(); } };
$("#next-page").onclick = () => { if (!rendering && pdf && pageNumber < pdf.numPages) { pageNumber++; renderPage(); } };
$("#page-number").onchange = event => { const value = Number(event.target.value); if (!rendering && Number.isInteger(value) && value > 0 && value <= pdf.numPages) { pageNumber = value; renderPage(); } else event.target.value = pageNumber; };
$("#zoom-in").onclick = () => { if (!rendering) { zoom = Math.min(2, zoom + .25); renderPage(); } };
$("#zoom-out").onclick = () => { if (!rendering) { zoom = Math.max(.5, zoom - .25); renderPage(); } };
document.addEventListener("dragover", event => { event.preventDefault(); document.body.classList.add("dragging"); });
document.addEventListener("dragleave", event => { if (!event.relatedTarget) document.body.classList.remove("dragging"); });
document.addEventListener("drop", event => { event.preventDefault(); document.body.classList.remove("dragging"); openFile(event.dataTransfer.files[0]); });
const initialUrl = new URLSearchParams(location.search).get("url"); if (initialUrl) { $("#pdf-url").value = initialUrl; status("点击「打开链接」授权并载入这份 PDF。"); }
