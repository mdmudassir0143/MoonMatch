import type { Flag, FlagId, TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import {
  compactAge,
  isVerified,
  metaLead,
  orderedFlags,
  top10IsRed,
  VERIFIED_MIN_GT_SCORE,
} from '../src/deck/cardFacts'
import { formatCount } from '../src/deck/format'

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

describe('orderedFlags (flags page: red worst first, then green best first, then info)', () => {
  it('orders by tone and severity regardless of input order', () => {
    const card = {
      ...base,
      flags: [
        f('low_liquidity', 'red'),
        f('bonding_curve', 'info'),
        f('healthy_spread', 'green'),
        f('honeypot', 'red'),
        f('gt_score_high', 'green'),
        f('dev_holding', 'red'),
      ],
    }
    expect(orderedFlags(card).map((x) => x.id)).toEqual([
      'honeypot',
      'dev_holding',
      'low_liquidity',
      'gt_score_high',
      'healthy_spread',
      'bonding_curve',
    ])
  })

  it('red severity: freeze > mint > top10 > dev > low liquidity', () => {
    const card = {
      ...base,
      flags: [
        f('dev_holding', 'red'),
        f('top10_concentration', 'red'),
        f('freeze_authority', 'red'),
        f('mint_authority', 'red'),
      ],
    }
    expect(orderedFlags(card).map((x) => x.id)).toEqual([
      'freeze_authority',
      'mint_authority',
      'top10_concentration',
      'dev_holding',
    ])
    expect(orderedFlags(base)).toEqual([])
  })

  it('top10IsRed only for a red top 10 flag', () => {
    expect(top10IsRed(base)).toBe(false)
    expect(top10IsRed({ ...base, flags: [f('top10_concentration', 'red')] })).toBe(true)
    expect(top10IsRed({ ...base, flags: [f('dev_holding', 'red')] })).toBe(false)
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

describe('meta line', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')
  it('compact ages', () => {
    expect(compactAge(null, now)).toBeNull()
    expect(compactAge('2026-12-08T11:30:00Z', now)).toBe('30m')
    expect(compactAge('2026-12-08T09:00:00Z', now)).toBe('3h')
    expect(compactAge('2026-12-01T12:00:00Z', now)).toBe('7d')
    expect(compactAge('2026-01-08T12:00:00Z', now)).toBe('11 mo')
    expect(compactAge('2024-06-08T12:00:00Z', now)).toBe('2 yr')
  })

  it('"{age} old · {liquidity} liquidity" with n/a fallbacks', () => {
    expect(metaLead(base, now)).toBe('age n/a · liquidity n/a')
    expect(metaLead({ ...base, liquidityUsd: 2_400_000, poolCreatedAt: '2026-01-08T12:00:00Z' }, now)).toBe(
      '11 mo old · $2.4M liquidity',
    )
    expect(metaLead({ ...base, poolCreatedAt: '2026-12-08T09:00:00Z' }, now)).toBe('3h old · liquidity n/a')
    expect(metaLead({ ...base, liquidityUsd: 900 }, now)).toBe('age n/a · $900 liquidity')
  })

  it('formatCount groups thousands', () => {
    expect(formatCount(null)).toBe('n/a')
    expect(formatCount(7)).toBe('7')
    expect(formatCount(41_203)).toBe('41,203')
    expect(formatCount(1_234_567.4)).toBe('1,234,567')
  })
})
