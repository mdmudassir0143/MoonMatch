import { GHOST } from '@moonmatch/shared';

export type GhostReason = 'since_like' | 'one_hour' | 'liquidity';

export interface GhostInput {
  entryPriceUsd: number;
  priceNow: number;
  price1hAgo: number | null;
  liq1hAgo: number | null;
  liqNow: number | null;
}

const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
// Rounded to 1e-6 so exact-threshold inputs (e.g. 0.8 vs 1) are not lost to float error.
const change = (now: number, then: number) => Math.round(((now - then) / then) * 100 * 1e6) / 1e6;

/** Percent change behind a reason (negative when dropping), or null if its inputs are unusable. */
export function ghostPct(reason: GhostReason, i: GhostInput): number | null {
  if (reason === 'liquidity') {
    return ok(i.liqNow) && ok(i.liq1hAgo) && i.liq1hAgo > 0 ? change(i.liqNow, i.liq1hAgo) : null;
  }
  if (reason === 'one_hour') {
    return ok(i.priceNow) && ok(i.price1hAgo) && i.price1hAgo > 0 ? change(i.priceNow, i.price1hAgo) : null;
  }
  return ok(i.priceNow) && ok(i.entryPriceUsd) && i.entryPriceUsd > 0 ? change(i.priceNow, i.entryPriceUsd) : null;
}

/** Precedence: liquidity, then one_hour, then since_like. A reason with null/non-finite inputs is skipped. */
export function ghostReason(i: GhostInput): GhostReason | null {
  const liq = ghostPct('liquidity', i);
  if (liq !== null && liq <= GHOST.liquidityOneHourPct) return 'liquidity';
  const hr = ghostPct('one_hour', i);
  if (hr !== null && hr <= GHOST.oneHourPct) return 'one_hour';
  const since = ghostPct('since_like', i);
  if (since !== null && since <= GHOST.sinceLikePct) return 'since_like';
  return null;
}

/** `pct` is the signed percent change; it is rounded here (absolute value for liquidity). */
export function ghostMessage(symbol: string, reason: GhostReason, pct: number): { title: string; body: string } {
  const r = Math.round(pct);
  const title = `👻 $${symbol} ghosted you`;
  if (reason === 'liquidity') return { title, body: `Liquidity fell ${Math.abs(r)}% in the last hour` };
  if (reason === 'one_hour') return { title, body: `${r}% in the last hour` };
  return { title, body: `${r}% since you matched` };
}
