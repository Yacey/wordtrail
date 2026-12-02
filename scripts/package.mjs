import fs from "node:fs/promises";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { versions } from "./version.mjs";
const root = path.resolve(import.meta.dirname, ".."), releases = path.join(root, "releases");
const project = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const { extensionVersion } = versions(project);
const labelIndex = process.argv.indexOf("--label");
const label = labelIndex >= 0 ? process.argv[labelIndex + 1] : "";
if (labelIndex >= 0 && (!label || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label))) throw new Error("预览标识须为小写英文、数字和短横线，例如 hover-preview。");
const archiveVersion = `${extensionVersion}${label ? `-${label}` : ""}`;
await fs.mkdir(releases, { recursive: true });
function crc32(buffer) { let crc = 0xffffffff; for (const b of buffer) { crc ^= b; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return (crc ^ 0xffffffff) >>> 0; }
async function files(dir, prefix = "", sourceOnly = false) {
  const result = [];
  for (const entry of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === ".DS_Store") continue;
    if (sourceOnly && ([".venv", "__pycache__", "stanza_resources"].includes(entry.name) || /^\.env(?:\.|$)/.test(entry.name) && entry.name !== ".env.example")) continue;
    if (sourceOnly && !prefix && ["node_modules", "dist", "output", "releases", ".git"].includes(entry.name)) continue;
    const name = prefix + entry.name, file = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(file, name + "/", sourceOnly));
    else result.push({ name, data: await fs.readFile(file) });
  }
  return result;
}
function zip(entries) {
  const locals = [], centrals = []; let offset = 0;
  for (const { name, data } of entries) {
    const filename = Buffer.from(name), compressed = deflateRawSync(data, { level: 9 }), crc = crc32(data);
    const header = Buffer.alloc(30); header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0x5d7e, 12); header.writeUInt32LE(crc, 14); header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(filename.length, 26);
    // Mark the creator as Unix so Apple's unzip respects UTF-8 Chinese filenames.
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x0314, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0x5d7e, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(0x81a40000, 38); central.writeUInt32LE(offset, 42);
    locals.push(header, filename, compressed); centrals.push(central, filename); offset += header.length + filename.length + compressed.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
for (const [browser, name] of [["chromium", "chrome-edge"], ["firefox", "firefox"]]) {
  const artifact = path.join(releases, `wordtrail-${name}-${archiveVersion}.zip`);
  const manifest = JSON.parse(await fs.readFile(path.join(root, "dist", browser, "manifest.json"), "utf8"));
  if (manifest.version !== extensionVersion) throw new Error("构建版本与项目不一致，请先重新构建。");
  const entries = await files(path.join(root, "dist", browser));
  entries.push({ name: "INSTALL.md", data: Buffer.from(await fs.readFile(path.join(root, "README.md"))) });
  for (const file of ["README.md", "CONTRIBUTING.md", "VERSIONING.md", "CHANGELOG.md", "PRIVACY.md", "LICENSE", "docs/TESTING.md", "docs/验收指南.md", "docs/翻译服务调研.md", "docs/朗读服务说明.md", "docs/词典数据说明.md", "docs/review.png", "docs/learning-details.png", "docs/selection.png", "docs/hover.png", "examples/reading-sample.pdf", "services/stanza/README.md"]) entries.push({ name: file, data: await fs.readFile(path.join(root, file)) });
  await fs.writeFile(artifact, zip(entries)); console.log(artifact);
}
const manifestFix = path.join(releases, `wordtrail-chrome-edge-manifest-fix-${archiveVersion}.zip`);
await fs.writeFile(manifestFix, zip([
  { name: "manifest.json", data: await fs.readFile(path.join(root, "dist/chromium/manifest.json")) },
  { name: "修复说明.txt", data: Buffer.from(`适用于已安装的拾词 ${extensionVersion}（Chrome / Edge）。\n\n1. 将此 manifest.json 覆盖到浏览器当前加载的拾词文件夹，与 popup.html 放在同一层。\n2. 在 chrome://extensions 或 edge://extensions 对拾词点击重新加载。\n3. 清除先前保存的错误记录，重新打开插件，并刷新原来的网页。\n\n无需卸载扩展，保持原安装路径可保留单词与复习进度。\n此补丁只包含启动配置；不要将补丁单独作为完整插件加载。\n`) }
]));
console.log(manifestFix);
const source = await files(root, "", true);
await fs.writeFile(path.join(releases, `wordtrail-source-${archiveVersion}.zip`), zip(source));
console.log(path.join(releases, `wordtrail-source-${archiveVersion}.zip`));
const stanzaFiles = ["README.md", "requirements.txt", "server.py"];
const companion = [];
for (const file of stanzaFiles) companion.push({ name: `services/stanza/${file}`, data: await fs.readFile(path.join(root, "services/stanza", file)) });
companion.push({ name: "README.md", data: await fs.readFile(path.join(root, "services/stanza/README.md")) });
companion.push({ name: "LICENSE", data: await fs.readFile(path.join(root, "LICENSE")) });
const companionPath = path.join(releases, `wordtrail-stanza-service-${archiveVersion}.zip`);
await fs.writeFile(companionPath, zip(companion)); console.log(companionPath);
