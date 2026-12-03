import { useEffect } from 'react';

/**
 * 題目朗讀（瀏覽器內建語音）。全站只會有一段朗讀在播：
 * 念新的之前先停舊的；換題、關掉題目卡、離開頁面時也會停。
 */
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// 留住目前的 utterance，避免被回收後收不到結束事件（Safari）。
let current: SpeechSynthesisUtterance | null = null;

export function stopSpeech() {
  if (!canSpeak()) return;
  current = null;
  window.speechSynthesis.cancel();
}

export function speak(text: string, rate = 0.9) {
  if (!canSpeak() || !text.trim()) return;
  stopSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-TW';
  utterance.rate = rate;
  utterance.onend = () => { if (current === utterance) current = null; };
  current = utterance;
  window.speechSynthesis.speak(utterance);
}

/** key 改變（換到下一題、題目卡關掉）或元件卸下時停止朗讀。 */
export function useStopSpeechOnChange(key: unknown) {
  useEffect(() => stopSpeech, [key]);
}

if (canSpeak()) window.addEventListener('pagehide', stopSpeech);
