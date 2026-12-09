import type { TokenCard } from '@moonmatch/shared'

/** Appends incoming cards whose mint hasn't been seen (the Worker may repeat a mint across pages). */
export function mergeCards(existing: TokenCard[], incoming: TokenCard[]): TokenCard[] {
  const seen = new Set(existing.map((c) => c.mint))
  const out = existing.slice()
  for (const c of incoming) {
    if (seen.has(c.mint)) continue
    seen.add(c.mint)
    out.push(c)
  }
  return out
}

/**
 * Cards the deck may show: drops tokens already matched (visible match) in the current mode. `keepMint` is
 * the card whose swipe is in flight: it stays put until its own removal so the held card never vanishes mid-swipe.
 */
export function hideMatched(
  cards: TokenCard[],
  matched: Record<string, unknown>,
  keepMint: string | null = null,
): TokenCard[] {
  return cards.filter((c) => c.mint === keepMint || !(c.mint in matched))
}
