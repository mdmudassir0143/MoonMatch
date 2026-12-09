import type { Flag, TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import { admirerDonut, arcPath, gtStatus, priceStats, safetyTiles, trades24h } from '../src/deck/cardPages'
import { palettes } from '../src/theme'

const colors = palettes.dark
import { sparklineArea } from '../src/deck/Sparkline'

const base: TokenCard = {
  mint: 'Mint1',
  poolAddress: 'Pool1',
  deck: 'fresh',
  symbol: 'WIF',
  name: 'dogwifhat',
  imageUrl: null,
  priceUsd: null,
  change24hPct: null,
  liquidityUsd: null,
  holders: null,
  top10Pct: null,
  poolCreatedAt: null,
  gtScore: null,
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
}
const f = (id: Flag['id'], tone: Flag['tone']): Flag => ({ id, tone, label: id })
const byId = (card: TokenCard) => Object.fromEntries(safetyTiles(card).map((t) => [t.id, t]))

describe('safetyTiles', () => {
  it('always the same six tiles in order', () => {
    expect(safetyTiles(base).map((t) => t.label)).toEqual([
      'Mint authority',
      'Freeze authority',
      'Honeypot',
      'Top 10 own',
      'Liquidity',
      'GT score',
    ])
  })

  it('a clean token passes everything', () => {
    const t = byId({
      ...base,
      gtScore: 92,
      top10Pct: 22.4,
      liquidityUsd: 2_400_000,
      mintAuthority: 'revoked',
      freezeAuthority: 'revoked',
      honeypot: 'no',
    })
    expect(t.mint).toMatchObject({ value: 'Revoked', status: 'pass' })
    expect(t.freeze).toMatchObject({ value: 'Revoked', status: 'pass' })
    expect(t.honeypot).toMatchObject({ value: 'Not detected', status: 'pass' })
    expect(t.top10).toMatchObject({ value: '22%', status: 'pass' })
    expect(t.liquidity).toMatchObject({ value: '$2.4M', status: 'pass' })
    expect(t.gt).toMatchObject({ value: '92', suffix: ' / 100', status: 'pass' })
  })

  it('active authorities, a possible honeypot and red flags fail their tiles', () => {
    const t = byId({
      ...base,
      gtScore: 12,
      top10Pct: 65,
      liquidityUsd: 9_000,
      mintAuthority: 'active',
      freezeAuthority: 'active',
      honeypot: 'yes',
      flags: [f('top10_concentration', 'red'), f('low_liquidity', 'red')],
    })
    expect(t.mint).toMatchObject({ value: 'Active', status: 'fail' })
    expect(t.freeze).toMatchObject({ value: 'Active', status: 'fail' })
    expect(t.honeypot).toMatchObject({ value: 'Possible', status: 'fail' })
    expect(t.top10).toMatchObject({ value: '65%', status: 'fail' })
    expect(t.liquidity).toMatchObject({ value: '$9K', status: 'fail' })
    expect(t.gt).toMatchObject({ value: '12', status: 'fail' })
  })

  it('honeypot unknown is Unknown, never Not detected', () => {
    expect(byId({ ...base, honeypot: 'unknown' }).honeypot).toMatchObject({ value: 'Unknown', status: 'na' })
  })

  it('never infers a pass from missing values, even when other info and green flags are present', () => {
    const t = byId({
      ...base,
      gtScore: 90,
      holders: 5000,
      flags: [f('no_mint_authority', 'green'), f('gt_score_high', 'green')],
    })
    expect(t.mint).toMatchObject({ value: 'Unknown', status: 'na' })
    expect(t.freeze).toMatchObject({ value: 'Unknown', status: 'na' })
    expect(t.honeypot).toMatchObject({ value: 'Unknown', status: 'na' })
    // Older cached cards without the fields at all.
    const old = { ...base } as Partial<TokenCard>
    delete old.mintAuthority
    delete old.freezeAuthority
    delete old.honeypot
    const o = byId(old as TokenCard)
    expect([o.mint.status, o.freeze.status, o.honeypot.status]).toEqual(['na', 'na', 'na'])
  })

  it('mixed authorities are reported independently', () => {
    const t = byId({ ...base, mintAuthority: 'revoked', freezeAuthority: 'active' })
    expect(t.mint).toMatchObject({ value: 'Revoked', status: 'pass' })
    expect(t.freeze).toMatchObject({ value: 'Active', status: 'fail' })
  })

  it('liquidity under the 10k dealbreaker default fails even without the flag', () => {
    expect(byId({ ...base, liquidityUsd: 9_999 }).liquidity.status).toBe('fail')
    expect(byId({ ...base, liquidityUsd: 10_000 }).liquidity.status).toBe('pass')
  })

  it('unknowns are muted n/a or Unknown', () => {
    const t = byId(base)
    expect(t.mint).toMatchObject({ value: 'Unknown', status: 'na' })
    expect(t.freeze).toMatchObject({ value: 'Unknown', status: 'na' })
    expect(t.honeypot).toMatchObject({ value: 'Unknown', status: 'na' })
    expect(t.top10).toMatchObject({ value: 'n/a', status: 'na' })
    expect(t.liquidity).toMatchObject({ value: 'n/a', status: 'na' })
    expect(t.gt).toMatchObject({ value: 'n/a', status: 'na' })
    expect(t.gt.suffix).toBeUndefined()
  })

  it('RWA issuer-held authorities are a warning, not a fail', () => {
    const t = byId({
      ...base,
      deck: 'rwa',
      rwa: { issuer: 'Backed', referencePriceUsd: 100, premiumPct: 0 },
      mintAuthority: 'active',
      freezeAuthority: 'revoked',
      flags: [f('issuer_controls', 'info')],
    })
    expect(t.mint).toMatchObject({ value: 'Active', status: 'warn' })
    expect(t.freeze).toMatchObject({ value: 'Revoked', status: 'pass' })
  })
})

describe('gtStatus', () => {
  it('pass at 70+, warn 40 to 69, fail under 40, na when unknown', () => {
    expect(gtStatus(70)).toBe('pass')
    expect(gtStatus(69.9)).toBe('warn')
    expect(gtStatus(40)).toBe('warn')
    expect(gtStatus(39)).toBe('fail')
    expect(gtStatus(null)).toBe('na')
    expect(gtStatus(Number.NaN)).toBe('na')
  })
})

describe('admirerDonut', () => {
  const holders = [
    { address: '7xKXabcdefghij9fQa', pct: 18.4, label: null },
    { address: '4mPqabcdefghijLw2c', pct: 9.2, label: null },
    { address: '9yA1abcdefghijKaqL', pct: 7, label: null },
    { address: '1111abcdefghij2222', pct: 3, label: null },
  ]

  it('top 3, the rest of the top 10, everyone else; legend skips the rest', () => {
    const d = admirerDonut(holders, 65, colors)
    expect(d.slices.map((s) => s.key)).toEqual(['w0', 'w1', 'w2', 'rest', 'else'])
    const sum = d.slices.reduce((s, x) => s + x.pct, 0)
    expect(sum).toBeCloseTo(100)
    expect(d.slices.find((s) => s.key === 'rest')!.pct).toBeCloseTo(65 - 34.6)
    expect(d.legend.map((l) => [l.label, l.value, l.mono])).toEqual([
      ['7xKX…9fQa', '18%', true],
      ['4mPq…Lw2c', '9%', true],
      ['9yA1…KaqL', '7%', true],
      ['Everyone else', '35%', false],
    ])
  })

  it('without a top 10 share: top 3 and everyone else', () => {
    const d = admirerDonut(holders, null, colors)
    expect(d.slices.map((s) => s.key)).toEqual(['w0', 'w1', 'w2', 'else'])
    expect(d.legend.at(-1)!.value).toBe('65%')
  })

  it('top 3 larger than the top 10 share (pool wallet in the list) never goes negative', () => {
    const d = admirerDonut([{ address: 'poolpoolpoolpool', pct: 80, label: null }], 30, colors)
    expect(d.slices.every((s) => s.pct >= 0)).toBe(true)
    expect(d.slices.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100)
  })

  it('no holder list: top 10 vs everyone else, no legend', () => {
    const d = admirerDonut(null, 30, colors)
    expect(d.slices.map((s) => [s.key, s.pct])).toEqual([
      ['top10', 30],
      ['else', 70],
    ])
    expect(d.legend).toEqual([])
    expect(admirerDonut([], null, colors).slices.map((s) => [s.key, s.pct])).toEqual([['else', 100]])
  })

  it('colours slices from the palette it is given (dark and light)', () => {
    for (const p of [palettes.dark, palettes.light]) {
      const d = admirerDonut(holders, 65, p)
      expect(d.slices.map((x) => x.color)).toEqual([p.crush, p.crushLight, p.crushLighter, p.crushDim, p.line])
    }
  })

  it('skips holders with an unknown share and clamps', () => {
    const d = admirerDonut(
      [
        { address: 'aaaaaaaaaaaaaaaa', pct: null, label: null },
        { address: 'bbbbbbbbbbbbbbbb', pct: 140, label: null },
      ],
      null,
      colors,
    )
    expect(d.slices.map((s) => [s.key, s.pct])).toEqual([
      ['w0', 100],
      ['else', 0],
    ])
  })
})

describe('arcPath', () => {
  it('draws a quarter arc clockwise from 12 o’clock', () => {
    expect(arcPath(50, 50, 40, 0, 0.25)).toBe('M 50 10 A 40 40 0 0 1 90 50')
  })
  it('uses the large-arc flag past half and never closes a full circle onto itself', () => {
    expect(arcPath(50, 50, 40, 0, 0.75)).toContain(' 0 1 1 ')
    const full = arcPath(50, 50, 40, 0, 1)
    expect(full).not.toBe('')
    expect(full.endsWith('50 10')).toBe(false)
  })
  it('is empty for a zero slice', () => {
    expect(arcPath(50, 50, 40, 0.2, 0.2)).toBe('')
  })
})

describe('priceStats', () => {
  it('high and low from the chart, compact volume', () => {
    const pts = [
      { t: 1, c: 0.0358 },
      { t: 2, c: 0.0431 },
      { t: 3, c: 0.0412 },
    ]
    expect(priceStats(pts, 1_834_567)).toEqual({ high: '$0.0431', low: '$0.0358', volume: '$1.8M' })
  })
  it('n/a without points or volume', () => {
    expect(priceStats([], null)).toEqual({ high: 'n/a', low: 'n/a', volume: 'n/a' })
    expect(priceStats([{ t: 1, c: Number.NaN }], undefined)).toEqual({ high: 'n/a', low: 'n/a', volume: 'n/a' })
  })
})

describe('trades24h', () => {
  it('null when buys and sells are both unknown (also on older cached cards)', () => {
    expect(trades24h(base)).toBeNull()
    const old = { ...base } as Partial<TokenCard>
    delete old.buys24h
    delete old.sells24h
    expect(trades24h(old as TokenCard)).toBeNull()
  })
  it('counts, buy share and the muted detail line', () => {
    expect(
      trades24h({ ...base, buys24h: 1400, sells24h: 600, buyers24h: 900, sellers24h: 310, volume24hUsd: 6_500 }),
    ).toEqual({
      buys: '1,400',
      sells: '600',
      buyShare: 0.7,
      detail: '900 buyers · 310 sellers · $6.5K volume',
    })
  })
  it('n/a parts and no share when one side is unknown or there are no trades', () => {
    expect(trades24h({ ...base, buys24h: 3 })).toEqual({
      buys: '3',
      sells: 'n/a',
      buyShare: null,
      detail: 'n/a buyers · n/a sellers · n/a volume',
    })
    expect(trades24h({ ...base, buys24h: 0, sells24h: 0 })!.buyShare).toBeNull()
  })
})

describe('sparklineArea', () => {
  it('line, a closed fill polygon down to the baseline and the end point', () => {
    const a = sparklineArea(
      [
        { t: 1, c: 1 },
        { t: 2, c: 2 },
      ],
      100,
      50,
    )
    expect(a.up).toBe(true)
    const [, last] = a.line.split(' ')
    expect(last).toBe(`${a.end!.x.toFixed(1)},${a.end!.y.toFixed(1)}`)
    expect(a.area.startsWith(a.line)).toBe(true)
    expect(a.area.endsWith(`${a.end!.x.toFixed(1)},50 0.0,50`)).toBe(true)
    // The end dot stays inside the box.
    expect(a.end!.x).toBeLessThanOrEqual(100 - 4)
    expect(a.end!.y).toBeGreaterThanOrEqual(4)
  })
  it('down when the last close is lower; null end with fewer than 2 points', () => {
    expect(
      sparklineArea(
        [
          { t: 1, c: 2 },
          { t: 2, c: 1 },
        ],
        100,
        50,
      ).up,
    ).toBe(false)
    expect(sparklineArea([], 100, 50).end).toBeNull()
  })
})
