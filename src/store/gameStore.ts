import { create } from 'zustand';
import type { GameConfig, GameState, TaskCard, ThemeId, ScoreResult, ResultRecord } from '../domain/types';
import { generateMap } from '../domain/map.generator';
import { boardOf, START_TILE } from '../domain/board.geometry';
import { move } from '../domain/movement';
import { rollDie } from '../domain/dice';
import { makePiles, drawCard } from '../domain/deck';
import { ranked } from '../domain/ranking';
import { hasStamp, stampCount } from '../domain/passport';
import { baseScore } from '../domain/scoring';
import { nextScaffoldLevel, hintAtLevel } from '../domain/scaffold';
import { defaultThemeNames, THEME_IDS } from '../domain/themes.config';
import { loadSession, saveSession, clearSession } from '../repositories/gameRepo';
import { appendResult } from '../repositories/resultsRepo';
import { playSfx } from '../domain/audio';

export type OpenCard = { card: TaskCard; themeId: ThemeId; extra?: string } | null;

interface GameStoreState {
  state: GameState | null;
  reduceMotion: boolean;
  undoStack: string[];
  displayDie: number;
  dieRolling: boolean;
  litTile: number | null;
  landTile: number | null;
  choiceOpen: boolean;
  openCard: OpenCard;
  scaffoldShown: number[];
  floatScore: { pts: number; stamp: boolean; seq: number } | null;
  toast: { icon: string; msg: string; seq: number } | null;
  live: { msg: string; seq: number };
  lastResult: ResultRecord | null;

  resumeIfAny: () => boolean;
  newGame: (
    config: GameConfig,
    players: { name: string; avatarId: string }[],
    deckCards: TaskCard[],
    themeNames?: Record<ThemeId, { name: string; short: string }>,
  ) => void;
  toggleReduceMotion: () => void;
  toggleSound: () => void;
  rollDice: () => Promise<void>;
  selectChoiceTheme: (themeId: ThemeId) => void;
  judge: (result: 'done' | 'hinted' | 'retry') => void;
  endTurn: () => void;
  undo: () => void;
  quit: () => void;
  playAgain: () => void;
  dismissToast: () => void;
}

let deckCardsRef: TaskCard[] = [];
const curOf = (s: GameState) => s.players[s.currentPlayerIndex];
const wait = (ms: number, reduceMotion: boolean) =>
  new Promise((r) => setTimeout(r, reduceMotion ? Math.min(ms, 20) : ms));

type Get = () => GameStoreState;
type Set = (partial: Partial<GameStoreState> | ((s: GameStoreState) => Partial<GameStoreState>)) => void;

function say(set: Set, msg: string) {
  set((s) => ({ live: { msg, seq: s.live.seq + 1 } }));
}
function toast(set: Set, icon: string, msg: string) {
  set((s) => ({ toast: { icon, msg, seq: (s.toast?.seq || 0) + 1 } }));
}

function allStamped(s: GameState) {
  return s.players.every((p) => stampCount(p) >= THEME_IDS.length);
}

/** 起點/主題格/自主挑戰格 抵達後的分歧處理 */
function openTileAt(get: Get, set: Set, index: number) {
  const st = get().state;
  if (!st) return;
  const board = boardOf(st.layout);
  const tile = board[index];
  set({ state: { ...st, phase: 'CARD_OPEN' } });
  playSfx('card', st.config.soundOn);

  if (tile.kind === 'start') {
    const p = curOf(st);
    awardBonus(get, set, p.id, st.config.scoring.passStart, 'bonus');
    const themeId = THEME_IDS[Math.floor(Math.random() * THEME_IDS.length)];
    const st2 = get().state!;
    const piles = { ...st2.piles };
    const recent = { ...st2.recent };
    const card = drawCard(deckCardsRef, themeId, piles, recent);
    set({ state: { ...st2, piles, recent } });
    toast(set, 'flag', `停在起點！領取獎勵金 +${st.config.scoring.passStart} 分，再抽一張任務卡`);
    setTimeout(() => set({ openCard: { card, themeId, extra: '起點獎勵卡' }, scaffoldShown: [] }), 700);
  } else if (tile.kind === 'choice') {
    set({ choiceOpen: true });
  } else if (tile.themeId) {
    const themeId = tile.themeId;
    const piles = { ...st.piles };
    const recent = { ...st.recent };
    const card = drawCard(deckCardsRef, themeId, piles, recent);
    set({ state: { ...st, piles, recent }, openCard: { card, themeId }, scaffoldShown: [] });
  }
}

function awardBonus(get: Get, set: Set, playerId: string, pts: number, result: ScoreResult) {
  const st = get().state;
  if (!st) return;
  const players = st.players.map((pl) =>
    pl.id === playerId
      ? {
          ...pl,
          score: pl.score + pts,
          lastScoreAt: Date.now(),
          history: [
            ...pl.history,
            { turn: st.turn, tileIndex: pl.position, result, scaffoldLevelUsed: 0 as const, newStamp: false, points: pts, at: Date.now() },
          ],
        }
      : pl,
  );
  set({ state: { ...st, players } });
}

function finalizeJudge(get: Get, set: Set, result: ScoreResult, pts: number, newStamp: boolean, themeId?: ThemeId) {
  const s = get().state!;
  const oc = get().openCard!;
  const p = curOf(s);
  const scaffoldLevelUsed = s.scaffoldLevel;
  const players = s.players.map((pl) => {
    if (pl.id !== p.id) return pl;
    const passport =
      newStamp && themeId
        ? { stamps: [...pl.passport.stamps, themeId], stampedAt: { ...pl.passport.stampedAt, [themeId]: s.turn } }
        : pl.passport;
    return {
      ...pl,
      score: pl.score + pts,
      lastScoreAt: Date.now(),
      passport,
      history: [
        ...pl.history,
        { turn: s.turn, tileIndex: pl.position, cardId: oc.card.id, themeId, result, scaffoldLevelUsed, newStamp, points: pts, at: Date.now() },
      ],
    };
  });
  const next: GameState = { ...s, players, phase: 'TURN_END', scaffoldLevel: 0 };
  saveSession(next);
  set({ state: next, openCard: null, floatScore: { pts, stamp: newStamp, seq: (get().floatScore?.seq || 0) + 1 } });
  playSfx(result === 'done' ? 'good' : result === 'scaffolded' ? 'ok' : 'soft', s.config.soundOn);
  const updatedPlayer = players.find((pl) => pl.id === p.id)!;
  if (newStamp && themeId) {
    const nm = next.themeNames[themeId]?.name || themeId;
    toast(set, 'stamp', `蓋到「${nm}」印章！已收集 ${stampCount(updatedPlayer)} / 5`);
    say(set, `${p.name} 完成任務，取得 ${nm} 印章，得到 ${pts} 分`);
    setTimeout(() => playSfx('win', s.config.soundOn), 240);
  } else {
    say(set, `${p.name} 得到 ${pts} 分`);
  }
}

function gameOverInternal(get: Get, set: Set, reason: 'stamps' | 'turns' | 'manual') {
  const st = get().state;
  if (!st) return;
  clearSession();
  playSfx('win', st.config.soundOn);
  const rk = ranked(st.players);
  const record: ResultRecord = {
    sessionId: st.sessionId,
    at: Date.now(),
    deck: st.config.deck,
    durationMin: Math.round((Date.now() - st.startedAt) / 60000),
    endReason: reason,
    turns: st.turn,
    players: rk.map((p, i) => {
      const byTheme = THEME_IDS.reduce((acc, id) => {
        const evs = p.history.filter((h) => h.themeId === id);
        acc[id] = {
          done: evs.filter((e) => e.result === 'done').length,
          hinted: evs.filter((e) => e.result === 'scaffolded').length,
          retry: evs.filter((e) => e.result === 'retry').length,
          scaffoldLevels: evs.map((e) => e.scaffoldLevelUsed).filter((n) => n > 0),
        };
        return acc;
      }, {} as ResultRecord['players'][number]['byTheme']);
      return {
        name: p.name,
        avatarId: p.avatarId,
        score: p.score,
        stamps: p.passport.stamps,
        doneCount: p.history.filter((h) => h.result === 'done' || h.result === 'scaffolded').length,
        byTheme,
        rank: i + 1,
      };
    }),
  };
  appendResult(record, st.config.historyKeep);
  set({ state: { ...st, phase: 'GAME_OVER' }, lastResult: record, openCard: null, choiceOpen: false });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  state: null,
  reduceMotion: typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  undoStack: [],
  displayDie: 1,
  dieRolling: false,
  litTile: null,
  landTile: null,
  choiceOpen: false,
  openCard: null,
  scaffoldShown: [],
  floatScore: null,
  toast: null,
  live: { msg: '', seq: 0 },
  lastResult: null,

  resumeIfAny: () => {
    const saved = loadSession();
    if (!saved) return false;
    deckCardsRef = saved.deckSnapshot;
    saved.phase = 'IDLE';
    set({ state: saved, undoStack: [] });
    return true;
  },

  newGame: (config, players, deckCards, themeNames) => {
    deckCardsRef = deckCards;
    const layout = generateMap();
    const state: GameState = {
      schemaVersion: 2,
      sessionId: 's' + Date.now(),
      config,
      layout,
      players: players.map((p, i) => ({
        id: 'p' + i,
        order: i,
        name: p.name,
        avatarId: p.avatarId,
        position: 0,
        score: 0,
        laps: 0,
        passport: { stamps: [], stampedAt: {} },
        history: [],
        lastScoreAt: 0,
      })),
      currentPlayerIndex: 0,
      turn: 1,
      phase: 'IDLE',
      lastDice: undefined,
      scaffoldLevel: 0,
      piles: makePiles(deckCards),
      recent: {} as GameState['recent'],
      startedAt: Date.now(),
      deckSnapshot: deckCards,
      themeNames: themeNames || defaultThemeNames(),
    };
    saveSession(state);
    set({ state, undoStack: [], openCard: null, scaffoldShown: [], choiceOpen: false, lastResult: null });
  },

  toggleReduceMotion: () => set((s) => ({ reduceMotion: !s.reduceMotion })),
  toggleSound: () => {
    const s = get().state;
    if (!s) return;
    const next = { ...s, config: { ...s.config, soundOn: !s.config.soundOn } };
    saveSession(next);
    set({ state: next });
  },

  rollDice: async () => {
    const s0 = get().state;
    if (!s0 || s0.phase !== 'IDLE') return;
    const reduceMotion = get().reduceMotion;
    let stack = [...get().undoStack, JSON.stringify(s0)];
    if (stack.length > 3) stack = stack.slice(stack.length - 3);
    set({ undoStack: stack, state: { ...s0, phase: 'ROLLING' }, dieRolling: true });
    playSfx('roll', s0.config.soundOn);

    const n = rollDie();
    for (let i = 0; i < 8; i++) {
      set({ displayDie: 1 + Math.floor(Math.random() * 6) });
      await wait(85, reduceMotion);
    }
    set({ dieRolling: false, displayDie: n });
    const s1 = get().state!;
    set({ state: { ...s1, lastDice: n } });
    say(set, `${curOf(get().state!).name} 擲出 ${n} 點`);
    await wait(340, reduceMotion);

    set((s) => ({ state: s.state ? { ...s.state, phase: 'MOVING' } : s.state }));
    const p0 = curOf(get().state!);
    const m = move(p0.position, n);
    for (const step of m.path) {
      const sN = get().state!;
      const players = sN.players.map((pl) => (pl.id === p0.id ? { ...pl, position: step } : pl));
      set({ state: { ...sN, players }, litTile: step });
      playSfx('step', sN.config.soundOn);
      await wait(240, reduceMotion);
      set({ litTile: null });
    }
    set({ landTile: p0.position });
    setTimeout(() => set({ landTile: null }), 720);

    let sAfter = get().state!;
    if (m.passedStart) {
      const players = sAfter.players.map((pl) => (pl.id === p0.id ? { ...pl, laps: pl.laps + m.lapGain } : pl));
      sAfter = { ...sAfter, players };
      set({ state: sAfter });
      if (players.find((pl) => pl.id === p0.id)!.position !== START_TILE) {
        awardBonus(get, set, p0.id, sAfter.config.scoring.passStart, 'pass_start');
        toast(set, 'flag', `通過起點，獎勵 +${sAfter.config.scoring.passStart} 分`);
        say(set, `通過起點，加 ${sAfter.config.scoring.passStart} 分`);
        await wait(500, reduceMotion);
      }
    }
    openTileAt(get, set, get().state!.players.find((pl) => pl.id === p0.id)!.position);
  },

  selectChoiceTheme: (themeId) => {
    const s = get().state;
    if (!s) return;
    set({ choiceOpen: false });
    const piles = { ...s.piles };
    const recent = { ...s.recent };
    const card = drawCard(deckCardsRef, themeId, piles, recent);
    const next: GameState = { ...s, phase: 'CARD_OPEN', piles, recent };
    set({ state: next, openCard: { card, themeId, extra: '自主挑戰：你選的主題' }, scaffoldShown: [] });
  },

  judge: (result) => {
    const s = get().state;
    const oc = get().openCard;
    if (!s || !oc) return;
    const weights = s.config.scoring;

    if (result === 'retry') {
      const maxLv = s.config.scaffoldLevels;
      const nextLv = nextScaffoldLevel(s.scaffoldLevel, maxLv);
      if (nextLv > s.scaffoldLevel && hintAtLevel(oc.card, nextLv as 1 | 2 | 3)) {
        set({ scaffoldShown: [...get().scaffoldShown, nextLv], state: { ...s, scaffoldLevel: nextLv, phase: 'SCAFFOLDING' } });
        return;
      }
      finalizeJudge(get, set, 'retry', weights.retry, false);
      return;
    }

    const p = curOf(s);
    const themeId = oc.themeId;
    const newStamp = !hasStamp(p, themeId);
    const scaffoldUsed = s.scaffoldLevel;
    let pts = baseScore(result === 'done' ? 'done' : 'hinted', weights, scaffoldUsed);
    if (newStamp) pts += weights.stamp;
    finalizeJudge(get, set, result === 'done' ? 'done' : 'scaffolded', pts, newStamp, themeId);
  },

  endTurn: () => {
    const s = get().state;
    if (!s || s.phase !== 'TURN_END') return;
    if (allStamped(s)) return gameOverInternal(get, set, 'stamps');
    const overTurns = s.config.endCondition.turnLimit != null && s.turn >= s.config.endCondition.turnLimit;
    if (s.currentPlayerIndex === s.players.length - 1 && overTurns) return gameOverInternal(get, set, 'turns');
    let currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length;
    let turn = s.turn;
    if (currentPlayerIndex === 0) turn++;
    const next: GameState = { ...s, currentPlayerIndex, turn, phase: 'IDLE', lastDice: undefined, scaffoldLevel: 0 };
    saveSession(next);
    set({ state: next, openCard: null, scaffoldShown: [] });
    say(set, `輪到 ${curOf(next).name}`);
  },

  undo: () => {
    const stack = get().undoStack;
    const s = get().state;
    if (!stack.length || !s || s.phase !== 'IDLE') return;
    const restored = JSON.parse(stack[stack.length - 1]) as GameState;
    restored.phase = 'IDLE';
    saveSession(restored);
    set({ state: restored, undoStack: stack.slice(0, -1) });
    toast(set, 'undo', '已回到上一回合');
    say(set, '已回到上一回合');
  },

  quit: () => gameOverInternal(get, set, 'manual'),

  playAgain: () => {
    const s = get().state;
    if (!s) return;
    get().newGame(
      s.config,
      s.players.map((p) => ({ name: p.name, avatarId: p.avatarId })),
      deckCardsRef,
      s.themeNames,
    );
  },

  dismissToast: () => set({ toast: null }),
}));
