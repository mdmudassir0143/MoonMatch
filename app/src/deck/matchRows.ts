import type { MatchRow } from '@moonmatch/shared'

export interface MatchItem extends MatchRow {
  /** Earliest entry across rows sharing the mint; true if any row was a super like. */
  isSuper: boolean
  /** Real: dollars spent across this mint's buy rows (null on Practice or without amounts). */
  boughtUsd?: number | null
  /** Real: tokens bought across those rows, each at its own entry price. */
  boughtQty?: number | null
}

/** Real position basis: every buy row's dollars and the tokens they bought at that row's entry price. */
function realBasis(group: MatchRow[]): { boughtUsd: number | null; boughtQty: number | null } {
  if (group[0]?.network !== 'mainnet') return { boughtUsd: null, boughtQty: null }
  let usd = 0
  let qty = 0
  for (const g of group) {
    if (g.usdAmount !== null && g.usdAmount > 0 && g.entryPriceUsd > 0) {
      usd += g.usdAmount
      qty += g.usdAmount / g.entryPriceUsd
    }
  }
  return usd > 0 ? { boughtUsd: Math.round(usd * 100) / 100, boughtQty: qty } : { boughtUsd: null, boughtQty: null }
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
      ...realBasis(group),
      latest: Math.max(...times),
    })
  }
  return items.sort((a, b) => b.latest - a.latest).map(({ latest: _l, ...i }) => i)
}
