// 核心型別定義 — 對應《社交心任務 系統架構書 v2.1》§5 資料模型 與 §10 教師後台擴充

export type ThemeId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
export type DeckKey = 'A' | 'B' | `custom:${string}`;
export type CardType = 'open' | 'choice' | 'truefalse' | 'picture' | 'perform';

export interface Theme {
  id: ThemeId;
  shortName: string;
  color: string;
  icon: string;
}

export interface ScaffoldHint {
  level: 1 | 2 | 3;
  text: string;
  reduceOptionsTo?: number;
  imageUrl?: string;
}

/** 自主練習可自動判定的正解。accept 為選項索引；是非題 0＝適合、1＝不適合。沒有 check 的題目走引導或教師判定。 */
export interface AnswerCheck {
  mode: 'auto';
  accept: number[];
  why: string;
  /** 選錯時的說明，鍵為錯誤選項索引；不洩漏正解。 */
  wrong?: Record<string, string>;
}

export interface TaskCard {
  id: string;
  deck: DeckKey;
  themeId: ThemeId;
  title?: string;
  scenario: string;
  type: CardType;
  answerMode: string;
  options?: string[];
  images?: string[];
  correctCriteria: string;
  completionCriteria: string;
  scaffolds: ScaffoldHint[];
  check?: AnswerCheck;
  /** 情境圖：站內路徑（/scenes/…）或 https 網址。 */
  image?: string;
  note?: string;
}

export interface Tile {
  index: number;
  kind: 'start' | 'theme' | 'choice';
  themeId?: ThemeId;
  isStart: boolean;
  grid: { row: number; col: number };
}

export interface Passport {
  stamps: ThemeId[];
  stampedAt: Partial<Record<ThemeId, number>>;
}

export type ScoreResult = 'done' | 'scaffolded' | 'retry' | 'pass_start' | 'bonus';

export interface ScoreEvent {
  turn: number;
  tileIndex: number;
  cardId?: string;
  themeId?: ThemeId;
  result: ScoreResult;
  scaffoldLevelUsed: 0 | 1 | 2 | 3;
  newStamp: boolean;
  points: number;
  at: number;
}

export interface Player {
  id: string;
  order: number;
  name: string;
  avatarId: string;
  position: number;
  score: number;
  laps: number;
  passport: Passport;
  history: ScoreEvent[];
  lastScoreAt: number;
}

export interface ScoringWeights {
  done: number;
  hinted: number;
  hintedByLevel?: [number, number, number];
  useHintedByLevel: boolean;
  retry: number;
  stamp: number;
  passStart: number;
}

export interface GameConfig {
  deck: DeckKey;
  playerCount: 1 | 2 | 3 | 4;
  endCondition: {
    type: 'allStamps';
    turnLimit?: number;
    timeLimitMin?: number;
  };
  scoring: ScoringWeights;
  scaffoldLevels: 1 | 2 | 3;
  soundOn: boolean;
  cardFontSize: 24 | 28 | 32;
  speechRate: 0.8 | 0.9 | 1.0 | 1.1;
  reduceMotion: 'on' | 'off' | 'system';
  historyKeep: 10 | 50 | 100;
}

export type GamePhase =
  | 'SETUP' | 'IDLE' | 'ROLLING' | 'MOVING' | 'CHOOSING' | 'CARD_OPEN'
  | 'SCAFFOLDING' | 'SCORING' | 'TURN_END' | 'GAME_OVER';

export interface GameState {
  schemaVersion: 2;
  sessionId: string;
  config: GameConfig;
  layout: (ThemeId | null)[];
  players: Player[];
  currentPlayerIndex: number;
  turn: number;
  phase: GamePhase;
  lastDice?: number;
  openCardId?: string;
  openCardThemeId?: ThemeId;
  scaffoldLevel: 0 | 1 | 2 | 3;
  piles: Record<ThemeId, string[]>;
  recent: Record<ThemeId, string[]>;
  startedAt: number;
  deckSnapshot: TaskCard[];
  themeNames: Record<ThemeId, { name: string; short: string }>;
}

/* ── 教師後台：自訂題庫 ── */
export interface CustomDeck {
  deckKey: `custom:${string}`;
  title: string;
  author?: string;
  schemaVersion: number;
  themes: Record<ThemeId, { name: string; short: string }>;
  cards: TaskCard[];
  createdAt: string;
  updatedAt: string;
}

export interface ConsoleSettings {
  pinHash: string | null;
  activeDeckKey: DeckKey;
  lastOpenedAt: string;
}

export type IssueLevel = 'error' | 'warning';
export interface ImportIssue {
  code: string;
  level: IssueLevel;
  cardIndex?: number;
  cardId?: string;
  field?: string;
  message: string;
}
export interface ImportReport {
  ok: boolean;
  deck: CustomDeck | null;
  accepted: number;
  rejected: number;
  issues: ImportIssue[];
}

export interface DeckHealth {
  deckKey: DeckKey;
  countsByTheme: Record<ThemeId, number>;
  playable: boolean;
  issues: ImportIssue[];
}

export interface ResultRecord {
  sessionId: string;
  at: number;
  deck: DeckKey;
  durationMin: number;
  endReason: 'stamps' | 'turns' | 'time' | 'manual';
  turns: number;
  players: {
    name: string;
    avatarId: string;
    score: number;
    stamps: ThemeId[];
    doneCount: number;
    byTheme: Record<ThemeId, { done: number; hinted: number; retry: number; scaffoldLevels: number[] }>;
    rank: number;
  }[];
}
