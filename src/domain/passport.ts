import type { Player, ThemeId } from './types';
import { THEME_IDS } from './themes.config';

export const hasStamp = (p: Player, themeId: ThemeId) => p.passport.stamps.includes(themeId);
export const stampCount = (p: Player) => p.passport.stamps.length;
export const missingThemes = (p: Player) => THEME_IDS.filter((id) => !hasStamp(p, id));
export const doneCount = (p: Player) =>
  p.history.filter((h) => h.result === 'done' || h.result === 'scaffolded').length;
