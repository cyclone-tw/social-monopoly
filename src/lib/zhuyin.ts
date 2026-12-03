import { useSyncExternalStore } from 'react';

/**
 * 題目卡的注音（字嗨注音標楷子集，見 scripts/build-zhuyin-font.py）。
 * 開關記在這台裝置；第一次打開才載入字型：內建題庫的字在 core 檔，
 * 自訂題庫用到其他常用字時，瀏覽器才會去載 common 檔。
 */
const KEY = 'social-monopoly.zhuyin.v1';
const listeners = new Set<() => void>();
let on = read();
let fontAdded = false;

function read() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function addFont() {
  if (fontAdded || typeof document === 'undefined') return;
  fontAdded = true;
  const base = import.meta.env.BASE_URL;
  const face = (name: string, range = '') => `@font-face { font-family: "SM Bpmf Kai ${name}"; src: url("${base}fonts/sm-bpmf-kai-${name.toLowerCase()}.woff2") format("woff2"); font-display: swap;${range} }`;
  const style = document.createElement('style');
  // common 檔只收漢字：英文字母、半形標點不會讓瀏覽器去下載它
  style.textContent = face('Core') + '\n' + face('Common', ' unicode-range: U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF;');
  document.head.append(style);
}

export function setZhuyin(value: boolean) {
  on = value;
  try { localStorage.setItem(KEY, value ? '1' : '0'); } catch { /* 無痕模式存不了就只在這次有效 */ }
  if (value) addFont();
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => on;
const serverSnapshot = () => false;

export function useZhuyin() {
  const value = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  if (value) addFont();
  return value;
}
