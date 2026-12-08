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
    expect(body(sm('in', 'Smart money still in'))).toBe('A keeper — Smart money still in')
    expect(body(sm('exited', 'Smart money exited'))).toBe('Old news — Smart money exited')
    expect(body(sm('split', '1 of 2'))).toBe('Complicated — 1 of 2')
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
