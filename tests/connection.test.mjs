import { test } from "node:test";
import assert from "node:assert/strict";
import { createSender, installationIssue } from "../src/shared/connection.mjs";

function runtime(background, firefox = false) {
  return { id: "test", getManifest: () => ({ manifest_version: 3, background }),
    ...(firefox ? { getBrowserInfo: async () => ({ name: "Firefox" }) } : {}) };
}
test("Edge detects a Firefox-only background before attempting to send", async () => {
  let calls = 0;
  const api = { runtime: { ...runtime({ scripts: ["background.js"] }), sendMessage: async () => { calls++; } } };
  await assert.rejects(createSender(api)("GET_STATE"), /Firefox 安装包.*Chrome \/ Edge 安装包/);
  assert.equal(calls, 0);
});
test("Firefox accepts its event-page build and rejects a Chromium-only worker build", () => {
  assert.equal(installationIssue(runtime({ scripts: ["background.js"] }, true)), "");
  assert.match(installationIssue(runtime({ service_worker: "background.js" }, true)), /Firefox 安装包/);
  assert.equal(installationIssue(runtime({ service_worker: "background.js" })), "");
});
test("missing receiver is localized and a possibly completed mutation is never automatically retried", async () => {
  let calls = 0;
  const original = new Error("Could not establish connection. Receiving end does not exist.");
  const api = { runtime: { ...runtime({ service_worker: "background.js" }), sendMessage: async () => { calls++; throw original; } } };
  await assert.rejects(createSender(api)("SAVE_WORD", { text: "memory" }), error => {
    assert.match(error.message, /后台未启动/); assert.equal(error.cause, original); return true;
  });
  assert.equal(calls, 1);
});
test("successful requests retain their channel and operation even with conflicting payload keys", async () => {
  let message;
  const api = { runtime: { ...runtime({ service_worker: "background.js" }), sendMessage: async m => { message = m; return { ok: true, data: { total: 1 } }; } } };
  assert.deepEqual(await createSender(api)("GET_STATE", { channel: "wrong", type: "wrong" }), { total: 1 });
  assert.deepEqual(message, { channel: "wordtrail", type: "GET_STATE" });
});
test("background business errors and an invalidated context remain actionable", async () => {
  const api = { runtime: { ...runtime({ service_worker: "background.js" }), sendMessage: async () => ({ ok: false, error: "这个单词尚未到复习时间" }) } };
  await assert.rejects(createSender(api)("REVIEW_WORD"), /尚未到复习时间/);
  api.runtime.sendMessage = async () => { throw new Error("Extension context invalidated."); };
  await assert.rejects(createSender(api)("GET_STATE"), /刷新当前网页/);
  await assert.rejects(createSender(null)("GET_STATE"), /从浏览器扩展中打开/);
});
