import type { MatchRow } from '@moonmatch/shared'

export interface MatchItem extends MatchRow {
  /** Earliest entry across rows sharing the mint; true if any row was a super like. */
  isSuper: boolean
}

/** One row per mint: earliest entry price, super if any row is, newest first. */
export function groupByMint(rows: MatchRow[]): MatchItem[] {
  const byMint = new Map<string, MatchRow[]>()
  for (const r of rows) byMint.set(r.mint, [...(byMint.get(r.mint) ?? []), r])
  const items: (MatchItem & { latest: number })[] = []
  for (const group of byMint.values()) {
    const times = group.map((g) => Date.parse(g.swipedAt) || 0)
    const earliest = group[times.indexOf(Math.min(...times))]
    const current = earliest.currentPriceUsd
    const changePct =
      current !== null && earliest.entryPriceUsd > 0 ? (current / earliest.entryPriceUsd - 1) * 100 : null
    items.push({
      ...earliest,
      changePct,
      isSuper: group.some((g) => g.kind === 'super'),
      latest: Math.max(...times),
    })
  }
  return items.sort((a, b) => b.latest - a.latest).map(({ latest: _l, ...i }) => i)
}
