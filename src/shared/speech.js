(function (root) {
  "use strict";
  let current = null;
  function stop() {
    const previous = current; current = null;
    root.speechSynthesis?.cancel();
    previous?.onEnd?.();
  }
  function speak(text, callbacks = {}) {
    if (!root.speechSynthesis || !root.SpeechSynthesisUtterance) { callbacks.onError?.(); return false; }
    stop();
    const utterance = new root.SpeechSynthesisUtterance(String(text));
    const active = { ...callbacks, utterance }; current = active;
    utterance.lang = "en-US"; utterance.rate = 0.85;
    const voice = root.speechSynthesis.getVoices().find(v => v.lang === "en-US");
    if (voice) utterance.voice = voice;
    utterance.onstart = () => { if (current === active) callbacks.onStart?.(); };
    utterance.onend = () => { if (current === active) { current = null; callbacks.onEnd?.(); } };
    utterance.onerror = event => { if (current === active) { current = null; if (["canceled", "interrupted"].includes(event.error)) callbacks.onEnd?.(); else callbacks.onError?.(); } };
    try { root.speechSynthesis.speak(utterance); return true; }
    catch { current = null; callbacks.onError?.(); return false; }
  }
  root.WordTrailSpeech = { speak, stop };
})(globalThis);
