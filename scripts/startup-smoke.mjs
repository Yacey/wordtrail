// Verify the delivered ZIPs with an isolated Edge/Chrome profile, including a wrong-package install.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { versions } from "./version.mjs";
const root = path.resolve(import.meta.dirname, ".."), project = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const { extensionVersion } = versions(project);
const packageLabel = process.env.WORDTRAIL_PACKAGE_LABEL || "";
if (packageLabel && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageLabel)) throw new Error("无效的预览标识");
const archiveVersion = `${extensionVersion}${packageLabel ? `-${packageLabel}` : ""}`;
const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "wordtrail-startup-")));
const executablePath = process.env.WORDTRAIL_BROWSER_EXECUTABLE || "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";
const browserLabel = /edge/i.test(executablePath) ? "edge" : "chrome";
const browserName = browserLabel === "edge" ? "Edge" : "Chrome";
const results = [];
async function reopenAfterReload(context, extensionUrl) {
  const page = await context.newPage();
  const deadline = Date.now() + 15000; let lastError;
  while (Date.now() < deadline) {
    try { await page.goto(extensionUrl + "/popup.html"); return page; }
    catch (error) {
      if (!/ERR_BLOCKED_BY_CLIENT|ERR_FAILED|ERR_ABORTED/.test(error.message)) throw error;
      lastError = error; await delay(200);
    }
  }
  throw lastError;
}
async function unpackZip(filename, destination) {
  const buffer = await fs.readFile(filename), end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, "ZIP 目录存在");
  const count = buffer.readUInt16LE(end + 10); let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(buffer.readUInt32LE(at), 0x02014b50);
    const method = buffer.readUInt16LE(at + 10), size = buffer.readUInt32LE(at + 20), nameLength = buffer.readUInt16LE(at + 28),
      extraLength = buffer.readUInt16LE(at + 30), commentLength = buffer.readUInt16LE(at + 32), offset = buffer.readUInt32LE(at + 42);
    const name = buffer.subarray(at + 46, at + 46 + nameLength).toString("utf8"), file = path.resolve(destination, name);
    assert.ok(file.startsWith(destination + path.sep), "ZIP 文件路径位于目标目录内");
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28);
    const compressed = buffer.subarray(start, start + size);
    assert.ok(method === 0 || method === 8);
    const data = method === 8 ? inflateRawSync(compressed) : compressed;
    await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data);
    at += 46 + nameLength + extraLength + commentLength;
  }
}
async function verify(browserPackage, manifestFix = false) {
  const label = browserPackage + (manifestFix ? "-manifest-fix" : "");
  const extensionPath = path.join(temp, label);
  await unpackZip(path.join(root, "releases", `wordtrail-${browserPackage}-${archiveVersion}.zip`), extensionPath);
  const manifest = JSON.parse(await fs.readFile(path.join(extensionPath, "manifest.json"), "utf8"));
  assert.equal(manifest.version, extensionVersion);
  const context = await chromium.launchPersistentContext(path.join(temp, "profile-" + label), {
    executablePath, headless: true, ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"],
    viewport: { width: 500, height: 700 }
  });
  const errors = [];
  context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  try {
    // Chrome's CDP loader can bypass this on first install, but reloading an
    // unpacked extension requires Developer mode just like a manual install.
    if (/Google Chrome/i.test(executablePath)) {
      const management = await context.newPage(); await management.goto("chrome://extensions/");
      const toggle = management.getByRole("switch", { name: /^(开发者模式|Developer mode)$/ });
      if (await toggle.getAttribute("aria-checked") !== "true") await toggle.click();
      await management.getByRole("switch", { name: /^(开发者模式|Developer mode)$/, checked: true }).waitFor();
      await management.close();
    }
    const browserCdp = await context.browser().newBrowserCDPSession();
    const { id } = await browserCdp.send("Extensions.loadUnpacked", { path: extensionPath });
    let popup = await context.newPage(); const extensionUrl = `chrome-extension://${id}`;
    await popup.goto(extensionUrl + "/popup.html");
    assert.equal(await popup.evaluate(() => chrome.runtime.getManifest().version), extensionVersion);
    if (browserPackage === "firefox") {
      await popup.getByText(/当前加载的是 Firefox 安装包/).waitFor();
      await popup.locator("#review").click(); await popup.locator("#library").click(); await popup.locator("#retry").click();
      assert.deepEqual(errors, []);
      console.log(`PASS Firefox 包在 ${browserName} 中显示正确安装提示，启动和按钮点击均无未捕获异常`);
      if (!manifestFix) { results.push({ package: browserPackage, wrongBrowser: true, errors }); return; }
      await unpackZip(path.join(root, "releases", `wordtrail-chrome-edge-manifest-fix-${archiveVersion}.zip`), extensionPath);
      await popup.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50)); await delay(100);
      popup = await reopenAfterReload(context, extensionUrl);
      console.log("PASS 原目录仅替换 manifest.json 后，后台配置恢复为 Chrome / Edge 版本");
    }
    await popup.waitForFunction(() => /^0\s*个词$/.test(document.querySelector("#due").textContent));
    await popup.locator("#quick-text").fill("resilience"); await popup.locator("#quick-meaning").fill("韧性");
    await popup.locator('#quick-add button[type="submit"]').click(); await popup.getByText(/已收藏，今天/).waitFor();
    const newPage = context.waitForEvent("page"); await popup.locator("#library").click();
    const library = await newPage; await library.waitForLoadState(); await library.locator(".word-row .term").getByText("resilience", { exact: true }).waitFor();
    console.log("PASS 解压后的 Chrome / Edge 安装包启动、弹窗收藏、打开单词本正常");
    await library.close();
    const workerCdp = await context.newCDPSession(popup); await workerCdp.send("ServiceWorker.enable");
    await workerCdp.send("ServiceWorker.stopAllWorkers");
    await popup.reload(); await popup.waitForFunction(() => /^1\s*个词$/.test(document.querySelector("#due").textContent));
    console.log("PASS 后台被停止后，重新打开弹窗能唤醒后台，原单词保留");
    await popup.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50));
    // Reload closes extension pages; wait independently of the old popup object.
    await delay(100);
    const reopened = await reopenAfterReload(context, extensionUrl);
    await reopened.waitForFunction(() => /^1\s*个词$/.test(document.querySelector("#due").textContent));
    console.log("PASS 扩展重新加载后，弹窗恢复且原单词保留");
    assert.deepEqual(errors, []);
    results.push({ package: label, browser: context.browser().version(), checks: ["ZIP 安装启动", "弹窗保存与导航", "后台停止后唤醒", "重新加载保留数据"], errors });
  } finally { await context.close(); }
}
try {
  await verify("firefox");
  await verify("firefox", true);
  await verify("chrome-edge");
  const out = path.join(root, "output/playwright"); await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, `startup-results-${browserLabel}.json`), JSON.stringify(results, null, 2));
} finally { await fs.rm(temp, { recursive: true, force: true }); }
