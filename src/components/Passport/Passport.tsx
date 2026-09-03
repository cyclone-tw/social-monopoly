import { Icon } from '../common/Icon';
import { SLOTS, SLOT_ICON } from '../../domain/themes.config';
import { hasStamp, stampCount } from '../../domain/passport';
import type { Player, ThemeId } from '../../domain/types';

export function Passport({
  player,
  big,
  themeNames,
}: {
  player: Player;
  big?: boolean;
  themeNames: Record<ThemeId, { name: string; short: string }>;
}) {
  return (
    <div className={'passport' + (big ? ' big' : '')}>
      <span className="plabel"><Icon name="stamp" size={18} />任務護照</span>
      <div className="stamps">
        {SLOTS.map((s) => {
          const k = s.id.toLowerCase();
          const got = hasStamp(player, s.id);
          const name = themeNames[s.id]?.name || s.a;
          return (
            <span
              key={s.id}
              className={'stamp' + (got ? ' got' : '')}
              style={got ? { background: `var(--${k})`, color: `var(--${k}-ink)`, borderColor: `var(--${k}-edge)` } : undefined}
              title={name + (got ? '（已蓋章）' : '（未完成）')}
            >
              {got && <Icon name={SLOT_ICON[s.id]} size={big ? 22 : 15} />}
              <span className="sr">{name}{got ? ' 已蓋章' : ' 未完成'}</span>
            </span>
          );
        })}
      </div>
      <span className="pcount">{stampCount(player)} / 5</span>
    </div>
  );
}
