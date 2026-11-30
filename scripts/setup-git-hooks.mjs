import { spawnSync } from "node:child_process";
import { chmod } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const git = args => spawnSync("git", args, { cwd: root, encoding: "utf8" });
const inside = git(["rev-parse", "--is-inside-work-tree"]);
if (inside.status !== 0 || inside.stdout.trim() !== "true") {
  console.log("当前目录没有 Git 仓库，跳过本地提交检查安装。");
  process.exit(0);
}
const configured = git(["config", "--get", "core.hooksPath"]);
const existing = configured.stdout.trim();
if (existing && existing !== ".githooks") {
  console.error(`已有 Git hooks 配置 ${existing}，未覆盖。请按 CONTRIBUTING.md 将 commitlint 检查接入已有 commit-msg hook。`);
  process.exit(1);
}
await chmod(path.join(root, ".githooks/commit-msg"), 0o755);
const result = git(["config", "--local", "core.hooksPath", ".githooks"]);
if (result.status !== 0) {
  console.error(result.stderr || "无法安装本地提交检查。"); process.exit(1);
}
console.log("已启用当前仓库的 commit-msg 检查，使用阿里巴巴 commitlint-config-ali。");
