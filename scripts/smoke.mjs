// Runs with an isolated temporary profile. Never attaches to a personal browser.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(process.env.WORDTRAIL_RUNTIME_MODULES ? path.join(process.env.WORDTRAIL_RUNTIME_MODULES, "wordtrail.cjs") : import.meta.url);
const { chromium } = require("playwright"), { PDFDocument, StandardFonts } = require("pdf-lib");
const out = path.join(root, "output/playwright"); await fs.mkdir(out, { recursive: true });
const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
for (const sentence of ["A little serendipity can change our day.", "A little resilience helps us learn every day."]) {
  const p = doc.addPage([612, 792]);
  p.drawText("Stories teach us new things.", { x: 45, y: 700, font, size: 16 });
  p.drawText(sentence, { x: 45, y: 660, font, size: 16 });
  p.drawText("Keep reading and keep learning.", { x: 45, y: 620, font, size: 16 });
}
const pdfBytes = Buffer.from(await doc.save());
const fixture = `<!doctype html><html><head><title>A quiet discovery</title></head><body style="font:20px/2 Georgia;padding:60px"><h1>A quiet discovery</h1><p>Reading broadens our horizons. A little <strong>serendipity</strong> made the journey unforgettable. Every encounter matters.</p><p>We tried the word yesterday. The <em>word</em> appears here in a different context.</p><input value="private text"></body></html>`;
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", req.url === "/book.pdf" ? "application/pdf" : "text/html;charset=utf-8");
  res.end(req.url === "/book.pdf" ? pdfBytes : fixture);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`, profile = await fs.mkdtemp(path.join(os.tmpdir(), "wordtrail-smoke-"));
let context; const errors = [], checks = [];
const record = name => { checks.push(name); console.log("PASS", name); };
try {
  const extensionPath = path.join(root, "dist/chromium"), useCdp = !!process.env.WORDTRAIL_EXTENSION_CDP;
  context = await chromium.launchPersistentContext(profile, {
    ...(process.env.WORDTRAIL_BROWSER_EXECUTABLE ? { executablePath: process.env.WORDTRAIL_BROWSER_EXECUTABLE } : { channel: "chromium" }),
    headless: true, viewport: { width: 1440, height: 1050 },
    ignoreDefaultArgs: ["--disable-extensions"],
    args: useCdp ? ["--enable-unsafe-extension-debugging"] : [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
  context.on("page", p => p.on("pageerror", err => errors.push(err.message)));
  let extensionId;
  if (useCdp) {
    const cdp = await context.browser().newBrowserCDPSession();
    extensionId = (await cdp.send("Extensions.loadUnpacked", { path: extensionPath })).id;
  } else {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker"); extensionId = new URL(worker.url()).host;
  }
  const ext = `chrome-extension://${extensionId}`;
  const page = await context.newPage(); await page.goto(base + "/story");
  await page.waitForTimeout(400);
  async function selectWord(page, selector, word) {
    await page.locator(selector).evaluate((el, word) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let text;
      while ((text = walker.nextNode())) { const i = text.textContent.indexOf(word); if (i >= 0) {
        const range = document.createRange(); range.setStart(text, i); range.setEnd(text, i + word.length);
        window.getSelection().removeAllRanges(); window.getSelection().addRange(range); break;
      } }
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    }, word);
    await page.locator("#wordtrail-capture").waitFor();
  }
  await selectWord(page, "strong", "serendipity");
  await page.locator("#wordtrail-capture .translation").waitFor();
  await page.locator("#wordtrail-capture").getByRole("button", { name: "＋ 收藏到拾词" }).click();
  await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  const app = await context.newPage(); await app.goto(ext + "/app.html#review");
  await app.locator(".review-word").waitFor();
  async function state() { return app.evaluate(async () => (await chrome.runtime.sendMessage({ channel: "wordtrail", type: "GET_STATE" })).data); }
  let data = await state(), word = data.words[0];
  assert.equal(word.text, "serendipity"); assert.equal(word.sources[0].context, "A little serendipity made the journey unforgettable.");
  assert.ok(word.meaning); assert.ok(word.insights.meanings.some(m => m.partOfSpeech === "名词"));
  assert.equal(word.sources[0].url, base + "/story"); record("网页划词保留完整句子、嵌套文字、页面标题与链接");
  await app.locator("#reveal").click(); await app.locator('[data-grade="good"]').click();
  await app.getByText("这一轮，记住了。").waitFor();
  data = await state(); assert.equal(data.words[0].stage, 1); assert.ok(data.words[0].dueAt > Date.now());
  record("回想、显示释义、记得反馈和持久化调度");
  await page.goto(base + "/second"); await page.waitForTimeout(300); await selectWord(page, "strong", "serendipity");
  await page.locator("#wordtrail-capture").getByRole("button", { name: "＋ 收藏到拾词" }).click();
  await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  data = await state(); assert.equal(data.words.length, 1); assert.equal(data.words[0].sources.length, 2); assert.equal(data.words[0].stage, 1);
  record("重复收藏补充不同出处并保留复习进度");
  await selectWord(page, "em", "word");
  await page.locator("#wordtrail-capture").getByRole("button", { name: "＋ 收藏到拾词" }).click();
  await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  data = await state(); assert.equal(data.words.find(w => w.key === "word").sources[0].context, "The word appears here in a different context.");
  record("同一段落重复出现的词按实际选中位置提取整句");
  const pdfPage = await context.newPage(); await pdfPage.goto(ext + "/pdf.html");
  await pdfPage.locator("#pdf-file").setInputFiles({ name: "reading-sample.pdf", mimeType: "application/pdf", buffer: pdfBytes });
  await pdfPage.locator("#pdf-text span").first().waitFor(); await pdfPage.locator("#next-page").click();
  await pdfPage.locator("#pdf-status").getByText("选中英语单词，即可保存出处、页码和所在整句。").waitFor();
  await pdfPage.waitForFunction(() => document.querySelector("#page-number").value === "2");
  const textSpan = pdfPage.locator("#pdf-text span").filter({ hasText: "resilience" });
  await textSpan.waitFor(); await textSpan.evaluate(el => el.id = "target-pdf-sentence");
  await selectWord(pdfPage, "#target-pdf-sentence", "resilience");
  await pdfPage.locator("#wordtrail-capture .translation").waitFor();
  await pdfPage.locator("#wordtrail-capture").getByRole("button", { name: "＋ 收藏到拾词" }).click();
  await pdfPage.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  data = await state(); const pdfWord = data.words.find(w => w.key === "resilience");
  assert.equal(pdfWord.sources[0].kind, "pdf"); assert.equal(pdfWord.sources[0].title, "reading-sample.pdf");
  assert.ok(pdfWord.meaning.includes("恢复力")); assert.ok(pdfWord.insights.examples.length); assert.ok(pdfWord.insights.phrases.length);
  assert.equal(pdfWord.sources[0].page, 2); assert.equal(pdfWord.sources[0].context, "A little resilience helps us learn every day.");
  await pdfPage.screenshot({ path: path.join(out, "pdf-selection.png"), fullPage: true });
  record("本地两页 PDF 实际渲染、文字选择、文件名/页码/完整句子收藏");
  await app.reload(); await app.locator(".review-word").waitFor();
  await app.screenshot({ path: path.join(out, "review.png"), fullPage: true });
  await app.locator('[data-nav="library"]').click(); await app.locator("#search").fill("resilience");
  assert.equal(await app.locator(".word-row").count(), 1);
  await app.locator("[data-edit]").click(); await app.locator(".source-detail summary").click();
  assert.ok((await app.locator("#word-sources").textContent()).includes("reading-sample.pdf · 第 2 页"));
  await app.locator("#word-note").fill("Keep going, one day at a time."); await app.locator('#word-form button[type="submit"]').click();
  await app.locator("#word-dialog").waitFor({ state: "hidden" }); record("搜索释义、查看全部出处、编辑助记并保存");
  await app.locator('[data-nav="settings"]').click();
  const downloadEvent = app.waitForEvent("download"); await app.locator("#export-json").click();
  const downloaded = await downloadEvent; const backupFile = path.join(out, "backup.json"); await downloaded.saveAs(backupFile);
  const backup = JSON.parse(await fs.readFile(backupFile, "utf8")); assert.equal(backup.data.words.length, 3);
  await app.evaluate(async () => chrome.storage.local.remove("wordtrail.data.v1")); await app.reload();
  await app.locator("#import-file").setInputFiles(backupFile);
  await app.getByText("导入完成：新增 3 个，合并 0 个词。").waitFor();
  data = await state(); assert.equal(data.words.length, 3); assert.equal(data.words.find(w => w.key === "serendipity").stage, 1);
  assert.equal(data.words.find(w => w.key === "resilience").note, "Keep going, one day at a time.");
  assert.ok(data.words.find(w => w.key === "resilience").insights.examples.length);
  record("JSON 下载、清空隔离测试数据后完整恢复来源/原句/进度/笔记");
  await app.locator("#selection-enabled").uncheck(); await app.locator('#settings-form button[type="submit"]').click();
  await app.getByText("复习节奏已保存。").waitFor();
  await page.reload(); await page.waitForTimeout(300);
  await page.locator("strong").evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); window.getSelection().removeAllRanges(); window.getSelection().addRange(r); el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); });
  await page.waitForTimeout(100); assert.equal(await page.locator("#wordtrail-capture").count(), 0);
  record("关闭划词浮窗设置生效");
  await app.setViewportSize({ width: 650, height: 1000 }); await app.goto(ext + "/app.html#review");
  await app.locator(".review-card").waitFor(); assert.ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await app.screenshot({ path: path.join(out, "mobile.png"), fullPage: true }); record("窄窗口布局无横向溢出");
  await pdfPage.goto(ext + "/pdf.html"); await pdfPage.screenshot({ path: path.join(out, "pdf-reader.png"), fullPage: true });
  assert.deepEqual(errors, []); record("上述页面无未捕获脚本异常");
  await fs.writeFile(path.join(out, "results.json"), JSON.stringify({ browser: context.browser().version(), checks, errors }, null, 2));
} finally {
  await context?.close(); server.close(); await fs.rm(profile, { recursive: true, force: true });
}
