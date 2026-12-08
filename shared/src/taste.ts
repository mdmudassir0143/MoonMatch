import { TASTE } from './constants';
import type { SwipeKind } from './types';

export interface Pick {
  entryPriceUsd: number;
  currentPriceUsd: number | null;
  kind: SwipeKind;
}

export function tasteScore(picks: Pick[]): { score: number; hitRate: number; picks: number } {
  let weighted = 0;
  let weights = 0;
  let wins = 0;
  let count = 0;
  for (const p of picks) {
    if (p.currentPriceUsd === null || !(p.entryPriceUsd > 0)) continue;
    const ret = Math.max(-TASTE.capReturn, Math.min(TASTE.capReturn, p.currentPriceUsd / p.entryPriceUsd - 1));
    const w = p.kind === 'super' ? TASTE.superWeight : 1;
    weighted += ret * w;
    weights += w;
    if (ret > 0) wins++;
    count++;
  }
  if (count === 0) return { score: 0, hitRate: 0, picks: 0 };
  return {
    score: Math.round((weighted / weights) * 1000) / 10 + 0, // percent, 1 decimal
    hitRate: Math.round((wins / count) * 100),
    picks: count,
  };
}
