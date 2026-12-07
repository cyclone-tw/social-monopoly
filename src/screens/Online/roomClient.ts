import type { CardType, ThemeId } from '../../domain/types';

export type Seat = { code: string; token: string };
export type Roll = { revision: number; playerIndex: number; from: number; points: number };
export type Mode = 'teacher' | 'self';
export type Feedback = { kind: 'incorrect'; option: number; tried: number[]; wrongWhy: string };
export type Outcome = {
  playerIndex: number; theme: ThemeId; cardId: string; scenario: string; type: CardType; options: string[];
  attempts: number; hintLevel: number; points: number; stamp: boolean; option: number | null;
  kind: 'correct' | 'revealed' | 'practice' | 'teacher';
  result?: 'done' | 'hinted' | 'retry'; accept?: number[]; why?: string; wrongWhy?: string;
};
export type LastTask = { cardId: string; theme: ThemeId; playerIndex: number; observed: string | null };
export type OnlineGame = {
  revision: number;
  phase: 'roll' | 'choose' | 'card' | 'turn_end' | 'finished';
  deck: 'A' | 'B';
  mode: Mode;
  sessionId: string;
  turn: number;
  turnLimit: number;
  currentPlayer: number;
  players: { name: string; pet?: string; position: number; score: number; stamps: ThemeId[] }[];
  layout: (ThemeId | null)[];
  openCard: {
    theme: ThemeId;
    card: {
      id: string; scenario: string; type: CardType; options?: string[];
      scaffolds: { level: number; text: string }[];
      hintsLeft: number; autoCheck: boolean; completionCriteria?: string; image?: string;
      correctCriteria?: string; accept?: number[]; why?: string;
    };
  } | null;
  task: { attempt: number; tried: number[]; thinkMs: number } | null;
  feedback: Feedback | null;
  outcome: Outcome | null;
  lastTask: LastTask | null;
  hintLevel: number;
  submission: { option?: number } | null;
  lastRoll: Roll | null;
};
export type LearningEvent = {
  eventId: string; eventAt: string; student: string; cardId: string; theme: string; cardType: string;
  attempt: number; option: number | ''; optionText: string; hintLevel: number; result: string; source: string;
  points: number; stamp: boolean; turn: number;
};
export type Records = {
  sessionId: string | null;
  events: LearningEvent[];
  central: {
    configured: boolean; target: 'teacher' | null; sent: number | null; pending: number | null; waiting: number;
    lastError?: { at: string; code: string } | null; paused?: string | null; title?: string;
  };
};
/** 教師自己的試算表連線狀態（伺服器只回給教師，不含網址與金鑰）。 */
export type SheetStatus = {
  connected: boolean; detached?: boolean; title?: string; rosterCount?: number; skipped?: number; rosterApplied?: boolean;
  error: string | null; at: string;
};
export type Snapshot = {
  room: { playerLimit: number; players: { name: string; pet?: string; online: boolean }[]; revision: number; roster: string[] | null };
  game: OnlineGame | null;
  sheet?: SheetStatus | null;
  /** 只給教師：這間房是不是用 Google 登入後開的（紀錄寫進老師的試算表）。 */
  linked?: boolean;
  isHost: boolean;
  hostOnline: boolean;
  playerIndex: number;
  /** 同一台裝置輪流玩：每位玩家都在這台作答，教師帶領時老師也在這台判定。 */
  local?: boolean;
};

export const roomPattern = /^[A-HJ-NP-Z2-9]{9}$/;
const storageKey = 'social-monopoly.online-seat';
const messages: Record<string, string> = {
  room_not_found: '找不到這個房間，請確認房間碼或請老師重新開房。',
  room_full: '這間房間的人數已滿。',
  game_started: '這局已經開始，請老師另開新房間。',
  empty_room: '至少要有一位學生加入才能開始。',
  duplicate_name: '這個代號已有玩家使用，請換一個。',
  pet_taken: '這隻動物剛被別人選走了，請換一隻。',
  invalid_pet: '請選一隻動物。',
  invalid_name: '請填寫 1 到 8 個字的代號。',
  unauthorized: '這個席位已失效，請回到房間入口。',
  stale_revision: '房間狀態剛更新，請確認畫面後再操作。',
  invalid_phase: '目前還不能進行這個操作。',
  invalid_option: '請先選擇一個作答選項。',
  rate_limited: '操作過於頻繁，請稍後再試。',
  not_your_turn: '請等到你的回合。',
  host_only: '只有教師可以執行這個操作。',
  too_fast: '先想一想再送出喔。',
  already_tried: '這個答案已經試過了，換一個想想看。',
  no_more_hints: '提示已經全部打開了。',
  not_in_roster: '請點選老師名單上的代號。',
};

/** 老師試算表相關的狀況，用老師看得懂的話說明下一步。 */
export const sheetMessages: Record<string, string> = {
  not_logged_in: '這間房間不是用 Google 登入後開的，沒有連結試算表。',
  google_revoked: 'Google 的授權已被移除或過期，請重新「用 Google 登入」；這段期間的紀錄會保留，登入後自動補寫。',
  google_token_failed: '暫時無法向 Google 取得授權，請稍後再試。',
  sheet_missing: '找不到您的紀錄試算表（可能被刪除或移到垃圾桶）。請在房間入口的「我的紀錄試算表」按「建立新的試算表」。',
  sheet_forbidden: '平台沒有權限使用這份試算表，請重新「用 Google 登入」。',
  roster_tab_missing: '試算表裡找不到「學生名單」工作表，學生改為自由填代號。',
  records_tab_missing: '試算表裡找不到「學習紀錄」工作表。請在房間入口的「我的紀錄試算表」按「建立新的試算表」。',
  sheet_rate_limited: 'Google 試算表暫時忙碌，稍後會自動重試。',
  google_timeout: 'Google 回應太慢，稍後會自動重試。',
  google_unreachable: '暫時連不到 Google，稍後會自動重試。',
  sheet_error: '讀取試算表時出了問題，請稍後再試。',
};
export const sheetMessage = (code: string) => sheetMessages[code] || '試算表連線未完成（' + code + '），請稍後再試。';

/** 老師的 Google 登入狀態。登入資料在伺服器，這台裝置只有登入狀態的 cookie。 */
export type TeacherAccount = {
  available: boolean; loggedIn: boolean; spreadsheetId?: string | null; title?: string; error?: string | null; pending?: number;
};
export const sheetLink = (id: string) => 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit';
export const loginMessages: Record<string, string> = {
  denied: '您取消了 Google 登入。不登入也能玩，紀錄只保存在房間 24 小時。',
  scope: '登入時沒有勾選「Google 雲端硬碟」權限，平台無法建立紀錄試算表。請再登入一次，並勾選該項。',
  expired: '登入逾時，請再按一次「用 Google 登入」。',
  failed: 'Google 登入沒有完成，請稍後再試。',
  unavailable: '這個網站還沒設定 Google 登入。',
  sheet_failed: '已登入，但建立紀錄試算表沒有成功，請按「建立新的試算表」再試一次。',
};

/** 幾毫秒後自動取消的 signal。不用 AbortSignal.timeout：Safari 16 以前沒有它，舊 iPad 會直接出錯。 */
export function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

async function teacherRequest<T>(path: string, method: 'GET' | 'POST'): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/teacher' + path, { method, credentials: 'same-origin', signal: timeoutSignal(20_000) });
  } catch { throw new RoomRequestError('network'); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RoomRequestError(data?.error || 'network');
  return data as T;
}
export const getTeacher = () => teacherRequest<TeacherAccount>('', 'GET');
export const signOutTeacher = () => teacherRequest<{ loggedIn: false }>('/signout', 'POST');
export const unlinkTeacher = () => teacherRequest<{ loggedIn: false; dropped?: number }>('/unlink', 'POST');
export const newTeacherSheet = () => teacherRequest<TeacherAccount>('/new-sheet', 'POST');

/** 錯誤代碼轉成給老師與學生看的說明。 */
export const errorMessage = (code: string) => messages[code] || '連線未完成，請稍後再試。';

export class RoomRequestError extends Error {
  code: string;
  constructor(code: string) {
    super(errorMessage(code));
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

export async function post<T>(path: string, body: Record<string, unknown>, timeout = 8000): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/rooms' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: timeoutSignal(timeout),
    });
  } catch { throw new RoomRequestError('network'); }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RoomRequestError(data?.error || 'network');
  return data as T;
}

/** 加入頁：老師設定名單時，列出還沒人用的代號；沒有名單回傳 null。 */
/** 加入前查房間：老師的代號名單（沒設定是 null）與已經被選走的動物。 */
export async function getRoster(code: string): Promise<{ roster: string[] | null; pets: string[] }> {
  const response = await fetch('/api/rooms/' + code + '/roster', { signal: timeoutSignal(8000) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RoomRequestError(data?.error || 'network');
  return { roster: data.roster ?? null, pets: Array.isArray(data.pets) ? data.pets.filter((p: unknown) => typeof p === 'string') : [] };
}

export async function getRecords(seat: Seat): Promise<Records> {
  let response: Response;
  try {
    response = await fetch('/api/rooms/' + seat.code + '/records', {
      headers: { Authorization: 'Bearer ' + seat.token },
      signal: timeoutSignal(8000),
    });
  } catch { throw new RoomRequestError('network'); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RoomRequestError(data?.error || 'network');
  return data as Records;
}
