import type { ThemeId } from './types';

export interface SlotDef {
  id: ThemeId;
  short: string;
  a: string;
  b: string;
}

export const SLOTS: SlotDef[] = [
  { id: 'S1', short: '自我認識', a: '自我認識與自我表達', b: '情緒辨識與調節' },
  { id: 'S2', short: '界線保護', a: '界線與自我保護', b: '衝突處理與問題解決' },
  { id: 'S3', short: '人際互動', a: '人際互動', b: '挫折與彈性' },
  { id: 'S4', short: '情境判斷', a: '規則與情境判斷', b: '規則與情境判斷' },
  { id: 'S5', short: '團隊合作', a: '合作與團隊技巧', b: '合作與團隊技巧' },
];

export const SLOT_ICON: Record<ThemeId, string> = {
  S1: 'self',
  S2: 'shield',
  S3: 'chats',
  S4: 'compass',
  S5: 'users',
};

export const slotOf = (id: ThemeId) => SLOTS.find((s) => s.id === id)!;

export const THEME_IDS: ThemeId[] = ['S1', 'S2', 'S3', 'S4', 'S5'];

export function defaultThemeNames(): Record<ThemeId, { name: string; short: string }> {
  const out = {} as Record<ThemeId, { name: string; short: string }>;
  SLOTS.forEach((s) => (out[s.id] = { name: s.a, short: s.short }));
  return out;
}

export function themeNameFor(
  deck: string,
  id: ThemeId,
  themeNames?: Record<ThemeId, { name: string; short: string }>,
): string {
  if (themeNames && themeNames[id]) return themeNames[id].name;
  const s = slotOf(id);
  return deck === 'B' ? s.b : s.a;
}
