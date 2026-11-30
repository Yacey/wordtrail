import { api, send, Core } from "./shared/client.mjs";
const $ = s => document.querySelector(s);
function showError(error) {
  $("#popup-status").textContent = error.message || "操作失败，请重新打开拾词。";
  $("#retry").hidden = false;
}
async function run(action) { try { await action(); } catch (error) { showError(error); } }
async function update() {
  const state = await send("GET_STATE");
  $("#due").replaceChildren(document.createTextNode(Core.stats(state).due), Object.assign(document.createElement("span"), { textContent: " 个词" }));
  $("#retry").hidden = true;
  $("#quick-add button[type='submit']").disabled = false;
}
$("#review").onclick = () => run(() => send("OPEN_APP", { view: "review" }));
$("#library").onclick = () => run(() => send("OPEN_APP", { view: "library" }));
$("#pdf").onclick = () => run(async () => {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url && /^https?:/.test(tab.url) && /\.pdf(?:[?#]|$)/i.test(tab.url) ? `?url=${encodeURIComponent(tab.url)}` : "";
  await api.tabs.create({ url: api.runtime.getURL(`pdf.html${url}`) }); window.close();
});
$("#retry").onclick = () => run(async () => { await update(); $("#popup-status").textContent = "已连接拾词后台。"; });
$("#quick-add").onsubmit = async event => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try { const result = await send("SAVE_WORD", { text: $("#quick-text").value, meaning: $("#quick-meaning").value });
    $("#popup-status").textContent = result.duplicate ? "已在单词本中，复习进度已保留。" : "✓ 已收藏，今天就可以开始复习。";
    $("#quick-add").reset(); await update();
  } catch (err) { showError(err); }
  button.disabled = false;
};
run(update);
