import { Icon } from '../common/Icon';
import { Passport } from '../Passport/Passport';
import { SLOT_ICON, THEME_IDS } from '../../domain/themes.config';
import { hasStamp, missingThemes } from '../../domain/passport';
import { useGameStore } from '../../store/gameStore';
import type { GameState } from '../../domain/types';

export function ChoiceModal({ state }: { state: GameState }) {
  const selectChoiceTheme = useGameStore((s) => s.selectChoiceTheme);
  const p = state.players[state.currentPlayerIndex];
  const missing = missingThemes(p);
  const pickable = missing.length ? missing : THEME_IDS;
  const allDone = missing.length === 0;

  return (
    <div className="modal">
      <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="cardTitle" aria-describedby="cardPrompt">
        <div className="cardbox">
          <div className="cardhd choicehd">
            <span className="badge"><Icon name="question" size={28} /></span>
            <span className="t" id="cardTitle">自主挑戰格</span>
            <span className="ty">自己選主題</span>
          </div>
          <div className="cardbody">
            <p className="prompt" id="cardPrompt">{p.name}，你想挑戰哪一個主題？</p>
            <p className="hintbox">
              <Icon name="stamp" size={22} />
              <span>
                {allDone
                  ? '五個印章都收集完成了！可以自由挑戰任何主題，繼續累積分數。'
                  : '下面是你還沒拿到印章的主題，選一個完成任務就能蓋章。'}
              </span>
            </p>
            <div className="pickgrid" role="group" aria-label="可挑戰的主題">
              {pickable.map((id, i) => {
                const k = id.toLowerCase();
                return (
                  <button
                    key={id}
                    autoFocus={i === 0}
                    className="pick"
                    style={{ background: `var(--${k})`, color: `var(--${k}-ink)`, borderColor: `var(--${k}-edge)` }}
                    onClick={() => selectChoiceTheme(id)}
                  >
                    <Icon name={SLOT_ICON[id]} size={30} />
                    <span>{state.themeNames[id]?.name}</span>
                    {hasStamp(p, id) && <span className="got"><Icon name="check" size={14} />已蓋章</span>}
                  </button>
                );
              })}
            </div>
            <Passport player={p} big themeNames={state.themeNames} />
          </div>
        </div>
      </div>
    </div>
  );
}
