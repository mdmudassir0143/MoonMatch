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
  mintAuthority: null,
  freezeAuthority: null,
  honeypot: null,
  volume24hUsd: null,
  buys24h: null,
  sells24h: null,
  buyers24h: null,
  sellers24h: null,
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

  it('GT score is a whole number', () => {
    expect(pickLine(card({ gtScore: 68.31168831168831 }))).toBe('GT 68')
    expect(pickLine(card({ gtScore: 55.5, flags: [{ id: 'mint_authority', tone: 'red', label: 'x' }] }))).toBe('GT 56')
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
    expect(statusLine(8.2)).toBe('Still dating · +8.2%')
    expect(statusLine(0)).toBe('Still dating · 0.0%')
    expect(statusLine(-0.2)).toBe('Situationship · \u22120.2%')
    expect(statusLine(-14)).toBe('Situationship · \u221214.0%')
    expect(statusLine(-41)).toBe('Ghosted you · \u221241.0%')
    expect(statusLine(null)).toBe('Change since you matched n/a')
  })

  it('fits a 360dp row: never longer than 24 characters with a %', () => {
    for (const p of [-0.2, -14.25, -29.99, -99.9, 0, 8.2, 1234.5]) expect(statusLine(p).length).toBeLessThanOrEqual(24)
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

describe('formatSincePct', () => {
  it('one decimal, U+2212 minus, + for gains, n/a when unknown', async () => {
    const { formatSincePct } = await import('../src/deck/format')
    expect(formatSincePct(-0.2)).toBe('−0.2%')
    expect(formatSincePct(8.25)).toBe('+8.3%')
    expect(formatSincePct(50)).toBe('+50.0%')
    expect(formatSincePct(-0.01)).toBe('0.0%')
    expect(formatSincePct(0)).toBe('0.0%')
    expect(formatSincePct(null)).toBe('n/a')
    expect(formatSincePct(Number.NaN)).toBe('n/a')
    expect(formatSincePct(-12, { unsigned: true })).toBe('12.0%')
    expect(formatSincePct(-12)).not.toMatch(/[–—]/)
  })
})
