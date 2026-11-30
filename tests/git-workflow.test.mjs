import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), cli = path.join(root, "node_modules/@commitlint/cli/cli.js");
const lint = message => spawnSync(process.execPath, [cli], { cwd: root, input: message, encoding: "utf8" });
const git = (cwd, args) => spawnSync("git", args, { cwd, encoding: "utf8" });

test("the official Alibaba configuration accepts its eight types and an optional lowercase scope", () => {
  for (const type of ["feat", "fix", "docs", "style", "test", "refactor", "chore", "revert"]) {
    const result = lint(`${type}(git): 配置提交规约\n`);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
  assert.equal(lint("docs: 补充开发指南\n").status, 0);
  assert.equal(lint("fix(pdf): preserve the selected sentence\n\nKeep the original source and page number.\n\nCloses #12\n").status, 0);
});

test("rejects non-Alibaba types, uppercase scopes, unstructured messages and oversized headers", () => {
  for (const message of ["feature(git): 增加功能", "perf(review): 优化队列", "build: update tools", "ci: add checks", "fix(PDF): 修复选词", "update files", "fix: end with a period.", "fix: " + "x".repeat(100)]) {
    const result = lint(message + "\n");
    assert.notEqual(result.status, 0, `意外接受：${message}`);
  }
});

test("the installed Git hook rejects an invalid commit, keeps the staged edit and accepts a valid commit", async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "wordtrail-commit-hook-"));
  try {
    await fs.mkdir(path.join(temp, ".githooks")); await fs.mkdir(path.join(temp, "scripts"));
    await fs.copyFile(path.join(root, ".githooks/commit-msg"), path.join(temp, ".githooks/commit-msg"));
    await fs.copyFile(path.join(root, "scripts/setup-git-hooks.mjs"), path.join(temp, "scripts/setup-git-hooks.mjs"));
    await fs.copyFile(path.join(root, "commitlint.config.cjs"), path.join(temp, "commitlint.config.cjs"));
    await fs.symlink(path.join(root, "node_modules"), path.join(temp, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(git(temp, ["init", "-b", "feature/check-hook"]).status, 0);
    git(temp, ["config", "user.name", "WordTrail Test"]); git(temp, ["config", "user.email", "test@example.invalid"]);
    git(temp, ["config", "commit.gpgsign", "false"]);
    const setup = spawnSync(process.execPath, ["scripts/setup-git-hooks.mjs"], { cwd: temp, encoding: "utf8" });
    assert.equal(setup.status, 0, setup.stderr);
    assert.equal(git(temp, ["config", "--local", "--get", "core.hooksPath"]).stdout.trim(), ".githooks");
    await fs.writeFile(path.join(temp, "example.txt"), "A focused change.\n");
    git(temp, ["add", "example.txt"]);
    const invalid = git(temp, ["commit", "-m", "update files"]);
    assert.notEqual(invalid.status, 0, invalid.stdout + invalid.stderr);
    assert.notEqual(git(temp, ["rev-parse", "--verify", "HEAD"]).status, 0);
    assert.equal(git(temp, ["diff", "--cached", "--name-only"]).stdout.trim(), "example.txt");
    const valid = git(temp, ["commit", "-m", "docs(git): 增加提交检查示例"]);
    assert.equal(valid.status, 0, valid.stdout + valid.stderr);
    assert.equal(git(temp, ["show", "-s", "--format=%s", "HEAD"]).stdout.trim(), "docs(git): 增加提交检查示例");

    git(temp, ["config", "--local", "core.hooksPath", ".existing-hooks"]);
    const preserve = spawnSync(process.execPath, ["scripts/setup-git-hooks.mjs"], { cwd: temp, encoding: "utf8" });
    assert.notEqual(preserve.status, 0);
    assert.equal(git(temp, ["config", "--local", "--get", "core.hooksPath"]).stdout.trim(), ".existing-hooks");
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
