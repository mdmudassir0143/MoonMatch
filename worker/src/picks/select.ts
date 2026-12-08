import type { TokenCard } from '@moonmatch/shared';

export const MAX_PICKS = 6;
export const MAX_PER_DECK = 3;

/** Pure: no red-flag cards, gtScore desc then liquidity desc (nulls last), at most 3 per deck, 6 total. */
export function selectTopPicks(cards: TokenCard[]): TokenCard[] {
  const rank = (v: number | null) => (v === null || Number.isNaN(v) ? -Infinity : v);
  const sorted = cards
    .filter((c) => !c.flags.some((f) => f.tone === 'red'))
    .sort((a, b) => rank(b.gtScore) - rank(a.gtScore) || rank(b.liquidityUsd) - rank(a.liquidityUsd));
  const perDeck: Record<string, number> = {};
  const seen = new Set<string>();
  const out: TokenCard[] = [];
  for (const c of sorted) {
    if (out.length >= MAX_PICKS) break;
    if (seen.has(c.mint) || (perDeck[c.deck] ?? 0) >= MAX_PER_DECK) continue;
    seen.add(c.mint);
    perDeck[c.deck] = (perDeck[c.deck] ?? 0) + 1;
    out.push(c);
  }
  return out;
}
