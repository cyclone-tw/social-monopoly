import type { CardType, ThemeId } from '../../domain/types';

export type Seat = { code: string; token: string };
export type Roll = { revision: number; playerIndex: number; from: number; points: number };
export type OnlineGame = {
  revision: number;
  phase: 'roll' | 'choose' | 'card' | 'turn_end' | 'finished';
  deck: 'A' | 'B';
  turn: number;
  turnLimit: number;
  currentPlayer: number;
  players: { name: string; position: number; score: number; stamps: ThemeId[] }[];
  layout: (ThemeId | null)[];
  openCard: {
    theme: ThemeId;
    card: {
      id: string; scenario: string; type: CardType; options?: string[];
      scaffolds: { level: number; text: string }[];
      completionCriteria?: string; correctCriteria?: string;
    };
  } | null;
  hintLevel: number;
  submission: { option?: number } | null;
  lastRoll: Roll | null;
};
export type Snapshot = {
  room: { playerLimit: number; players: { name: string; online: boolean }[]; revision: number };
  game: OnlineGame | null;
  isHost: boolean;
  hostOnline: boolean;
  playerIndex: number;
};

export const roomPattern = /^[A-HJ-NP-Z2-9]{9}$/;
const storageKey = 'social-monopoly.online-seat';
const messages: Record<string, string> = {
  room_not_found: '找不到這個房間，請確認房間碼或請老師重新開房。',
  room_full: '這間房間的人數已滿。',
  game_started: '這局已經開始，請老師另開新房間。',
  empty_room: '至少要有一位學生加入才能開始。',
  duplicate_name: '這個代號已有玩家使用，請換一個。',
  invalid_name: '請填寫 1 到 8 個字的代號。',
  unauthorized: '這個席位已失效，請回到房間入口。',
  stale_revision: '房間狀態剛更新，請確認畫面後再操作。',
  invalid_phase: '目前還不能進行這個操作。',
  invalid_option: '請先選擇一個作答選項。',
  rate_limited: '操作過於頻繁，請稍後再試。',
  not_your_turn: '請等到你的回合。',
  host_only: '只有教師可以執行這個操作。',
};

export class RoomRequestError extends Error {
  code: string;
  constructor(code: string) {
    super(messages[code] || '連線未完成，請稍後再試。');
    this.code = code;
  }
}

export function readSeat(): Seat | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null') as Seat | null;
    return value && roomPattern.test(value.code) && typeof value.token === 'string' ? value : null;
  } catch { return null; }
}

export function saveSeat(seat: Seat | null) {
  try {
    if (seat) sessionStorage.setItem(storageKey, JSON.stringify(seat));
    else sessionStorage.removeItem(storageKey);
  } catch { /* 房間仍可在此頁遊玩。 */ }
}

export async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/rooms' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch { throw new RoomRequestError('network'); }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RoomRequestError(data?.error || 'network');
  return data as T;
}
