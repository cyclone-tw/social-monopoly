import { useEffect, useState } from 'react';
import { TILE_COUNT } from '../../domain/board.geometry';
import type { Roll } from './roomClient';

const rollMs = 1400;
const stepMs = 320;

export function useRollAnimation(roll: Roll | null, reduced: boolean) {
  const revision = roll?.revision;
  const points = roll?.points;
  const [display, setDisplay] = useState<{ revision: number | undefined; elapsed: number | null }>(
    () => ({ revision, elapsed: null }),
  );
  const alreadyShown = display.revision === revision && display.elapsed === null;

  useEffect(() => {
    if (revision === undefined || points === undefined || alreadyShown) return;
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - start);
      if (reduced || elapsed >= rollMs + points * stepMs) {
        setDisplay({ revision, elapsed: null });
        return;
      }
      setDisplay({ revision, elapsed });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [revision, points, alreadyShown, reduced]);

  if (reduced || !roll || alreadyShown) return null;
  const elapsed = display.revision === revision ? display.elapsed ?? 0 : 0;
  return {
    playerIndex: roll.playerIndex,
    position: (roll.from + Math.max(0, elapsed - rollMs) / stepMs) % TILE_COUNT,
    spin: elapsed < rollMs ? elapsed / rollMs : null,
  };
}
