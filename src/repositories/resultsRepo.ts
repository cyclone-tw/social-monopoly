import type { ResultRecord } from '../domain/types';
import { LS_KEYS, safeRead, safeWrite } from './keys';

export function loadResults(): ResultRecord[] {
  return safeRead<ResultRecord[]>(LS_KEYS.results) || [];
}

export function appendResult(rec: ResultRecord, keep: number): boolean {
  const all = loadResults();
  all.unshift(rec);
  return safeWrite(LS_KEYS.results, all.slice(0, keep));
}

export function clearResults(): boolean {
  return safeWrite(LS_KEYS.results, []);
}
