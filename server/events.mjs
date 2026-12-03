// 學習事件的欄位定義。試算表欄位標題在 server/google.mjs 的 HEADERS，順序必須相同（有測試檢查）。
export const EVENT_FIELDS = [
  'eventId', 'eventAt', 'sessionId', 'deck', 'mode', 'student', 'turn', 'cardId', 'theme', 'cardType',
  'attempt', 'option', 'optionText', 'hintLevel', 'result', 'source', 'points', 'stamp',
];
export const RESULTS = ['correct', 'incorrect', 'revealed', 'practice_done', 'done', 'hinted', 'retry',
  'observed_independent', 'observed_hinted', 'observed_practice'];
export const SOURCES = ['auto', 'self_report', 'teacher', 'teacher_observation'];

// 以字（code point）計算長度，不把表情符號等切成半個。
const text = (value, max) => typeof value === 'string' ? Array.from(value).slice(0, max).join('') : '';
const int = (value) => Number.isInteger(value) ? value : '';

/** 只留下允許的欄位，不合格的事件回傳 null。 */
export function normalizeEvent(event) {
  if (!event || typeof event !== 'object') return null;
  if (!/^[A-Z0-9-]{6,40}$/.test(event.eventId || '') || !RESULTS.includes(event.result) || !SOURCES.includes(event.source)) return null;
  return {
    eventId: event.eventId, eventAt: text(event.eventAt, 30), sessionId: text(event.sessionId, 30),
    deck: text(event.deck, 12), mode: text(event.mode, 10), student: text(event.student, 8), turn: int(event.turn),
    cardId: text(event.cardId, 24), theme: text(event.theme, 4), cardType: text(event.cardType, 12),
    attempt: int(event.attempt), option: int(event.option), optionText: text(event.optionText, 60),
    hintLevel: int(event.hintLevel), result: event.result, source: event.source,
    points: int(event.points), stamp: event.stamp === true,
  };
}
