import type { CardType, ScaffoldHint } from './types';

/** 附錄 B：通用鷹架範本，依題型自動帶入，教師可再依「學生可能出現的錯誤反應」調整文字。 */
const TEMPLATES: Record<CardType, [string, string, string]> = {
  choice: [
    '再讀一次題目，圈出關鍵字。這題在練習「{theme}」。',
    '把選項縮成兩個，哪一個比較安全／合適？',
    '老師先示範一次，我們再一起做一次。',
  ],
  truefalse: [
    '想一想，這樣做的話會發生什麼事？',
    '如果是你的好朋友這樣做，你會提醒他什麼？',
    '老師說一次正確的做法，你跟著說一次。',
  ],
  open: [
    '這題在問你「怎麼做」，不是「對或錯」。',
    '可以這樣開始：「我覺得……」「我可以……」',
    '老師先講一個做法，你再想一個不一樣的。',
  ],
  picture: [
    '看看圖片裡的人在做什麼？',
    '只看這兩張圖，哪一張是對的？',
    '老師指出正確的那一張，並說明為什麼。',
  ],
  perform: [
    '想想看，這個時候可以說什麼話？',
    '照著這個句型說一次：「謝謝你……」',
    '老師示範動作與語氣，學生跟著做一次。',
  ],
};

export function templateScaffolds(type: CardType, themeName: string, optionCount?: number): ScaffoldHint[] {
  const [l1, l2, l3] = TEMPLATES[type];
  const hints: ScaffoldHint[] = [
    { level: 1, text: l1.replace('{theme}', themeName) },
    { level: 2, text: l2 },
    { level: 3, text: l3 },
  ];
  if (optionCount && optionCount > 2) {
    hints[1] = { ...hints[1], reduceOptionsTo: 2 };
  }
  return hints;
}
