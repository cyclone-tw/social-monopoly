export const LS_KEYS = {
  settings: 'social.v2.settings',
  session: 'social.v2.session',
  decks: 'social.v2.decks',
  console: 'social.v2.console',
  results: 'social.v2.results',
  importTmp: 'social.v2.import.tmp',
} as const;

export function safeRead<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function safeWrite(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function safeRemove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

/** 寫入暫存鍵驗證容量可寫，成功後立即刪除；避免匯入等大型寫入造成 QuotaExceededError 半寫入。 */
export function canWrite(bytes: number): boolean {
  try {
    localStorage.setItem(LS_KEYS.importTmp, 'x'.repeat(Math.max(0, bytes)));
    localStorage.removeItem(LS_KEYS.importTmp);
    return true;
  } catch {
    safeRemove(LS_KEYS.importTmp);
    return false;
  }
}

export function storageUsageBytes(): number {
  let total = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    total += k.length + (localStorage.getItem(k)?.length || 0);
  }
  return total * 2; // UTF-16
}
