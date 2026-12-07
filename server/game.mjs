// 線上遊戲規則：只接受操作指令，狀態由服務端持有。
// 兩種模式：teacher（教師逐題判定）與 self（學生自主練習，有正解的題目自動回饋）。
// 每個會影響學習紀錄的指令都會在 game.events 留下事件，由房間轉交集中紀錄後清空。
import { RoomError } from './room.mjs';

const themes = ['S1', 'S2', 'S3', 'S4', 'S5'];
const turnLimit = 16;
const corners = new Set([0, 7, 14, 21]);
export const MODES = ['teacher', 'self'];
// 自主模式的最短思考時間：避免連點直接跳過題目。
export const THINK_MS = { choice: 1500, report: 8000 };
export const POINTS = { first: 10, retried: 5, revealed: 2, practice: 5, stamp: 5, lap: 5, teacherRetry: 2 };
const OBSERVATIONS = ['independent', 'hinted', 'practice'];
const fail = (code) => { throw new RoomError(code); };
const shuffle = (items, random) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export const optionCount = (card) => card?.options?.length || (card?.type === 'truefalse' ? 2 : 0);
export const optionText = (card, i) => card?.options?.[i] ?? (card?.type === 'truefalse' ? ['適合', '不適合'][i] : undefined);
/** 情境圖只接受站內 /scenes/ 路徑或 https 網址，避免任意協定。 */
export const sceneImage = (value) => typeof value === 'string' && value.length <= 300 && /^(\/scenes\/[\w.-]+\.(?:webp|png|jpe?g)|https:\/\/[^\s"'<>]+)$/.test(value);

/** 有效的自動判定設定才算可自動回饋；否則回到引導流程，不把第一個選項當正解。 */
export function autoCheck(card) {
  const count = optionCount(card);
  const accept = card?.check?.mode === 'auto' && Array.isArray(card.check.accept) ? card.check.accept : null;
  if (!count || !accept?.length || accept.length >= count) return null;
  if (!accept.every((i) => Number.isInteger(i) && i >= 0 && i < count)) return null;
  const wrong = card.check.wrong && typeof card.check.wrong === 'object' ? card.check.wrong : {};
  return { accept: [...new Set(accept)], why: typeof card.check.why === 'string' ? card.check.why : '', wrong };
}

export function createGame(room, cards, random = Math.random, { mode = 'teacher', sessionId = '', deck = 'A', now = Date.now(), turns = turnLimit } = {}) {
  if (room.status !== 'playing' || !room.players.length) fail('room_not_started');
  if (!MODES.includes(mode)) fail('invalid_mode');
  if (!Number.isInteger(turns) || turns < 4 || turns > 40) fail('invalid_turns');
  if (!Array.isArray(cards) || themes.some((theme) => !cards.some((card) => card.themeId === theme))) fail('incomplete_deck');
  const short = themes[Math.floor(random() * themes.length)];
  const bag = shuffle(themes.flatMap((theme) => Array(theme === short ? 4 : 5).fill(theme)), random);
  return {
    revision: 0, turnLimit: turns, phase: 'roll', turn: 1, currentPlayer: 0, mode, deck, sessionId, startedAt: now,
    players: room.players.map(({ id, name, pet }) => ({ id, name, ...(pet ? { pet } : {}), position: 0, score: 0, stamps: [] })),
    layout: Array.from({ length: 28 }, (_, i) => corners.has(i) ? null : bag.pop()),
    cards: structuredClone(cards), piles: {}, recent: {}, openCard: null, hintLevel: 0, die: null, lastRoll: null,
    submission: null, task: null, feedback: null, outcome: null, lastTask: null, endReason: null, events: [], eventSeq: 0,
  };
}

function draw(game, theme, random, now) {
  if (!themes.includes(theme)) fail('invalid_theme');
  if (!game.piles[theme]?.length) {
    const recent = game.recent[theme] || [];
    const pool = game.cards.filter((card) => card.themeId === theme).map((card) => card.id);
    if (!pool.length) fail('incomplete_deck');
    game.piles[theme] = [...shuffle(pool.filter((id) => !recent.includes(id)), random), ...shuffle(pool.filter((id) => recent.includes(id)), random)];
  }
  const id = game.piles[theme].shift();
  game.recent[theme] = [...(game.recent[theme] || []), id].slice(-3);
  game.openCard = { theme, card: game.cards.find((card) => card.id === id) };
  game.task = { openedAt: now, attempt: 0, tried: [] };
  game.feedback = null;
  game.phase = 'card';
}

export function gameCommand(state, { actorId, hostId, expectedRevision, type, theme, result, option, level }, random = Math.random, now = Date.now()) {
  if (expectedRevision !== state.revision) fail('stale_revision');
  const game = structuredClone(state);
  game.events = [];
  const player = game.players[game.currentPlayer];
  const requirePlayer = () => { if (actorId !== player.id) fail('not_your_turn'); };
  const requireHost = () => { if (actorId !== hostId) fail('host_only'); };
  const record = (fields) => {
    const card = game.openCard?.card;
    game.eventSeq += 1;
    game.events.push({
      eventId: `${game.sessionId}-${String(game.eventSeq).padStart(4, '0')}`,
      eventAt: new Date(now).toISOString(),
      sessionId: game.sessionId, deck: game.deck, mode: game.mode,
      student: player.name, turn: game.turn,
      cardId: card?.id ?? '', theme: game.openCard?.theme ?? '', cardType: card?.type ?? '',
      attempt: game.task?.attempt ?? 0, option: '', optionText: '', hintLevel: game.hintLevel,
      points: 0, stamp: false,
      ...fields,
    });
  };
  const award = (points, stampable) => {
    let stamp = false;
    if (stampable && !player.stamps.includes(game.openCard.theme)) {
      player.stamps.push(game.openCard.theme);
      points += POINTS.stamp;
      stamp = true;
    }
    player.score += points;
    return { points, stamp };
  };
  const closeCard = (outcome) => {
    const { card, theme: cardTheme } = game.openCard;
    game.outcome = {
      playerIndex: game.currentPlayer, theme: cardTheme, cardId: card.id, scenario: card.scenario, type: card.type,
      options: optionCount(card) ? Array.from({ length: optionCount(card) }, (_, i) => optionText(card, i)) : [],
      attempts: game.task?.attempt ?? 0, hintLevel: game.hintLevel, ...outcome,
    };
    game.lastTask = { cardId: card.id, theme: cardTheme, playerIndex: game.currentPlayer, observed: null, cardType: card.type, attempt: game.task?.attempt ?? 0 };
    game.openCard = null;
    game.submission = null;
    game.task = null;
    game.feedback = null;
    game.hintLevel = 0;
    game.phase = 'turn_end';
  };
  const nextTurn = () => {
    game.openCard = null;
    game.submission = null;
    game.task = null;
    game.feedback = null;
    game.outcome = null;
    game.hintLevel = 0;
    if (game.players.every((item) => item.stamps.length === themes.length)) {
      game.endReason = 'stamps';
      game.phase = 'finished';
    } else if (game.turn >= game.turnLimit && game.currentPlayer === game.players.length - 1) {
      game.endReason = 'turns';
      game.phase = 'finished';
    } else {
      game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
      if (game.currentPlayer === 0) game.turn++;
      game.phase = 'roll';
      game.die = null;
    }
  };
  const nextHint = () => game.openCard.card.scaffolds?.find((hint) => hint.level > game.hintLevel && hint.text);
  const thinkLeft = (kind) => game.task.openedAt + THINK_MS[kind] - now;

  if (game.phase === 'finished') fail('invalid_phase');
  if (type === 'roll') {
    requirePlayer();
    if (game.phase !== 'roll') fail('invalid_phase');
    const die = Math.floor(random() * 6) + 1;
    if (die < 1 || die > 6) fail('invalid_random');
    game.die = die;
    game.outcome = null;
    const oldPosition = player.position;
    player.position = (oldPosition + die) % 28;
    game.lastRoll = { revision: game.revision + 1, playerIndex: game.currentPlayer, from: oldPosition, points: die };
    if (oldPosition + die >= 28 && player.position !== 0) player.score += POINTS.lap;
    if (player.position === 0) {
      player.score += POINTS.lap;
      draw(game, themes[Math.floor(random() * themes.length)], random, now);
    } else if (corners.has(player.position)) {
      game.phase = 'choose';
    } else draw(game, game.layout[player.position], random, now);
  } else if (type === 'choose') {
    requirePlayer();
    if (game.phase !== 'choose') fail('invalid_phase');
    const missing = themes.filter((item) => !player.stamps.includes(item));
    if (missing.length && !missing.includes(theme)) fail('invalid_theme');
    draw(game, theme, random, now);
  } else if (type === 'hint') {
    requirePlayer();
    if (game.phase !== 'card' || game.submission) fail('invalid_phase');
    const hint = nextHint();
    if (!hint) fail('no_more_hints');
    game.hintLevel = hint.level;
  } else if (type === 'submit') {
    requirePlayer();
    if (game.phase !== 'card' || game.submission) fail('invalid_phase');
    const card = game.openCard.card;
    const count = optionCount(card);
    if (count && (!Number.isInteger(option) || option < 0 || option >= count)) fail('invalid_option');
    const check = autoCheck(card);
    if (!check && game.mode === 'teacher') {
      game.submission = count ? { option } : {};
    } else {
      // 有正解設定的題目兩種模式都立即回饋；教師帶領模式可另外記錄觀察。
      if (check) {
        if (thinkLeft('choice') > 0) fail('too_fast');
        if (game.task.tried.includes(option)) fail('already_tried');
        game.task.attempt += 1;
        game.task.tried.push(option);
        const base = { option, optionText: optionText(card, option), source: 'auto' };
        if (check.accept.includes(option)) {
          const clean = game.task.attempt === 1 && game.hintLevel === 0;
          const { points, stamp } = award(clean ? POINTS.first : POINTS.retried, true);
          record({ ...base, result: 'correct', points, stamp });
          closeCard({ kind: 'correct', option, accept: check.accept, why: check.why, points, stamp });
        } else {
          const untried = Array.from({ length: count }, (_, i) => i).filter((i) => !game.task.tried.includes(i));
          // 剩下的選項全是正解時，再試只是在刪去法，直接公布答案，不算答對。
          if (untried.every((i) => check.accept.includes(i))) {
            const { points } = award(POINTS.revealed, false);
            record({ ...base, result: 'revealed', points });
            closeCard({ kind: 'revealed', option, accept: check.accept, why: check.why, wrongWhy: check.wrong[String(option)] || '', points, stamp: false });
          } else {
            record({ ...base, result: 'incorrect' });
            const hint = nextHint();
            if (hint) game.hintLevel = hint.level;
            game.feedback = { kind: 'incorrect', option, tried: [...game.task.tried], wrongWhy: check.wrong[String(option)] || '' };
          }
        }
      } else {
        // 開放分享、演練與沒有正解設定的題目：學生自評完成練習，不算答對。
        if (thinkLeft('report') > 0) fail('too_fast');
        game.task.attempt += 1;
        const { points, stamp } = award(POINTS.practice, true);
        record({
          result: 'practice_done', source: 'self_report', points, stamp,
          ...(count ? { option, optionText: optionText(card, option) } : {}),
        });
        closeCard({ kind: 'practice', option: count ? option : null, why: '', points, stamp });
      }
    }
  } else if (type === 'judge') {
    requireHost();
    if (game.mode !== 'teacher' || game.phase !== 'card' || !game.submission) fail('invalid_phase');
    if (!['done', 'hinted', 'retry'].includes(result)) fail('invalid_result');
    const card = game.openCard.card;
    game.task.attempt += 1;
    const submitted = game.submission.option;
    const base = { source: 'teacher', ...(submitted !== undefined ? { option: submitted, optionText: optionText(card, submitted) } : {}) };
    const hint = nextHint();
    if (result === 'retry' && hint) {
      record({ ...base, result: 'retry' });
      game.hintLevel = hint.level;
      game.submission = null;
    } else {
      const usedHint = game.hintLevel > 0 || result === 'hinted';
      const { points, stamp } = award(result === 'retry' ? POINTS.teacherRetry : usedHint ? POINTS.retried : POINTS.first, result !== 'retry');
      record({ ...base, result: result === 'retry' ? 'retry' : usedHint ? 'hinted' : 'done', points, stamp });
      closeCard({ kind: 'teacher', result: result === 'retry' ? 'retry' : usedHint ? 'hinted' : 'done', option: submitted ?? null, points, stamp, why: autoCheck(card)?.why || '' });
    }
  } else if (type === 'observe') {
    requireHost();
    if (!OBSERVATIONS.includes(level)) fail('invalid_result');
    const target = game.lastTask;
    if (!target || target.observed) fail('invalid_phase');
    target.observed = level;
    const student = game.players[target.playerIndex];
    game.eventSeq += 1;
    game.events.push({
      eventId: `${game.sessionId}-${String(game.eventSeq).padStart(4, '0')}`,
      eventAt: new Date(now).toISOString(), sessionId: game.sessionId, deck: game.deck, mode: game.mode,
      student: student.name, turn: game.turn, cardId: target.cardId, theme: target.theme, cardType: target.cardType,
      attempt: target.attempt, option: '', optionText: '', hintLevel: 0, points: 0, stamp: false,
      result: 'observed_' + level, source: 'teacher_observation',
    });
  } else if (type === 'next') {
    if (actorId !== hostId) requirePlayer();
    if (game.phase !== 'turn_end') fail('invalid_phase');
    nextTurn();
  } else if (type === 'skip') {
    requireHost();
    nextTurn();
  } else if (type === 'finish') {
    requireHost();
    game.openCard = null;
    game.submission = null;
    game.task = null;
    game.feedback = null;
    game.endReason = 'manual';
    game.phase = 'finished';
  } else fail('unknown_command');
  game.revision++;
  return game;
}

export function publicGame(game, isHost = false, now = Date.now()) {
  const { cards: _cards, piles: _piles, recent: _recent, events: _events, eventSeq: _seq, task, openCard, ...visible } = game;
  const taskCard = openCard?.card;
  const check = autoCheck(taskCard);
  const card = taskCard && {
    id: taskCard.id, scenario: taskCard.scenario, type: taskCard.type, options: taskCard.options,
    scaffolds: taskCard.scaffolds?.filter((hint) => hint.level <= game.hintLevel).map(({ level, text }) => ({ level, text })),
    hintsLeft: taskCard.scaffolds?.filter((hint) => hint.level > game.hintLevel && hint.text).length ?? 0,
    autoCheck: Boolean(check),
    ...(sceneImage(taskCard.image) ? { image: taskCard.image } : {}),
    completionCriteria: taskCard.completionCriteria,
    ...(isHost ? { correctCriteria: taskCard.correctCriteria, accept: check?.accept, why: check?.why } : {}),
  };
  const thinkKind = check ? 'choice' : 'report';
  return {
    ...visible,
    players: visible.players.map(({ id: _id, ...player }) => player),
    openCard: card ? { theme: openCard.theme, card } : null,
    task: task ? {
      attempt: task.attempt, tried: task.tried,
      thinkMs: check || game.mode === 'self' ? Math.max(0, task.openedAt + THINK_MS[thinkKind] - now) : 0,
    } : null,
  };
}
