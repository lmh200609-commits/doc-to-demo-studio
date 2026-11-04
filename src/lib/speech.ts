// 朗读评语：第一版以屏幕输出为主，朗读默认关闭
let ttsEnabled = false;
export const setTTS = (v: boolean) => { ttsEnabled = v; };
export function speak(text: string) {
  if (!ttsEnabled || typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  window.speechSynthesis.speak(u);
}
