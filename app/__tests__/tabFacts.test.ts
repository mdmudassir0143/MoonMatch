import type { LeaderRow, TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import { ownRowPin } from '../src/flames/ownRow'
import { statusLine } from '../src/matches/relationship'
import { pickLine, refreshesInHours, admirersToday } from '../src/picks/pickFacts'

const card = (o: Partial<TokenCard> = {}): TokenCard => ({
  mint: 'M',
  poolAddress: 'P',
  deck: 'fresh',
  symbol: 'ARC',
  name: 'arc',
  imageUrl: null,
  priceUsd: 1,
  change24hPct: 0,
  liquidityUsd: 1000,
  holders: 10,
  top10Pct: 10,
  poolCreatedAt: null,
  gtScore: 80,
  flags: [],
  rwa: null,
  ...o,
})

describe('Top Picks facts', () => {
  it('one line per pick: Verified, else GT score, else n/a', () => {
    expect(pickLine(card())).toBe('Verified')
    expect(pickLine(card({ gtScore: 55 }))).toBe('GT 55')
    expect(pickLine(card({ gtScore: 90, flags: [{ id: 'mint_authority', tone: 'red', label: 'x' }] }))).toBe('GT 90')
    expect(pickLine(card({ gtScore: null }))).toBe('n/a')
  })

  it('refreshes in whole hours, at least 1', () => {
    const now = 1_000_000
    expect(refreshesInHours(now + 14 * 3_600_000 - 60_000, now)).toBe(14)
    expect(refreshesInHours(now + 60_000, now)).toBe(1)
    expect(refreshesInHours(now - 5, now)).toBe(1)
  })

  it('admirers label (distinct wallets) is singular for one', () => {
    expect(admirersToday(128)).toBe('128 admirers today')
    expect(admirersToday(1)).toBe('1 admirer today')
  })
})

describe('relationship status line', () => {
  it('uses Still dating / Situationship / Ghosted with the % since the match', () => {
    expect(statusLine(8.2)).toBe('Still dating · up 8% since you matched')
    expect(statusLine(0)).toBe('Still dating · up 0% since you matched')
    expect(statusLine(-14)).toBe('Situationship · down 14% since you matched')
    expect(statusLine(-41)).toBe('Ghosted you · −41%')
    expect(statusLine(null)).toBe('Change since you matched n/a')
  })
})

describe('Hall of Flames own row', () => {
  const rows = (n: number): LeaderRow[] =>
    Array.from({ length: n }, (_, i) => ({
      wallet: `W${i}`,
      score: 10,
      hitRate: 50,
      picks: 6,
      verifiedSeeker: false,
      skrHolder: false,
    }))

  it('no pin when the user is not signed in', () => {
    expect(ownRowPin(rows(3), null, 7)).toBeNull()
    expect(ownRowPin([], null, 7)).toBeNull()
  })

  it('an empty board still pins the local row (so the join hint shows)', () => {
    expect(ownRowPin([], 'ME', 7)).toEqual({ kind: 'local' })
  })

  it('no pin when the own row is visible', () => {
    expect(ownRowPin(rows(10), 'W2', 7)).toBeNull()
  })

  it('pins the ranked row when it is below the visible part', () => {
    expect(ownRowPin(rows(40), 'W30', 7)).toEqual({ kind: 'ranked', index: 30 })
  })

  it('pins a local row when the user is not on the board', () => {
    expect(ownRowPin(rows(5), 'ME', 7)).toEqual({ kind: 'local' })
  })
})
