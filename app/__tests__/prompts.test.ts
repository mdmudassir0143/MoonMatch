import type { Flag, TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import type { Holder, SmartMoney } from '../src/api/client'
import { buildPrompts } from '../src/matches/prompts'

const card = (flags: Flag[], gtScore: number | null = null) => ({ flags, gtScore }) as unknown as TokenCard
const red = (label: string): Flag => ({ id: 'top10_concentration', tone: 'red', label })
const green = (label: string): Flag => ({ id: 'no_mint_authority', tone: 'green', label })
const sm = (verdict: SmartMoney['verdict'], label = 'L'): SmartMoney => ({
  verdict,
  label,
  provenIn: 0,
  provenTotal: 0,
})
const byId = (ps: ReturnType<typeof buildPrompts>) => Object.fromEntries(ps.map((p) => [p.id, p]))

describe('buildPrompts', () => {
  it('returns the four prompts in order with copy titles', () => {
    const ps = buildPrompts(card([]), null, null)
    expect(ps.map((p) => p.title)).toEqual([
      'My red flags',
      'My green flags',
      "Smart money thinks I'm…",
      'My top admirers are…',
    ])
  })

  it('joins red-tone labels; "None that I know of" when none', () => {
    const p = byId(buildPrompts(card([red('Top 10 own 65%'), green('x'), red('Can mint more')]), null, null))
    expect(p.red.body).toBe('Top 10 own 65% · Can mint more')
    expect(p.red.tone).toBe('red')
    expect(byId(buildPrompts(card([green('x')]), null, null)).red.body).toBe('None that I know of')
  })

  it('joins green labels and appends the GT score (once)', () => {
    expect(byId(buildPrompts(card([green('No mint authority')], 91.6), null, null)).green.body).toBe(
      'No mint authority · GT score 92',
    )
    const withFlag = card(
      [green('No mint authority'), { id: 'gt_score_high', tone: 'green', label: 'GT Score 92' }],
      92,
    )
    expect(byId(buildPrompts(withFlag, null, null)).green.body).toBe('No mint authority · GT Score 92')
    expect(byId(buildPrompts(card([], 40), null, null)).green.body).toBe('GT score 40')
    expect(byId(buildPrompts(card([]), null, null)).green.body).toBe('Nothing to brag about yet')
  })

  it('maps the smart-money verdict', () => {
    const body = (s: SmartMoney | null) => byId(buildPrompts(card([]), s, null)).smart.body
    expect(body(sm('in', 'Smart money still in'))).toBe('A keeper: Smart money still in')
    expect(body(sm('exited', 'Smart money exited'))).toBe('Old news: Smart money exited')
    expect(body(sm('split', '1 of 2'))).toBe('Complicated: 1 of 2')
    expect(body(sm('unknown'))).toBe('Not sure yet')
    expect(body(null)).toBe('Not sure yet')
  })

  it('lists the top 3 admirers with short address and pct; n/a pct; "Not public yet" when empty', () => {
    const hs: Holder[] = [
      { address: '7xKXabcdefghij9fQa', pct: 18.24, label: null },
      { address: '4mPqabcdefghLw2c', pct: null, label: null },
      { address: 'short', pct: 3, label: null },
      { address: 'ignoredabcdefgh', pct: 1, label: null },
    ]
    expect(byId(buildPrompts(card([]), null, hs)).admirers.body).toBe('7xKX…9fQa 18.2% · 4mPq…Lw2c n/a · short 3.0%')
    expect(byId(buildPrompts(card([]), null, [])).admirers.body).toBe('Not public yet')
    expect(byId(buildPrompts(card([]), null, null)).admirers.body).toBe('Not public yet')
  })

  it('is null-safe for a missing card', () => {
    const p = byId(buildPrompts(null, null, null))
    expect(p.red.body).toBe('None that I know of')
    expect(p.green.body).toBe('Nothing to brag about yet')
  })
})

describe('buildPrompts detail (profile cards)', () => {
  const gtFlag: Flag = { id: 'gt_score_high', tone: 'green', label: 'GT Score 94' }

  it('red flags: one item per red label; empty list when none', () => {
    const p = byId(buildPrompts(card([red('Top 10 own 65%'), red('Can mint more')]), null, null))
    expect(p.red.detail).toEqual({ kind: 'flags', items: ['Top 10 own 65%', 'Can mint more'], gtScore: null })
    expect(byId(buildPrompts(card([]), null, null)).red.detail).toEqual({ kind: 'flags', items: [], gtScore: null })
  })

  it('green flags: the GT score moves to a whole-number pill, out of the list', () => {
    const p = byId(buildPrompts(card([green('No mint authority'), gtFlag], 93.6), null, null))
    expect(p.green.detail).toEqual({ kind: 'flags', items: ['No mint authority'], gtScore: 94 })
    expect(byId(buildPrompts(card([], 40.2), null, null)).green.detail).toEqual({
      kind: 'flags',
      items: [],
      gtScore: 40,
    })
    // A GT flag without a numeric score keeps the flag as a row.
    expect(byId(buildPrompts(card([gtFlag]), null, null)).green.detail).toEqual({
      kind: 'flags',
      items: ['GT Score 94'],
      gtScore: null,
    })
  })

  it('smart money: verdict pill, one explanation line and in/out dots when counts are known', () => {
    const d = (s: SmartMoney | null) => byId(buildPrompts(card([]), s, null)).smart.detail
    expect(d({ verdict: 'split', label: 'x', provenIn: 2, provenTotal: 3 })).toEqual({
      kind: 'smart',
      verdict: 'split',
      pill: 'Split',
      line: '2 of 3 top traders still holding',
      dots: { in: 2, total: 3 },
    })
    expect(d({ verdict: 'in', label: 'x', provenIn: 1, provenTotal: 1 })).toMatchObject({
      pill: 'In',
      line: '1 of 1 top trader still holding',
    })
    expect(d({ verdict: 'exited', label: 'x', provenIn: 0, provenTotal: 4 })).toMatchObject({ pill: 'Exited' })
    expect(d({ verdict: 'unknown', label: 'Not enough trader history', provenIn: 0, provenTotal: 0 })).toEqual({
      kind: 'smart',
      verdict: 'unknown',
      pill: 'Not sure',
      line: 'Not enough trader history',
      dots: null,
    })
    expect(d(null)).toMatchObject({ verdict: 'unknown', pill: 'Not sure', line: 'Not sure yet', dots: null })
    // Too many traders for dots: the line still explains.
    expect(d({ verdict: 'split', label: 'x', provenIn: 4, provenTotal: 9 })).toMatchObject({ dots: null })
  })

  it('admirers: ranked rows (up to 10) with bar share of 100%, 1-decimal pct and labels', () => {
    const hs: Holder[] = [
      { address: '7xKXabcdefghij9fQa', pct: 20, label: 'LP' },
      { address: '4mPqabcdefghLw2c', pct: 5, label: null },
      { address: 'short', pct: null, label: null },
      ...Array.from({ length: 10 }, (_, i) => ({ address: `addr${i}xxxxxxxxx`, pct: 1, label: null })),
    ]
    const d = byId(buildPrompts(card([]), null, hs)).admirers.detail
    expect(d?.kind).toBe('admirers')
    if (d?.kind !== 'admirers') return
    expect(d.rows).toHaveLength(10)
    expect(d.rows[0]).toEqual({
      rank: 1,
      address: '7xKXabcdefghij9fQa',
      short: '7xKX…9fQa',
      pctText: '20.0%',
      share: 0.2,
      label: 'LP',
    })
    expect(d.rows[1]).toMatchObject({ rank: 2, pctText: '5.0%', share: 0.05 })
    expect(d.rows[2]).toMatchObject({ rank: 3, short: 'short', pctText: 'n/a', share: 0 })
    expect(byId(buildPrompts(card([]), null, null)).admirers.detail).toEqual({ kind: 'admirers', rows: [] })
    const over = byId(buildPrompts(card([]), null, [{ address: 'a', pct: 140, label: null }])).admirers.detail
    expect(over?.kind === 'admirers' && over.rows[0].share).toBe(1)
  })
})
