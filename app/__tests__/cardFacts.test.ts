import type { Flag, FlagId, TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import { bioLine, compactAge, isVerified, pickChips, VERIFIED_MIN_GT_SCORE } from '../src/deck/cardFacts'

const f = (id: FlagId, tone: Flag['tone'], label: string = id): Flag => ({ id, tone, label })
const base = {
  mint: 'M',
  flags: [] as Flag[],
  gtScore: null,
  liquidityUsd: null,
  holders: null,
  poolCreatedAt: null,
  change24hPct: null,
} as unknown as TokenCard

describe('pickChips (max 3: best green, worst red, liquidity)', () => {
  it('picks the best green and the worst red regardless of order, then liquidity', () => {
    const card = {
      ...base,
      liquidityUsd: 2_400_000,
      flags: [
        f('low_liquidity', 'red'),
        f('honeypot', 'red', 'Possible honeypot'),
        f('bonding_curve', 'info'),
        f('healthy_spread', 'green'),
        f('gt_score_high', 'green', 'GT Score 88'),
      ],
    }
    expect(pickChips(card)).toEqual([
      { kind: 'green', label: 'GT Score 88' },
      { kind: 'red', label: 'Possible honeypot' },
      { kind: 'liquidity', label: '$2.4M' },
    ])
  })

  it('red severity: freeze > mint > top10 > dev > low liquidity', () => {
    const card = {
      ...base,
      flags: [f('dev_holding', 'red'), f('top10_concentration', 'red'), f('mint_authority', 'red')],
    }
    expect(pickChips(card)[0]).toEqual({ kind: 'red', label: 'mint_authority' })
    expect(pickChips({ ...card, flags: [...card.flags, f('freeze_authority', 'red')] })[0].label).toBe(
      'freeze_authority',
    )
  })

  it('omits missing tones and shows n/a liquidity', () => {
    expect(pickChips(base)).toEqual([{ kind: 'liquidity', label: 'n/a' }])
    expect(pickChips({ ...base, flags: [f('no_mint_authority', 'green')] }).map((c) => c.kind)).toEqual([
      'green',
      'liquidity',
    ])
  })

  it('never returns more than 3 and ignores info flags', () => {
    const card = { ...base, flags: [f('issuer_controls', 'info'), f('bonding_curve', 'info')] }
    expect(pickChips(card)).toEqual([{ kind: 'liquidity', label: 'n/a' }])
  })
})

describe('isVerified (no red-tone flags and GT score ≥ 70)', () => {
  it('needs both conditions', () => {
    expect(VERIFIED_MIN_GT_SCORE).toBe(70)
    expect(isVerified({ ...base, gtScore: 70 })).toBe(true)
    expect(isVerified({ ...base, gtScore: 69.9 })).toBe(false)
    expect(isVerified({ ...base, gtScore: null })).toBe(false)
    expect(isVerified({ ...base, gtScore: 95, flags: [f('dev_holding', 'red')] })).toBe(false)
    expect(isVerified({ ...base, gtScore: 95, flags: [f('bonding_curve', 'info'), f('gt_score_high', 'green')] })).toBe(
      true,
    )
  })
})

describe('bio line', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')
  it('compact ages', () => {
    expect(compactAge(null, now)).toBeNull()
    expect(compactAge('2026-12-08T11:30:00Z', now)).toBe('30m')
    expect(compactAge('2026-12-08T09:00:00Z', now)).toBe('3h')
    expect(compactAge('2026-12-01T12:00:00Z', now)).toBe('7d')
    expect(compactAge('2026-01-08T12:00:00Z', now)).toBe('11 mo')
    expect(compactAge('2024-06-08T12:00:00Z', now)).toBe('2 yr')
  })

  it('"{age} · {holders} admirers" with n/a for nulls', () => {
    expect(bioLine(base, now)).toBe('n/a · n/a admirers')
    expect(bioLine({ ...base, holders: 41_000, poolCreatedAt: '2026-12-08T09:00:00Z' }, now)).toBe('3h · 41K admirers')
  })
})
