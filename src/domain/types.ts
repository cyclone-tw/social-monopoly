// 題庫與棋盤的型別定義（對應《社交心任務 系統架構書 v2.1》§5 資料模型）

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
  /** 分享這題的老師（老師自己填的稱呼，不放 email）。 */
  contributor?: string;
}

export interface Tile {
  index: number;
  kind: 'start' | 'theme' | 'choice';
  themeId?: ThemeId;
  isStart: boolean;
  grid: { row: number; col: number };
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
export interface DeckHealth {
  deckKey: DeckKey;
  countsByTheme: Record<ThemeId, number>;
  playable: boolean;
  issues: ImportIssue[];
}
