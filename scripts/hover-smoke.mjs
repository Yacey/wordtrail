import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "output/playwright");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "wordtrail-hover-")), errors = [], checks = [];
const pass = title => { checks.push(title); console.log("PASS", title); };
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html;charset=utf-8");
  res.end('<!doctype html><html><head><title>Hover reading sample</title></head><body style="font:24px/2 Georgia;padding:70px"><h1>A little practice</h1><p>We <strong id="play">play</strong> every day. <span id="ability">Ability</span> grows with practice.</p><input id="private" value="ability"><div id="editable" contenteditable="true">ability</div><p style="position:fixed;bottom:10px;right:20px;margin:0"><span id="bottom-word">play</span></p></body></html>');
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let context;
async function point(page, selector, word) {
  return page.locator(selector).evaluate((element, word) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let node;
    while ((node = walker.nextNode())) {
      const offset = node.textContent.indexOf(word); if (offset < 0) continue;
      const range = document.createRange(); range.setStart(node, offset); range.setEnd(node, offset + word.length);
      const rect = range.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    throw new Error("Missing fixture text");
  }, word);
}
async function altLookup(page, selector, word) {
  const p = await point(page, selector, word); await page.mouse.move(p.x, p.y); await page.keyboard.down("Alt");
  await page.locator("#wordtrail-capture .translation").waitFor(); await page.keyboard.up("Alt");
}
try {
  context = await chromium.launchPersistentContext(profile, { executablePath: process.env.WORDTRAIL_BROWSER_EXECUTABLE || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true,
    ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"], viewport: { width: 1440, height: 1050 } });
  context.on("page", p => p.on("pageerror", error => errors.push(error.message)));
  const cdp = await context.browser().newBrowserCDPSession(), { id } = await cdp.send("Extensions.loadUnpacked", { path: path.join(root, "dist/chromium") });
  const extension = `chrome-extension://${id}`, page = await context.newPage(); await page.goto(base);
  await page.waitForTimeout(250);
  let p = await point(page, "#play", "play"); await page.mouse.move(p.x, p.y); await page.waitForTimeout(500);
  assert.equal(await page.locator("#wordtrail-capture").count(), 0);
  await altLookup(page, "#play", "play");
  assert.equal(await page.evaluate(() => getSelection().toString()), "");
  assert.match(await page.locator("#wordtrail-capture .phonetic").textContent(), /^\/[^/]+\/$/);
  assert.match(await page.locator("#wordtrail-capture .pos").textContent(), /(?:v\.|vt\.|vi\.)/);
  const forms = await page.locator("#wordtrail-capture .forms").textContent();
  for (const item of ["原形", "过去式", "过去分词", "现在分词 / 动名词", "第三人称单数", "played", "playing", "plays"]) assert.ok(forms.includes(item), item);
  assert.equal(await page.locator("#wordtrail-capture .dict-links a").count(), 4);
  await page.locator("#wordtrail-capture .save").click(); await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  pass("Alt/Option 取词无需选中，音标、词性缩写、全部词形及四家官方词典入口正确");
  await page.keyboard.press("Escape"); await altLookup(page, "#ability", "Ability");
  await page.locator('#wordtrail-capture [data-vocabulary-tag="ky"]').waitFor();
  await fs.mkdir(out, { recursive: true }); await page.screenshot({ path: path.join(out, "hover-tags.png"), fullPage: true });
  await page.locator("#wordtrail-capture .save").click(); await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  pass("悬停浮窗显示考研与雅思参考标签并可收藏原句");
  await page.keyboard.press("Escape");
  for (const selector of ["#private", "#editable"]) {
    const box = await page.locator(selector).boundingBox(); await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.keyboard.down("Alt"); await page.waitForTimeout(500); await page.keyboard.up("Alt");
    assert.equal(await page.locator("#wordtrail-capture").count(), 0);
  }
  pass("输入框和可编辑区域不触发取词");
  await page.locator("#play").evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  p = await point(page, "#ability", "Ability"); await page.mouse.move(p.x, p.y); await page.keyboard.down("Alt");
  await page.waitForTimeout(500); await page.keyboard.up("Alt"); assert.equal(await page.evaluate(() => getSelection().toString()), "play");
  assert.equal(await page.locator("#wordtrail-capture").count(), 0); await page.evaluate(() => getSelection().removeAllRanges());
  pass("已有文本选择不会被悬停查询替换");
  await altLookup(page, "#bottom-word", "play");
  const popupBounds = await page.locator("#wordtrail-capture .panel").boundingBox();
  assert.ok(popupBounds.y >= 0 && popupBounds.y + popupBounds.height <= page.viewportSize().height);
  await page.locator("#wordtrail-capture .save").click(); await page.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  await page.keyboard.press("Escape");
  pass("靠近窗口底部的取词浮窗完整可见并能收藏");
  const app = await context.newPage(); await app.goto(extension + "/app.html#library"); await app.locator("#vocabulary-filter").waitFor();
  await app.locator("#vocabulary-filter").selectOption("ky"); assert.equal(await app.locator(".word-row").count(), 1);
  assert.ok((await app.locator(".word-row .term").textContent()).toLowerCase().includes("ability"));
  await app.locator("[data-edit]").click(); await app.locator('#word-insights [data-vocabulary-tag="ky"]').waitFor();
  await app.locator('#word-dialog [data-close]').first().click();
  const data = await app.evaluate(async () => (await chrome.runtime.sendMessage({ channel: "wordtrail", type: "GET_STATE" })).data);
  assert.equal(data.words.find(w => w.key === "ability").sources[0].context, "Ability grows with practice.");
  pass("收藏保留整句，单词本可按考研标签筛选");
  await app.evaluate(async () => chrome.runtime.sendMessage({ channel: "wordtrail", type: "UPDATE_SETTINGS", settings: { hoverMode: "off" } }));
  await page.bringToFront(); await altLookupOff();
  async function altLookupOff() {
    const p = await point(page, "#play", "play"); await page.mouse.move(p.x, p.y); await page.keyboard.down("Alt"); await page.waitForTimeout(500); await page.keyboard.up("Alt");
    assert.equal(await page.locator("#wordtrail-capture").count(), 0);
  }
  await app.evaluate(async () => chrome.runtime.sendMessage({ channel: "wordtrail", type: "UPDATE_SETTINGS", settings: { hoverMode: "auto" } }));
  await page.mouse.move(10, 10); p = await point(page, "#play", "play"); await page.mouse.move(p.x, p.y);
  await page.locator("#wordtrail-capture .translation").waitFor(); await page.keyboard.press("Escape");
  pass("悬停模式可关闭或切换自动取词");
  await app.evaluate(async () => chrome.runtime.sendMessage({ channel: "wordtrail", type: "UPDATE_SETTINGS", settings: { hoverMode: "alt" } }));
  const pdf = await context.newPage(); await pdf.goto(extension + "/pdf.html"); await pdf.locator("#pdf-file").setInputFiles(path.join(root, "examples/reading-sample.pdf"));
  await pdf.locator("#pdf-text span").first().waitFor(); const sentence = pdf.locator("#pdf-text span").filter({ hasText: "serendipity" });
  await sentence.evaluate(e => e.id = "pdf-hover-word"); await altLookup(pdf, "#pdf-hover-word", "serendipity");
  await pdf.locator("#wordtrail-capture .save").click(); await pdf.locator("#wordtrail-capture").getByText("✓ 已收藏").waitFor();
  const result = await app.evaluate(async () => (await chrome.runtime.sendMessage({ channel: "wordtrail", type: "GET_STATE" })).data);
  const pdfWord = result.words.find(w => w.key === "serendipity"); assert.equal(pdfWord.sources[0].kind, "pdf"); assert.equal(pdfWord.sources[0].page, 1);
  assert.equal(pdfWord.sources[0].title, "reading-sample.pdf"); assert.ok(pdfWord.sources[0].context.includes("serendipity"));
  assert.equal(await pdf.evaluate(() => getSelection().toString()), "");
  pass("插件 PDF 文字层支持悬停取词，保留文件名、页码和原句");
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, `hover-results-${/Edge/.test(process.env.WORDTRAIL_BROWSER_EXECUTABLE || "") ? "edge" : "chrome"}.json`), JSON.stringify({ browser: context.browser().version(), checks, errors }, null, 2));
} finally { await context?.close(); server.close(); await fs.rm(profile, { recursive: true, force: true }); }
