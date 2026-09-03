import { Icon } from '../common/Icon';
import { Avatar } from '../common/Avatar';
import { SLOT_ICON } from '../../domain/themes.config';
import type { GameState, Tile as TileType } from '../../domain/types';

export function Tile({
  tile,
  state,
  lit,
  landed,
}: {
  tile: TileType;
  state: GameState;
  lit: boolean;
  landed: boolean;
}) {
  const playersHere = state.players.filter((p) => p.position === tile.index);
  const curId = state.players[state.currentPlayerIndex].id;

  const classes = ['tile'];
  if (tile.kind === 'choice') classes.push('corner', 'choicetile');
  if (tile.kind === 'start') classes.push('startile');
  if (lit) classes.push('lit');
  if (landed) classes.push('land');

  const style: React.CSSProperties = {};
  if (tile.kind === 'theme' && tile.themeId) {
    const k = tile.themeId.toLowerCase();
    style.background = `var(--${k})`;
    style.borderColor = `var(--${k}-edge)`;
    style.color = `var(--${k}-ink)`;
    (style as Record<string, string>)['--clay-edge'] = `var(--${k}-edge)`;
  }
  style.gridRow = tile.grid.row;
  style.gridColumn = tile.grid.col;

  return (
    <div id={'tile' + tile.index} className={classes.join(' ')} style={style}>
      <span className="no">{tile.index}</span>
      {tile.kind === 'start' && (
        <>
          <Icon name="flag" size={22} />
          <span className="nm">起點</span>
          <span className="sub">領取獎勵 +{state.config.scoring.passStart}</span>
        </>
      )}
      {tile.kind === 'choice' && (
        <>
          <span className="qmark" aria-hidden="true">？</span>
          <span className="nm">自主挑戰</span>
        </>
      )}
      {tile.kind === 'theme' && tile.themeId && (
        <>
          <Icon name={SLOT_ICON[tile.themeId]} size={18} />
          <span className="nm">{state.themeNames[tile.themeId]?.short}</span>
        </>
      )}
      <div className="pawns">
        {playersHere.map((p) => (
          <div key={p.id} className={'pawn' + (p.id === curId ? ' act' : '')} title={p.name}>
            <Avatar id={p.avatarId} size={22} />
          </div>
        ))}
      </div>
    </div>
  );
}
