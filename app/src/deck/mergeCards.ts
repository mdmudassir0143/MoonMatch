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
