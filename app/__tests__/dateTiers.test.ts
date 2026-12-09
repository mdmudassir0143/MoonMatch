import { DEFAULT_SPEND, PRACTICE } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import {
  customCap,
  dropLossUsd,
  initialTier,
  pressKey,
  quickPicks,
  tierAmounts,
  tierOptions,
  validateCustom,
} from '../src/dates/tiers'
import { formatQty, formatSignedPct, formatSignedUsd, formatTierUsd, formatUsd, longAge } from '../src/dates/money'
import { copy } from '../src/copy'

describe('tierAmounts', () => {
  it('Real uses the first three stored presets', () => {
    expect(tierAmounts('mainnet', [2, 8, 30, 40])).toEqual([2, 8, 30])
  })
  it('Real falls back to DEFAULT_SPEND with fewer than three or invalid presets', () => {
    expect(tierAmounts('mainnet', [1, 5])).toEqual(DEFAULT_SPEND.presetsUsd)
    expect(tierAmounts('mainnet', null)).toEqual(DEFAULT_SPEND.presetsUsd)
    expect(tierAmounts('mainnet', [1, 0, 5])).toEqual(DEFAULT_SPEND.presetsUsd)
  })
  it('Practice uses PRACTICE.tiersUsd whatever the presets', () => {
    expect(tierAmounts('devnet', [2, 8, 30])).toEqual(PRACTICE.tiersUsd)
  })
})

describe('tierOptions', () => {
  it('Practice disables tiers larger than the free cash', () => {
    const o = tierOptions('devnet', [10, 50, 250], { cashUsd: 60, dailyRemainingUsd: null })
    expect(o.map((x) => [x.tier, x.usd, x.disabled])).toEqual([
      ['coffee', 10, false],
      ['dinner', 50, false],
      ['weekend', 250, true],
    ])
    expect(o[2].reason).toBe(copy.dating.reasons.bankroll)
  })
  it('Practice with unknown cash enables everything', () => {
    expect(
      tierOptions('devnet', [10, 50, 250], { cashUsd: null, dailyRemainingUsd: null }).every((o) => !o.disabled),
    ).toBe(true)
  })
  it('Real disables tiers over the $50 per-buy cap', () => {
    const o = tierOptions('mainnet', [1, 5, 60], { cashUsd: null, dailyRemainingUsd: 100 })
    expect(o[2]).toMatchObject({ disabled: true, reason: copy.dating.reasons.perBuy })
  })
  it('Real disables tiers over the remaining daily cap', () => {
    const o = tierOptions('mainnet', [1, 5, 25], { cashUsd: null, dailyRemainingUsd: 4 })
    expect(o.map((x) => x.disabled)).toEqual([false, true, true])
    expect(o[1].reason).toBe(copy.dating.reasons.daily)
  })
})

describe('initialTier', () => {
  const opts = tierOptions('devnet', [10, 50, 250], { cashUsd: 1000, dailyRemainingUsd: null })
  it('defaults to Dinner, then the last chosen tier', () => {
    expect(initialTier('like', undefined, opts)).toBe('dinner')
    expect(initialTier('like', 'coffee', opts)).toBe('coffee')
    expect(initialTier('like', 'custom', opts)).toBe('custom')
  })
  it('a Crush starts on Weekend away', () => {
    expect(initialTier('super', 'coffee', opts)).toBe('weekend')
  })
  it('a disabled pick falls back to the largest enabled tier below it, else Custom', () => {
    const low = tierOptions('devnet', [10, 50, 250], { cashUsd: 20, dailyRemainingUsd: null })
    expect(initialTier('super', undefined, low)).toBe('coffee')
    const none = tierOptions('devnet', [10, 50, 250], { cashUsd: 5, dailyRemainingUsd: null })
    expect(initialTier('like', 'dinner', none)).toBe('custom')
  })
})

describe('customCap', () => {
  it('Real: min($50, daily remaining)', () => {
    expect(customCap('mainnet', { cashUsd: null, dailyRemainingUsd: 100 })).toBe(50)
    expect(customCap('mainnet', { cashUsd: null, dailyRemainingUsd: 12.5 })).toBe(12.5)
    expect(customCap('mainnet', { cashUsd: null, dailyRemainingUsd: -3 })).toBe(0)
    expect(customCap('mainnet', { cashUsd: null, dailyRemainingUsd: null })).toBe(50)
  })
  it('Practice All-in floors the cash to cents (float drift never rounds up)', () => {
    expect(customCap('devnet', { cashUsd: 738.4, dailyRemainingUsd: null })).toBe(738.4)
    expect(customCap('devnet', { cashUsd: 999.99999999, dailyRemainingUsd: null })).toBe(999.99)
    expect(customCap('devnet', { cashUsd: 12.345, dailyRemainingUsd: null })).toBe(12.34)
    expect(customCap('devnet', { cashUsd: 0, dailyRemainingUsd: null })).toBe(0)
  })
  it('Practice with unknown cash caps at the starting bankroll', () => {
    expect(customCap('devnet', { cashUsd: null, dailyRemainingUsd: null })).toBe(PRACTICE.bankrollUsd)
  })
})

describe('quickPicks', () => {
  it('Real: $2 / $10 / $20 / Max', () => {
    expect(quickPicks('mainnet', 50)).toEqual([
      { label: '$2', usd: 2 },
      { label: '$10', usd: 10 },
      { label: '$20', usd: 20 },
      { label: 'Max $50', usd: 50 },
    ])
    expect(quickPicks('mainnet', 12.5)[3]).toEqual({ label: 'Max $12.50', usd: 12.5 })
  })
  it('Practice: $25 / $100 / $500 / All-in', () => {
    expect(quickPicks('devnet', 738.4)).toEqual([
      { label: '$25', usd: 25 },
      { label: '$100', usd: 100 },
      { label: '$500', usd: 500 },
      { label: 'All-in', usd: 738.4 },
    ])
  })
})

describe('validateCustom', () => {
  const real = { cashUsd: null, dailyRemainingUsd: 100 }
  it('needs more than zero', () => {
    expect(validateCustom('mainnet', 0, real)).toBe(copy.dating.reasons.empty)
    expect(validateCustom('mainnet', Number.NaN, real)).toBe(copy.dating.reasons.empty)
  })
  it('accepts up to the cap, rejects above it with the reason', () => {
    expect(validateCustom('mainnet', 50, real)).toBeNull()
    expect(validateCustom('mainnet', 50.01, real)).toBe(copy.dating.reasons.perBuy)
    expect(validateCustom('mainnet', 30, { cashUsd: null, dailyRemainingUsd: 20 })).toBe(copy.dating.reasons.daily)
    expect(validateCustom('devnet', 100, { cashUsd: 99.999, dailyRemainingUsd: null })).toBe(
      copy.dating.reasons.bankroll,
    )
    expect(validateCustom('devnet', 99.99, { cashUsd: 99.999, dailyRemainingUsd: null })).toBeNull()
  })
})

describe('pressKey', () => {
  it('types digits, one dot and at most two decimals', () => {
    let t = ''
    for (const k of ['1', '2', '.', '5', '0', '9']) t = pressKey(t, k)
    expect(t).toBe('12.50')
    expect(pressKey('12.5', '.')).toBe('12.5')
    expect(pressKey('', '.')).toBe('0.')
  })
  it('drops a leading zero and backspaces', () => {
    expect(pressKey('0', '7')).toBe('7')
    expect(pressKey('12', 'back')).toBe('1')
    expect(pressKey('', 'back')).toBe('')
  })
  it('caps the length', () => {
    expect(pressKey('1234567', '8')).toBe('1234567')
  })
})

describe('downside', () => {
  it('is -0.3 x amount, in dollars', () => {
    expect(dropLossUsd(5)).toBe(-1.5)
    expect(dropLossUsd(50)).toBe(-15)
    expect(dropLossUsd(12.34)).toBe(-3.7)
    expect(formatSignedUsd(dropLossUsd(5))).toBe('-$1.50')
  })
})

describe('money formatting', () => {
  it('formats dollars', () => {
    expect(formatUsd(1038.4)).toBe('$1,038.40')
    expect(formatUsd(-1.5)).toBe('-$1.50')
    expect(formatTierUsd(5)).toBe('$5')
    expect(formatTierUsd(1000)).toBe('$1,000')
    expect(formatTierUsd(12.5)).toBe('$12.50')
    expect(formatSignedUsd(0.21)).toBe('+$0.21')
    expect(formatSignedPct(4.2)).toBe('+4.2%')
    expect(formatSignedPct(-8.14)).toBe('-8.1%')
    expect(formatSignedPct(null)).toBe('n/a')
  })
  it('formats token quantities', () => {
    expect(formatQty(0.0012101)).toBe('0.00121')
    expect(formatQty(25)).toBe('25')
    expect(formatQty(1234.5678)).toBe('1,234.57')
    expect(formatQty(3.14159)).toBe('3.1416')
  })
  it('formats ages in words', () => {
    const now = Date.parse('2026-12-09T12:00:00Z')
    expect(longAge('2026-12-07T12:00:00Z', now)).toBe('2 days ago')
    expect(longAge('2026-12-09T11:00:00Z', now)).toBe('1 hour ago')
    expect(longAge('2026-12-09T11:55:00Z', now)).toBe('5 minutes ago')
    expect(longAge('2026-12-09T12:00:00Z', now)).toBe('just now')
  })
})

describe('date copy', () => {
  it('words the buttons and lines per the mockups', () => {
    expect(copy.dating.go('mainnet', 5)).toBe('Go on a $5 date')
    expect(copy.dating.go('devnet', 50)).toBe('Go on a $50 practice date')
    expect(copy.dating.go('mainnet', 12.5)).toBe('Go on a $12.50 date')
    expect(copy.dating.left(1000)).toBe('$1,000.00 left in your bankroll')
    expect(copy.dating.confirmTitle('dinner', 'PAXG')).toBe('Dinner with PAXG')
    expect(copy.dating.matchLine('mainnet', 'dinner')).toBe("You're having dinner with")
    expect(copy.dating.matchLine('devnet', 'dinner')).toBe('Practice dinner with')
    expect(copy.dating.dateLine('mainnet', 'dinner', '2 days ago')).toBe('Dinner date · 2 days ago')
    expect(copy.dating.dateLine('devnet', 'dinner', '2 days ago')).toBe('Practice dinner · 2 days ago')
    expect(copy.dating.bankrollShort).toBe('Saved as a like. Not enough practice money for this date')
    expect(copy.pending.gettingReady('dinner')).toBe('Getting ready for dinner…')
  })
})

describe('positions', () => {
  const row = (o: Record<string, unknown>) =>
    ({
      mint: 'M',
      symbol: 'S',
      imageUrl: null,
      network: 'mainnet',
      deck: 'fresh',
      kind: 'like',
      signature: 'x',
      swipedAt: '2026-12-01T00:00:00Z',
      entryPriceUsd: 2,
      currentPriceUsd: 3,
      changePct: null,
      usdAmount: 10,
      ...o,
    }) as never

  it("Real: the Worker's position (chosen amounts, tokens received) valued live", async () => {
    const { realPosition } = await import('../src/dates/position')
    const p = realPosition(row({ investedUsd: 30, qty: 10 }), 4.5)
    expect(p).toMatchObject({ investedUsd: 30, qty: 10, entryPriceUsd: 3, valueUsd: 45, pnlUsd: 15, pnlPct: 50 })
  })

  it('Real: unknown tokens show only what was invested (no guessed holding, value or P&L)', async () => {
    const { realPosition } = await import('../src/dates/position')
    expect(realPosition(row({ investedUsd: 1, qty: null }), 4.5)).toMatchObject({
      investedUsd: 1,
      qty: null,
      valueUsd: null,
      pnlUsd: null,
      entryPriceUsd: null,
    })
    expect(realPosition(row({ investedUsd: null, qty: null }), 4.5)).toBeNull()
  })

  it('Practice: no open position is "No date yet" (null)', async () => {
    const { practicePosition } = await import('../src/dates/position')
    expect(practicePosition(row({ network: 'devnet', qty: null, investedUsd: null }), undefined, 1)).toBeNull()
    expect(
      practicePosition(row({ network: 'devnet', qty: 25, investedUsd: 50, tier: 'dinner' }), undefined, 2.5),
    ).toMatchObject({ valueUsd: 62.5, pnlUsd: 12.5, pnlPct: 25, paper: true, tier: 'dinner' })
  })
})
