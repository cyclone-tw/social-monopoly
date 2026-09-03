import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../common/Icon';
import { SLOT_ICON } from '../../domain/themes.config';
import { reduceOptions } from '../../domain/scaffold';
import { useGameStore } from '../../store/gameStore';
import type { GameState } from '../../domain/types';

const TYPE_LABEL: Record<string, string> = {
  open: '問答題',
  choice: '選擇題',
  truefalse: '是非題',
  picture: '圖卡選擇',
  perform: '實際演練',
};

export function CardModal({ state }: { state: GameState }) {
  const openCard = useGameStore((s) => s.openCard);
  const scaffoldShown = useGameStore((s) => s.scaffoldShown);
  const judge = useGameStore((s) => s.judge);
  const [selected, setSelected] = useState<number | null>(null);
  const firstBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setSelected(null);
    const t = setTimeout(() => firstBtnRef.current?.focus(), 160);
    return () => clearTimeout(t);
  }, [openCard?.card.id]);

  const reducedOptions = useMemo(() => {
    if (!openCard) return null;
    const l2 = openCard.card.scaffolds.find((s) => s.level === 2);
    if (scaffoldShown.includes(2) && l2?.reduceOptionsTo && openCard.card.options) {
      return reduceOptions(openCard.card.options, l2.reduceOptionsTo);
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCard?.card.id, scaffoldShown.includes(2)]);

  useEffect(() => {
    if (!openCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openCard]);

  if (!openCard) return null;
  const { card, themeId, extra } = openCard;
  const k = themeId.toLowerCase();
  const theme = state.themeNames[themeId]?.name || themeId;
  const options = reducedOptions || card.options;

  const speak = () => {
    const text = card.scenario + '。' + (options || []).join('，');
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      u.rate = state.config.speechRate;
      speechSynthesis.speak(u);
    } catch {
      /* 不支援朗讀 */
    }
  };

  return (
    <div className="modal">
      <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="cardTitle" aria-describedby="cardPrompt">
        <div className="cardbox">
          <div className="cardhd" style={{ background: `var(--${k})`, color: `var(--${k}-ink)`, borderColor: `var(--${k}-edge)` }}>
            <span className="badge"><Icon name={SLOT_ICON[themeId]} size={28} /></span>
            <span className="t" id="cardTitle">{theme}</span>
            <span className="ty">{TYPE_LABEL[card.type] || '題卡'}</span>
          </div>
          <div className="cardbody">
            {extra && <p style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 8px' }}>{extra}</p>}
            <p className="prompt" id="cardPrompt">{card.scenario}</p>
            <div style={{ marginTop: 'calc(14px*var(--fit,1))' }}>
              <button className="speak" onClick={speak}><Icon name="speaker" size={22} />朗讀題目</button>
            </div>

            {options && options.length > 0 ? (
              <div className="choices" role="group" aria-label="選項">
                {options.map((o, i) => (
                  <button
                    key={o + i}
                    ref={i === 0 ? firstBtnRef : undefined}
                    className="choice"
                    aria-pressed={selected === i}
                    onClick={() => setSelected(i)}
                  >
                    <span className="k">{'ABCD'[i]}</span>
                    <span>{o}</span>
                  </button>
                ))}
              </div>
            ) : card.type === 'truefalse' ? (
              <div className="tfrow" role="group" aria-label="選項">
                <button className="choice" ref={firstBtnRef} aria-pressed={selected === 0} onClick={() => setSelected(0)}>
                  <span className="tf"><Icon name="check" size={28} /></span><span>這樣做是對的</span>
                </button>
                <button className="choice" aria-pressed={selected === 1} onClick={() => setSelected(1)}>
                  <span className="tf"><Icon name="retry" size={28} /></span><span>這樣做不對</span>
                </button>
              </div>
            ) : card.type === 'perform' ? (
              <div className="callout">
                <Icon name="dance" size={26} />
                <span><b>實際演練</b>　說說看或做做看，把空格補起來。</span>
              </div>
            ) : (
              <div className="callout plain">
                <Icon name="chats" size={26} />
                <span><b>開放式問答</b>　請學生說出自己的想法，老師可以給提示。</span>
              </div>
            )}

            {scaffoldShown.map((lv) => {
              const hint = card.scaffolds.find((s) => s.level === lv);
              if (!hint) return null;
              return (
                <p className="hintbox" key={lv}>
                  <Icon name="bulb" size={22} />
                  <span><b>鷹架 L{lv}：</b>{hint.text}</span>
                </p>
              );
            })}
          </div>

          <div className="judge">
            <p className="eyebrow"><Icon name="self" size={18} />老師評分</p>
            <div className="jbtns">
              <button className="jb done" onClick={() => judge('done')}>
                <Icon name="check" size={26} />完成<small>+{state.config.scoring.done} 分</small>
              </button>
              <button className="jb hint" onClick={() => judge('hinted')}>
                <Icon name="bulb" size={26} />提示後完成<small>+{state.config.scoring.hinted} 分</small>
              </button>
              <button className="jb retry" onClick={() => judge('retry')}>
                <Icon name="retry" size={26} />再試一次<small>+{state.config.scoring.retry} 分</small>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
