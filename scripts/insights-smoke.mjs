// Real extension UI; online services use controlled responses in the isolated worker.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, ".."), temp = await fs.mkdtemp(path.join(os.tmpdir(), "wordtrail-insights-"));
const extensionPath = path.join(temp, "extension"), out = path.join(root, "output/playwright");
await fs.cp(path.join(root, "dist/chromium"), extensionPath, { recursive: true });
// Pregrant host permissions to avoid automating native consent dialogs. Normal
// packages retain optional permissions and ask only when the user enables lookup.
const manifestPath = path.join(extensionPath, "manifest.json"), manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
manifest.host_permissions = ["https://edge.microsoft.com/*", "https://translate.googleapis.com/*", "https://api.dictionaryapi.dev/*", "https://api.cognitive.microsofttranslator.com/*"];
await fs.writeFile(manifestPath, JSON.stringify(manifest));
let context; const errors = [], checks = [];
const pass = title => { checks.push(title); console.log("PASS", title); };
try {
  context = await chromium.launchPersistentContext(path.join(temp, "profile"), { executablePath: process.env.WORDTRAIL_BROWSER_EXECUTABLE || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true, viewport: { width: 1360, height: 1050 }, ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"] });
  context.on("page", p => p.on("pageerror", err => errors.push(err.message)));
  const cdp = await context.browser().newBrowserCDPSession(), { id } = await cdp.send("Extensions.loadUnpacked", { path: extensionPath });
  const extensionUrl = `chrome-extension://${id}`, app = await context.newPage(); await app.goto(extensionUrl + "/app.html#library");
  await app.getByRole("button", { name: "＋ 收藏新词" }).waitFor();
  await app.getByRole("button", { name: "＋ 收藏新词" }).click(); await app.locator("#word-text").fill("learn");
  await app.locator("#word-meaning").inputValue().then(async value => { if (!value) await app.waitForFunction(() => document.querySelector("#word-meaning").value.includes("学习")); });
  assert.ok((await app.locator("#word-insights").textContent()).includes("learned / learnt"));
  await app.locator('#word-form button[type="submit"]').click(); await app.locator("#word-dialog").waitFor({ state: "hidden" });
  await app.locator("[data-edit]").click(); await app.locator(".learning-content").waitFor();
  const detail = await app.locator("#word-insights").textContent();
  for (const text of ["动词", "词形变化", "learned / learnt", "例句与用法", "相关词组", "learn from"]) assert.ok(detail.includes(text), text);
  await fs.mkdir(out, { recursive: true }); await app.screenshot({ path: path.join(out, "learning-details.png"), fullPage: true });
  await app.locator('#word-dialog [data-close]').first().click(); pass("无需手填释义即可收藏，并显示词性、词形、例句、词组及来源");
  const worker = context.serviceWorkers().find(w => w.url().startsWith(extensionUrl)) || await context.waitForEvent("serviceworker");
  await worker.evaluate(() => {
    const originalFetch = globalThis.fetch;
    globalThis.__lookupCalls = [];
    globalThis.fetch = async (input, options = {}) => {
      const url = String(input); if (!url.startsWith("https:")) return originalFetch(input, options);
      globalThis.__lookupCalls.push({ url, body: options.body, headers: options.headers });
      if (url.includes("dictionaryapi.dev")) return new Response(JSON.stringify([{ word: "learn", meanings: [{ partOfSpeech: "verb", definitions: [{ definition: "Gain knowledge.", example: "We learn something new each day." }] }], sourceUrls: ["https://en.wiktionary.org/wiki/learn"], license: { name: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" } }]), { headers: { "content-type": "application/json" } });
      if (globalThis.__lookupFail) return new Response("{}", { status: 429 });
      if (url.includes("translate.googleapis.com")) return new Response(JSON.stringify([[["谷歌测试释义", "learn"]], null, "en"]));
      return new Response(JSON.stringify([{ translations: [{ text: url.includes("edge.microsoft.com") ? "微软测试释义" : "Azure 测试释义", to: "zh-Hans" }] }]));
    };
  });
  await app.locator('[data-nav="settings"]').click(); await app.locator("#lookup-online").check();
  await app.locator('#lookup-settings button[type="submit"]').click(); await app.getByText("词典设置已保存。下一次查询时生效。").waitFor();
  await app.locator('[data-nav="library"]').click(); await app.locator("[data-edit]").click(); await app.locator("#enrich-word").click();
  await app.waitForFunction(() => document.querySelector("#word-meaning").value === "微软测试释义");
  await app.locator('#word-dialog [data-close]').first().click(); pass("开启微软免密钥翻译后，已有单词可补全中文释义和在线例句");
  await app.locator('[data-nav="settings"]').click(); await app.locator("#lookup-provider").selectOption("google");
  assert.ok(await app.locator("#microsoft-fields").isHidden());
  await app.locator('#lookup-settings button[type="submit"]').click();
  await app.getByText("词典设置已保存。下一次查询时生效。").waitFor();
  await app.locator('[data-nav="library"]').click(); await app.locator("[data-edit]").click(); await app.locator("#enrich-word").click();
  await app.waitForFunction(() => document.querySelector("#word-meaning").value === "谷歌测试释义");
  await app.locator("#word-meaning").fill("我自己修正的释义"); await app.locator('#word-form button[type="submit"]').click();
  await app.locator("#word-dialog").waitFor({ state: "hidden" });
  await app.locator("[data-edit]").click(); await app.locator("#enrich-word").click();
  await app.waitForFunction(() => !document.querySelector("#enrich-word").disabled);
  assert.equal(await app.locator("#word-meaning").inputValue(), "我自己修正的释义");
  await app.locator('#word-dialog [data-close]').first().click(); pass("切换谷歌翻译无需密钥，且后续补全保留用户手动修正");
  await app.locator('[data-nav="settings"]').click(); await app.locator("#lookup-provider").selectOption("microsoft");
  await app.locator("#microsoft-key").fill("isolated-test-key"); await app.locator("#microsoft-region").fill("eastasia");
  await app.evaluate(() => window.dispatchEvent(new Event("focus")));
  assert.equal(await app.locator("#microsoft-key").inputValue(), "isolated-test-key");
  await app.locator('#lookup-settings button[type="submit"]').click();
  await app.getByText("词典设置已保存。下一次查询时生效。").waitFor(); assert.equal(await app.locator("#microsoft-key").inputValue(), "");
  const event = app.waitForEvent("download"); await app.locator("#export-json").click(); const downloaded = await event;
  const backupPath = path.join(out, "insights-backup.json"); await downloaded.saveAs(backupPath);
  const backup = await fs.readFile(backupPath, "utf8"); assert.ok(!backup.includes("isolated-test-key"));
  const parsed = JSON.parse(backup); assert.ok(parsed.data.words[0].insights.forms.length);
  assert.ok((await app.locator("main").textContent()).includes("卸载插件会清除本地数据"));
  await app.reload(); await app.locator("#lookup-provider").waitFor(); assert.equal(await app.locator("#lookup-provider").inputValue(), "microsoft");
  await app.locator("#clear-microsoft-key").click(); await app.getByText("已清除密钥，在线补充已关闭。").waitFor();
  const config = await app.evaluate(async () => (await chrome.runtime.sendMessage({ channel: "wordtrail", type: "GET_LOOKUP_CONFIG" })).data);
  assert.equal(config.keyConfigured, false); assert.equal(config.onlineEnabled, false);
  pass("密钥配置保存、输入框清空、备份排除密钥、重开保持设置及主动删除密钥");
  assert.deepEqual(errors, []); pass("上述真实浏览器界面流程无未捕获异常");
  await fs.writeFile(path.join(out, "insights-results.json"), JSON.stringify({ browser: context.browser().version(), checks, errors, network: "isolated controlled service responses" }, null, 2));
} finally { await context?.close(); await fs.rm(temp, { recursive: true, force: true }); }
