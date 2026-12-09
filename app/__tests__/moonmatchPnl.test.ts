import { describe, expect, it } from 'vitest'
import type { ExRow } from '@moonmatch/shared'
import { moonmatchPnl } from '../src/matches/pnl'
import type { MatchEntry } from '../src/matches/matchesStore'

const open = (investedUsd: number | null, qty: number | null, currentPriceUsd: number | null) =>
  ({
    mint: 'm',
    symbol: 'S',
    investedUsd,
    qty,
    currentPriceUsd,
    entryPriceUsd: 1,
    swipedAt: '2026-12-09T00:00:00Z',
  }) as unknown as MatchEntry
const ex = (realizedPnlUsd: number | null) => ({ realizedPnlUsd }) as ExRow

describe('Matches P&L from Moonmatch dates only', () => {
  it('unrealized is value minus invested over open dates; realized sums the exes', () => {
    const r = moonmatchPnl([open(1, 10, 0.12), open(5, 100, 0.04)], [ex(0.5), ex(-0.2)])
    expect(r.unrealized).toBeCloseTo(0.2 + -1)
    expect(r.realized).toBeCloseTo(0.3)
  })

  it('leaves out dates with unknown numbers and is null when nothing is known', () => {
    expect(moonmatchPnl([open(1, null, 0.1)], [ex(null)])).toEqual({ unrealized: null, realized: null })
  })

  it('never includes anything outside Moonmatch (only the rows passed in)', () => {
    expect(moonmatchPnl([], [])).toEqual({ unrealized: null, realized: null })
  })
})
