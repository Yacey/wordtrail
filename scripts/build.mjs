import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";
import { versions } from "./version.mjs";
const root = path.resolve(import.meta.dirname, ".."), require = createRequire(import.meta.url);
const project = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const { extensionVersion } = versions(project);
let packageRoot;
try { packageRoot = path.dirname(require.resolve("pdfjs-dist/package.json")); }
catch { packageRoot = process.env.WORDTRAIL_PDFJS_DIR; }
if (!packageRoot) throw new Error("请先 npm install，或提供 WORDTRAIL_PDFJS_DIR。");
const pkg = JSON.parse(await fs.readFile(path.join(packageRoot, "package.json"), "utf8"));
if (pkg.version !== "5.6.205") throw new Error(`PDF.js 版本应为 5.6.205，实际为 ${pkg.version}`);
const manifest = {
  manifest_version: 3, name: "拾词 · WordTrail", short_name: "拾词", version: extensionVersion,
  description: "在网页和 PDF 中划词收藏，保存出处与所在整句，用间隔复习把遇见的词留在记忆里。",
  permissions: ["storage", "contextMenus", "alarms", "activeTab"], optional_permissions: ["notifications"],
  optional_host_permissions: ["http://*/*", "https://*/*"],
  action: { default_popup: "popup.html", default_title: "拾词 · 今天也记住一点", default_icon: { 16: "icons/icon16.png", 32: "icons/icon32.png", 48: "icons/icon48.png", 128: "icons/icon128.png" } },
  icons: { 16: "icons/icon16.png", 32: "icons/icon32.png", 48: "icons/icon48.png", 128: "icons/icon128.png" },
  options_ui: { page: "app.html#settings", open_in_tab: true },
  content_scripts: [{ matches: ["http://*/*", "https://*/*", "file:///*"], js: ["shared/insights.js", "shared/core.js", "shared/speech.js", "shared/capture.js", "shared/syntax-ui.js", "content.js"], run_at: "document_idle", all_frames: true }],
  web_accessible_resources: [{ resources: ["speech-player.html", "speech-player.js"], matches: ["<all_urls>"] }],
  content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'" }
};
function crc32(buffer) { let crc = 0xffffffff; for (const byte of buffer) { crc ^= byte; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const tag = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4); length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([tag, data]))); return Buffer.concat([length, tag, data, crc]); }
function icon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size), scale = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
      const u = (x + (sx + .5) / scale) / size, v = (y + (sy + .5) / scale) / size;
      const dx = Math.max(.19 - u, 0, u - .81), dy = Math.max(.19 - v, 0, v - .81);
      if (dx * dx + dy * dy > .18 * .18) continue;
      const leafL = ((u - .345) / .17) ** 2 + ((v - .48) / .245) ** 2 < 1 && u + .2 * v < .53;
      const leafR = ((u - .655) / .17) ** 2 + ((v - .48) / .245) ** 2 < 1 && u - .2 * v > .47;
      const stem = Math.abs(u - .5) < .025 && v > .46 && v < .78;
      const c = leafL || leafR || stem ? [244, 246, 223] : [43, 99, 77];
      r += c[0]; g += c[1]; b += c[2]; a++;
    }
    const offset = y * (size * 4 + 1) + 1 + x * 4;
    if (a) { raw[offset] = r / a; raw[offset + 1] = g / a; raw[offset + 2] = b / a; raw[offset + 3] = a / (scale * scale) * 255; }
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
for (const browser of ["chromium", "firefox"]) {
  const dest = path.join(root, "dist", browser); await fs.rm(dest, { recursive: true, force: true });
  await fs.cp(path.join(root, "src"), dest, { recursive: true });
  const vendor = path.join(dest, "vendor/pdfjs"); await fs.mkdir(vendor, { recursive: true });
  for (const name of ["pdf.mjs", "pdf.worker.mjs"]) await fs.copyFile(path.join(packageRoot, "build", name), path.join(vendor, name));
  for (const name of ["cmaps", "standard_fonts", "wasm"]) await fs.cp(path.join(packageRoot, name), path.join(vendor, name), { recursive: true });
  await fs.copyFile(path.join(packageRoot, "LICENSE"), path.join(vendor, "LICENSE"));
  const css = await fs.readFile(path.join(packageRoot, "web/pdf_viewer.css"), "utf8");
  const start = css.indexOf(".textLayer{"), end = css.indexOf(".textLayerImages{");
  if (start < 0 || end < start) throw new Error("未找到 PDF.js 文字层样式");
  await fs.writeFile(path.join(vendor, "text-layer.css"), `/* PDF.js 5.6.205, Apache-2.0. See LICENSE. */\n${css.slice(start, end)}`);
  await fs.mkdir(path.join(dest, "icons"));
  for (const size of [16, 32, 48, 128]) await fs.writeFile(path.join(dest, `icons/icon${size}.png`), icon(size));
  const config = structuredClone(manifest);
  config.name += browser === "chromium" ? "（Chrome / Edge 版）" : "（Firefox 版）";
  if (browser === "chromium") { config.background = { service_worker: "background.js" }; config.minimum_chrome_version = "130"; }
  else {
    config.background = { scripts: ["shared/insights.js", "shared/core.js", "shared/dictionary.js", "shared/syntax.js", "shared/speech-service.js", "background.js"] };
    config.browser_specific_settings = { gecko: { id: "wordtrail@yacey.local", strict_min_version: "142.0", data_collection_permissions: { required: ["none"], optional: ["websiteContent"] } } };
  }
  await fs.writeFile(path.join(dest, "manifest.json"), JSON.stringify(config, null, 2) + "\n");
  console.log(`Built ${browser}: ${dest}`);
}
