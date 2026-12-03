import { useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { Avatar, AVATAR_IDS, AVATAR_NAME } from '../../components/common/Avatar';
import { SLOTS, SLOT_ICON } from '../../domain/themes.config';
import { listAllDecks, getDeckCards, getDeckTitle, getThemeNamesForDeck } from '../../domain/deckRegistry';
import { isBuiltinDeck } from '../../data/builtinDecks';
import { loadSettings } from '../../repositories/settingsRepo';
import { loadLocalGame, saveLocalGame, startLocalGame } from '../Online/localRoom';
import type { LocalGame } from '../Online/localRoom';
import { errorMessage } from '../Online/roomClient';
import type { Mode } from '../Online/roomClient';

interface PlayerCfg {
  name: string;
  avatarId: string;
}

const DEFAULT_AVATARS = ['dog', 'bear', 'rabbit', 'cat'];

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'teacher', label: '教師帶領', hint: '有正解的題目立即回饋；分享、演練題由老師在這台判定。' },
  { id: 'self', label: '自主練習', hint: '有正解的題目立即回饋；分享、演練題由學生自評完成。' },
];

export function SetupScreen({ onStart, onTeacher, onlineEnabled }: { onStart: (game: LocalGame) => void; onTeacher: () => void; onlineEnabled?: boolean }) {
  const decks = useMemo(() => listAllDecks(), []);
  const [saved, setSaved] = useState(loadLocalGame);
  const [deckKey, setDeckKey] = useState(decks[0]?.key ?? 'A');
  const [mode, setMode] = useState<Mode>('teacher');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(2);
  const [players, setPlayers] = useState<PlayerCfg[]>(
    DEFAULT_AVATARS.map((a) => ({ name: '', avatarId: a })),
  );
  const [warn, setWarn] = useState('');

  const activePlayers = players.slice(0, count);
  const taken = activePlayers.map((p) => p.avatarId);
  const isB = deckKey === 'B';

  const setName = (i: number, name: string) =>
    setPlayers((ps) => ps.map((p, idx) => (idx === i ? { ...p, name } : p)));
  const setAvatar = (i: number, avatarId: string) =>
    setPlayers((ps) => ps.map((p, idx) => (idx === i ? { ...p, avatarId } : p)));

  const start = () => {
    const ps = activePlayers.map((p, i) => ({
      name: p.name.trim() || `玩家 ${i + 1}`,
      avatarId: p.avatarId,
    }));
    const names = ps.map((p) => p.name);
    if (new Set(names).size !== names.length) {
      setWarn('有玩家名字重複了，請改成不一樣的名字再開始。');
      return;
    }
    const settings = loadSettings();
    try {
      onStart(startLocalGame({
        players: ps, deckKey, deckTitle: getDeckTitle(deckKey), mode, cards: getDeckCards(deckKey),
        themeNames: isBuiltinDeck(deckKey) ? undefined : getThemeNamesForDeck(deckKey),
        turns: settings.endCondition.turnLimit ?? 16,
      }));
      setWarn('');
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setWarn(code === 'incomplete_deck' ? '這份題庫有主題還沒有題目，請到教師後台補題，或換一份題庫。' : errorMessage(code));
    }
  };

  return (
    <main id="setup">
      <header className="hero">
        <div className="badge"><Icon name="dice" size={48} /></div>
        <h1>社交心任務</h1>
        <p>擲骰子、走格子、抽題卡——在遊戲裡練習社交技巧</p>
      </header>

      <div className="setgrid">
        {onlineEnabled && <section className="clay sec">
          <h2>每人一台，一起玩</h2>
          <a className="btn accent" href="?online=1">進入跨裝置房間</a>
        </section>}
        {saved && (
          <section className="clay sec resume">
            <div style={{ flex: 1, minWidth: 220 }}>
              <b style={{ fontSize: 19 }}>有一局還沒玩完</b>
              <div className="who">
                {saved.players.map((p) => (
                  <Avatar key={p.name} id={p.avatarId} size={30} />
                ))}
                <span style={{ fontSize: 15, color: 'var(--primary-ink)' }}>
                  第 {saved.game.turn} 回合 · {saved.players.map((p) => p.name).join('、')}
                </span>
              </div>
            </div>
            <button className="btn" onClick={() => onStart(saved)}>
              <Icon name="play" size={24} />繼續上一局
            </button>
            <button className="tiny" onClick={() => {
              if (!window.confirm('放棄這局後無法接續，已作答的紀錄不會存進學習記錄。確定要放棄嗎？')) return;
              saveLocalGame(null);
              setSaved(null);
            }}>放棄這局</button>
          </section>
        )}

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="info" size={18} />第 1 步　選題庫卷別</h2>
          <div className="opts" role="group" aria-label="題庫卷別">
            {decks.map((d) => (
              <button
                key={d.key}
                className="opt"
                aria-pressed={deckKey === d.key}
                onClick={() => setDeckKey(d.key)}
              >
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>
                  {d.title}
                  {!d.playable && (
                    <span className="s">⚠ 部分主題題數不足 5 張</span>
                  )}
                  {d.playable && d.editable && <span className="s">自訂卷 · {d.cardCount} 張</span>}
                </span>
              </button>
            ))}
          </div>
          <div className="themerow">
            <span style={{ fontSize: 15, color: 'var(--muted)' }}>棋盤主題：</span>
            {SLOTS.map((s) => {
              const k = s.id.toLowerCase();
              return (
                <span
                  key={s.id}
                  className="themepill"
                  style={{ background: `var(--${k})`, color: `var(--${k}-ink)`, borderColor: `var(--${k}-edge)` }}
                >
                  <Icon name={SLOT_ICON[s.id]} size={18} />
                  {isB ? s.b : s.a}
                </span>
              );
            })}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="chats" size={18} />第 2 步　選遊玩方式</h2>
          <div className="opts" role="group" aria-label="遊玩方式">
            {MODES.map((m) => (
              <button key={m.id} className="opt" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>{m.label}<span className="s">{m.hint}</span></span>
              </button>
            ))}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="users" size={18} />第 3 步　選玩家人數</h2>
          <div className="opts" role="group" aria-label="玩家人數">
            {([1, 2, 3, 4] as const).map((n) => (
              <button key={n} className="opt" aria-pressed={count === n} onClick={() => setCount(n)}>
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>{n} 人</span>
              </button>
            ))}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="self" size={18} />第 4 步　選角色、取名字</h2>
          <div className="plist">
            {activePlayers.map((p, i) => (
              <div className="prow" key={i}>
                <div className="no" aria-hidden="true">{i + 1}</div>
                <div className="fields">
                  <label className="namelab" htmlFor={`nm${i}`}>
                    玩家 {i + 1} 的名字
                    <input
                      type="text"
                      id={`nm${i}`}
                      maxLength={8}
                      placeholder={`玩家 ${i + 1}`}
                      value={p.name}
                      autoComplete="off"
                      onChange={(e) => setName(i, e.target.value)}
                    />
                  </label>
                  <div className="avs" role="group" aria-label={`玩家 ${i + 1} 的角色`}>
                    {AVATAR_IDS.map((a) => {
                      const disabled = taken.includes(a) && p.avatarId !== a;
                      return (
                        <button
                          key={a}
                          className="av"
                          aria-pressed={p.avatarId === a}
                          disabled={disabled}
                          aria-label={AVATAR_NAME[a] + (disabled ? '（已被選走）' : '')}
                          onClick={() => setAvatar(i, a)}
                        >
                          <Avatar id={a} size={44} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <p className="warn" role="alert">{warn && (<><Icon name="info" size={20} />{warn}</>)}</p>
      <div className="startrow">
        <button className="btn lg accent" onClick={start}>
          <Icon name="play" size={28} />開始遊戲
        </button>
      </div>
      <div className="startrow" style={{ marginTop: 16 }}>
        <button className="tiny" onClick={() => {
          const r = document.documentElement;
          const now = r.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
          r.setAttribute('data-theme', now === 'dark' ? 'light' : 'dark');
        }}>
          <Icon name="sun" size={20} /><span>切換深淺色</span>
        </button>
      </div>

      <button className="tc-entry-corner" aria-label="教師後台（Ctrl+Shift+T）" onClick={onTeacher}>
        <Icon name="gear" size={20} />
      </button>
    </main>
  );
}
