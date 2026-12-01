import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { versions } from "./version.mjs";
const root = path.resolve(import.meta.dirname, "..");
const project = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const { extensionVersion } = versions(project);
const lock = JSON.parse(await fs.readFile(path.join(root, "package-lock.json"), "utf8"));
if (lock.version !== project.version || lock.packages?.[""]?.version !== project.version) throw new Error("项目与锁文件版本不匹配");
async function walk(dir) { return (await Promise.all((await fs.readdir(dir, { withFileTypes: true })).map(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]))).flat(); }
for (const file of await walk(path.join(root, "src"))) {
  if (/\.(mjs|js)$/.test(file)) execFileSync(process.execPath, ["--check", file]);
}
for (const browser of ["chromium", "firefox"]) {
  const dir = path.join(root, "dist", browser), manifest = JSON.parse(await fs.readFile(path.join(dir, "manifest.json"), "utf8"));
  if (manifest.manifest_version !== 3 || manifest.version !== extensionVersion) throw new Error(`${browser} 清单版本不匹配`);
  if (browser === "chromium" && (!manifest.background.service_worker || "scripts" in manifest.background)) throw new Error("Chrome / Edge 安装包必须仅使用 service_worker 后台");
  if (browser === "firefox" && (!manifest.background.scripts?.length || "service_worker" in manifest.background)) throw new Error("Firefox 安装包必须使用 scripts 后台");
  const paths = [manifest.action.default_popup, manifest.options_ui.page.split("#")[0], ...Object.values(manifest.icons),
    ...(manifest.background.scripts || [manifest.background.service_worker]), ...manifest.content_scripts.flatMap(c => c.js)];
  for (const file of paths) await fs.access(path.join(dir, file));
  for (const file of (await walk(dir)).filter(p => p.endsWith(".html"))) {
    const html = await fs.readFile(file, "utf8");
    if (/\son\w+=/i.test(html) || /<script(?![^>]*\bsrc=)/i.test(html)) throw new Error(`发现内联脚本 ${file}`);
    for (const match of html.matchAll(/(?:src|href)="([^"#?]+)(?:[?#][^"]*)?"/g)) {
      if (/^(https?:|data:)/.test(match[1])) continue;
      await fs.access(path.resolve(path.dirname(file), match[1]));
    }
  }
}
console.log("源码语法、两套清单、本地页面引用与脚本策略检查通过。");
