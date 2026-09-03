import type { ConsoleSettings } from '../domain/types';
import { LS_KEYS, safeRead, safeWrite } from './keys';

export function loadConsoleSettings(): ConsoleSettings {
  return (
    safeRead<ConsoleSettings>(LS_KEYS.console) || {
      pinHash: null,
      activeDeckKey: 'A',
      lastOpenedAt: '',
    }
  );
}

export function saveConsoleSettings(s: ConsoleSettings): boolean {
  return safeWrite(LS_KEYS.console, s);
}

export async function sha256(text: string): Promise<string> {
  const enc = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
