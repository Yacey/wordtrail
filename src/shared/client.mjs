import "./insights.js";
import "./core.js";
import { createSender } from "./connection.mjs";
export const Core = globalThis.WordTrail;
export const api = globalThis.browser || globalThis.chrome;
export const send = createSender(api);
export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function dateLabel(time, includeTime = true) {
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(time);
}
export function dueLabel(time) {
  const now = Date.now();
  if (time <= now) return "现在可复习";
  if (Core.localDate(time) === Core.localDate(now)) return `今天 ${dateLabel(time).split(" ").at(-1)}`;
  if (Core.localDate(time) === Core.localDate(Core.addDays(now, 1))) return "明天";
  return dateLabel(time, false);
}
export function speak(text) {
  if (!("speechSynthesis" in globalThis)) return false;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "en-US"; u.rate = 0.85;
  const voice = speechSynthesis.getVoices().find(v => v.lang === "en-US"); if (voice) u.voice = voice;
  speechSynthesis.speak(u); return true;
}
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
