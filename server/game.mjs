// 線上遊戲規則：只接受操作指令，狀態由服務端持有。
import { RoomError } from './room.mjs';

const themes = ['S1', 'S2', 'S3', 'S4', 'S5'];
const turnLimit = 16;
const corners = new Set([0, 7, 14, 21]);
const fail = (code) => { throw new RoomError(code); };
const shuffle = (items, random) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export function createGame(room, cards, random = Math.random) {
  if (room.status !== 'playing' || !room.players.length) fail('room_not_started');
  if (!Array.isArray(cards) || themes.some((theme) => !cards.some((card) => card.themeId === theme))) fail('incomplete_deck');
  const short = themes[Math.floor(random() * themes.length)];
  const bag = shuffle(themes.flatMap((theme) => Array(theme === short ? 4 : 5).fill(theme)), random);
  return {
    revision: 0, turnLimit, phase: 'roll', turn: 1, currentPlayer: 0,
    players: room.players.map(({ id, name }) => ({ id, name, position: 0, score: 0, stamps: [] })),
    layout: Array.from({ length: 28 }, (_, i) => corners.has(i) ? null : bag.pop()),
    cards: structuredClone(cards), piles: {}, recent: {}, openCard: null, hintLevel: 0, die: null, lastRoll: null, submission: null, endReason: null,
  };
}

function draw(game, theme, random) {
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
  game.phase = 'card';
}

export function gameCommand(state, { actorId, hostId, expectedRevision, type, theme, result, option }, random = Math.random) {
  if (expectedRevision !== state.revision) fail('stale_revision');
  const game = structuredClone(state);
  const player = game.players[game.currentPlayer];
  const requirePlayer = () => { if (actorId !== player.id) fail('not_your_turn'); };
  const requireHost = () => { if (actorId !== hostId) fail('host_only'); };
  const nextTurn = () => {
    game.openCard = null;
    game.submission = null;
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
  if (game.phase === 'finished') fail('invalid_phase');
  if (type === 'roll') {
    requirePlayer();
    if (game.phase !== 'roll') fail('invalid_phase');
    const die = Math.floor(random() * 6) + 1;
    if (die < 1 || die > 6) fail('invalid_random');
    game.die = die;
    const oldPosition = player.position;
    player.position = (oldPosition + die) % 28;
    game.lastRoll = { revision: game.revision + 1, playerIndex: game.currentPlayer, from: oldPosition, points: die };
    if (oldPosition + die >= 28 && player.position !== 0) player.score += 5;
    if (player.position === 0) {
      player.score += 5;
      draw(game, themes[Math.floor(random() * themes.length)], random);
    } else if (corners.has(player.position)) {
      game.phase = 'choose';
    } else draw(game, game.layout[player.position], random);
  } else if (type === 'choose') {
    requirePlayer();
    if (game.phase !== 'choose') fail('invalid_phase');
    const missing = themes.filter((item) => !player.stamps.includes(item));
    if (missing.length && !missing.includes(theme)) fail('invalid_theme');
    draw(game, theme, random);
  } else if (type === 'submit') {
    requirePlayer();
    if (game.phase !== 'card' || game.submission) fail('invalid_phase');
    const card = game.openCard.card;
    const count = card.options?.length || (card.type === 'truefalse' ? 2 : 0);
    if (count && (!Number.isInteger(option) || option < 0 || option >= count)) fail('invalid_option');
    game.submission = count ? { option } : {};
  } else if (type === 'judge') {
    requireHost();
    if (game.phase !== 'card' || !game.submission) fail('invalid_phase');
    if (!['done', 'hinted', 'retry'].includes(result)) fail('invalid_result');
    const card = game.openCard.card;
    const nextHint = card.scaffolds?.find((hint) => hint.level > game.hintLevel && hint.text);
    if (result === 'retry' && nextHint) {
      game.hintLevel = nextHint.level;
      game.submission = null;
    } else {
      const usedHint = game.hintLevel > 0 || result === 'hinted';
      let points = result === 'retry' ? 2 : usedHint ? 5 : 10;
      if (result !== 'retry' && !player.stamps.includes(game.openCard.theme)) {
        player.stamps.push(game.openCard.theme);
        points += 5;
      }
      player.score += points;
      game.openCard = null;
      game.submission = null;
      game.hintLevel = 0;
      game.phase = 'turn_end';
    }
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
    game.endReason = 'manual';
    game.phase = 'finished';
  } else fail('unknown_command');
  game.revision++;
  return game;
}

export function publicGame(game, isHost = false) {
  const { cards: _cards, piles: _piles, recent: _recent, openCard, ...visible } = game;
  const task = openCard?.card;
  const card = task && {
    id: task.id, scenario: task.scenario, type: task.type, options: task.options,
    scaffolds: task.scaffolds?.filter((hint) => hint.level <= game.hintLevel).map(({ level, text }) => ({ level, text })),
    ...(isHost ? { completionCriteria: task.completionCriteria, correctCriteria: task.correctCriteria } : {}),
  };
  return {
    ...visible,
    players: visible.players.map(({ id: _id, ...player }) => player),
    openCard: card ? { theme: openCard.theme, card } : null,
  };
}
