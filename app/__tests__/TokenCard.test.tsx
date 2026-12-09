import type { Flag, TokenCard as TokenCardData } from '@moonmatch/shared'
import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
const m = vi.hoisted(() => ({ notTradable: false, holders: vi.fn() }))
vi.mock('../src/swap/caches', () => ({ useNotTradable: () => m.notTradable }))
vi.mock('../src/api', () => ({ api: { holders: m.holders } }))
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native')
  return { LinearGradient: View }
})

import { TokenCard } from '../src/deck/TokenCard'
import { palettes } from '../src/theme'

// The test phone reports a light colour scheme and the theme preference defaults to System.
const colors = palettes.light

const base: TokenCardData = {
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

const flag = (i: number): Flag => ({ id: 'honeypot', tone: i % 2 ? 'red' : 'green', label: `Flag number ${i}` })

const green = (label: string): Flag => ({ id: 'healthy_spread', tone: 'green', label })

const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 420 } } }
const next = () => fireEvent.press(screen.getByLabelText('Next photo'))
const goTo = async (page: number) => {
  for (let i = 0; i < page; i++) await next()
}
const colorOf = (el: { props: Record<string, unknown> }) => StyleSheet.flatten(el.props.style as never)?.color

beforeEach(() => {
  m.notTradable = false
  m.holders.mockReset()
  m.holders.mockResolvedValue({ holders: [] })
})

describe('TokenCard', () => {
  it('shows only the name and one meta line under the photo, with n/a fallbacks when every field is null', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getByText('WIF')).toBeTruthy()
    expect(screen.getByText('age n/a · liquidity n/a · n/a')).toBeTruthy()
    // No chips row, no info button, no in-card attribution.
    expect(screen.queryByLabelText(ATTRIBUTION_TEXT)).toBeNull()
    expect(screen.queryByText('Data by')).toBeNull()
  })

  it('formats the meta line and colours the 24h change', async () => {
    const card = {
      ...base,
      change24hPct: -12.34,
      liquidityUsd: 2_400_000,
      poolCreatedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
    }
    const r = await renderWithProviders(<TokenCard card={card} chart={[]} />)
    expect(screen.getByText('3h old · $2.4M liquidity · \u221212.3%')).toBeTruthy()
    expect(colorOf(screen.getByText('\u221212.3%'))).toBe(colors.down)
    await r.rerender(<TokenCard card={{ ...card, change24hPct: 12.4 }} chart={[]} />)
    expect(colorOf(screen.getByText('+12.4%'))).toBe(colors.up)
  })

  it('photo page: the whole image round over a blurred copy', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, imageUrl: 'https://img/wif.png' }} chart={[]} />)
    await fireEvent(screen.getByTestId('photo-page'), 'layout', layout)
    const blur = screen.getByTestId('photo-blur')
    expect(blur.props.blurRadius).toBeGreaterThan(0)
    const round = StyleSheet.flatten(screen.getByTestId('photo-round').props.style)
    expect(round.width).toBe(Math.round(300 * 0.84))
    expect(round.borderRadius).toBe(round.width / 2)
    expect(screen.queryByTestId('photo-initial')).toBeNull()
  })

  it('photo page without an image (or when it fails to load): an initial, no blur', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    await fireEvent(screen.getByTestId('photo-page'), 'layout', layout)
    expect(screen.getByTestId('photo-initial')).toBeTruthy()
    expect(screen.getByText('W')).toBeTruthy()
    expect(screen.queryByTestId('photo-blur')).toBeNull()

    await renderWithProviders(<TokenCard card={{ ...base, imageUrl: 'https://img/broken.png' }} chart={[]} />)
    await fireEvent(screen.getByTestId('photo-page'), 'layout', layout)
    expect(screen.getByTestId('photo-blur')).toBeTruthy()
    await fireEvent(screen.getByTestId('photo-round'), 'error')
    expect(screen.queryByTestId('photo-blur')).toBeNull()
    expect(screen.getByTestId('photo-initial')).toBeTruthy()
  })

  it('pages photo → chart → flags → admirers with tap halves and a 4-segment bar', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getAllByTestId(/^pager-segment-/)).toHaveLength(4)
    expect(screen.getByTestId('pager-segment-0').props.accessibilityState).toEqual({ selected: true })
    await fireEvent.press(screen.getByLabelText('Previous photo'))
    expect(screen.getByTestId('pager-segment-0').props.accessibilityState).toEqual({ selected: true })
    await next()
    expect(screen.getByText('Price · 24h')).toBeTruthy()
    await next()
    expect(screen.getByText('Safety check')).toBeTruthy()
    for (let i = 0; i < 3; i++) await next()
    expect(screen.getByTestId('pager-segment-3').props.accessibilityState).toEqual({ selected: true })
    expect(screen.getByText('Admirers')).toBeTruthy()
  })

  it('chart page: price, change pill with a trend icon, RWA premium line', async () => {
    const card = {
      ...base,
      priceUsd: 0.0412,
      change24hPct: 12.4,
      deck: 'rwa' as const,
      rwa: { issuer: 'Ondo', referencePriceUsd: 100, premiumPct: 1.5 },
    }
    await renderWithProviders(<TokenCard card={card} chart={[]} />)
    await goTo(1)
    expect(screen.getByText('$0.0412')).toBeTruthy()
    expect(colorOf(screen.getByText('12.4%'))).toBe(colors.up)
    expect(screen.getByText('Issuer Ondo · 1.5% vs real asset')).toBeTruthy()
  })

  it('chart page: area sparkline with fill and end dot, high / low from the chart and compact volume', async () => {
    const chart = [
      { t: 1, c: 0.0431 },
      { t: 2, c: 0.0358 },
      { t: 3, c: 0.0412 },
    ]
    await renderWithProviders(
      <TokenCard card={{ ...base, priceUsd: 0.0412, change24hPct: -3.1, volume24hUsd: 1_834_567 }} chart={chart} />,
    )
    await goTo(1)
    expect(colorOf(screen.getByText('3.1%'))).toBe(colors.down)
    await fireEvent(screen.getByTestId('chart-fill'), 'layout', layout)
    const fill = screen.getByTestId('sparkline-fill')
    expect(fill.props.fillOpacity).toBeCloseTo(0.1)
    expect(screen.getByTestId('sparkline-dot')).toBeTruthy()
    for (const label of ['High', 'Low', 'Volume']) expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('$0.0431')).toBeTruthy()
    expect(screen.getByText('$0.0358')).toBeTruthy()
    expect(screen.getByText('$1.8M')).toBeTruthy()
  })

  it('chart page without points or volume: n/a tiles and no fill', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    await goTo(1)
    await fireEvent(screen.getByTestId('chart-fill'), 'layout', layout)
    expect(screen.queryByTestId('sparkline-fill')).toBeNull()
    expect(screen.getAllByText('n/a').length).toBeGreaterThanOrEqual(3)
  })

  it('safety check: six tiles with status icons, red values on fails, GT score out of 100', async () => {
    const card: TokenCardData = {
      ...base,
      gtScore: 92,
      top10Pct: 65,
      liquidityUsd: 2_400_000,
      holders: 10,
      mintAuthority: 'revoked',
      freezeAuthority: 'active',
      honeypot: 'unknown',
      flags: [
        { id: 'top10_concentration', tone: 'red', label: 'Top 10 wallets hold 65%' },
        { id: 'no_mint_authority', tone: 'green', label: 'No mint authority' },
      ],
    }
    await renderWithProviders(<TokenCard card={card} chart={[]} />)
    await goTo(2)
    for (const label of ['Mint authority', 'Freeze authority', 'Honeypot', 'Top 10 own', 'Liquidity', 'GT score'])
      expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByTestId('tile-mint-pass')).toBeTruthy()
    expect(screen.getByTestId('tile-freeze-fail')).toBeTruthy()
    expect(screen.getByTestId('tile-honeypot-na')).toBeTruthy()
    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.getByTestId('tile-top10-fail')).toBeTruthy()
    expect(colorOf(screen.getByText('65%'))).toBe(colors.down)
    expect(screen.getByText('$2.4M')).toBeTruthy()
    expect(screen.getByText(' / 100')).toBeTruthy()
    expect(screen.getByTestId('tile-gt-pass')).toBeTruthy()
  })

  it('safety check with nothing known: muted question tiles', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    await goTo(2)
    for (const id of ['mint', 'freeze', 'honeypot', 'top10', 'liquidity', 'gt'])
      expect(screen.getByTestId(`tile-${id}-na`)).toBeTruthy()
  })

  it('the GT score "i" opens the explainer sheet without paging; Got it closes it', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, gtScore: 55 }} chart={[]} />)
    await goTo(2)
    expect(screen.getByTestId('tile-gt-warn')).toBeTruthy()
    expect(screen.queryByTestId('gt-sheet')).toBeNull()
    await fireEvent.press(screen.getByLabelText('What is GT score?'))
    expect(screen.getByTestId('gt-sheet')).toBeTruthy()
    expect(screen.getByText(/0 to 100 trust score/)).toBeTruthy()
    for (const l of ['0 to 39 risky', '40 to 69 okay', '70+ solid']) expect(screen.getByText(l)).toBeTruthy()
    // Still on the safety page.
    expect(screen.getByTestId('pager-segment-2').props.accessibilityState).toEqual({ selected: true })
    await fireEvent.press(screen.getByText('Got it'))
    expect(screen.queryByTestId('gt-sheet')).toBeNull()
    expect(screen.getByTestId('pager-segment-2').props.accessibilityState).toEqual({ selected: true })
  })

  it('pages are touch-transparent so the tap halves still work under them', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getByTestId('photo-page').props.pointerEvents).toBe('none')
    await goTo(2)
    expect(screen.getByTestId('tile-mint').props.pointerEvents).toBe('none')
    expect(screen.getByTestId('tile-gt').props.pointerEvents).toBe('box-none')
    await next()
    expect(screen.getByTestId('pager-segment-3').props.accessibilityState).toEqual({ selected: true })
  })

  it('admirers: donut of the top 3, rest of the top 10 and everyone else; Top 10 strip red when flagged', async () => {
    m.holders.mockResolvedValue({
      holders: [
        { address: '7xKXabcdefghij9fQa', pct: 18.4, label: null },
        { address: '4mPqabcdefghijLw2c', pct: 9.2, label: null },
        { address: '9yA1abcdefghijKaqL', pct: 7, label: null },
        { address: '1111abcdefghij2222', pct: 3, label: null },
      ],
    })
    const card = {
      ...base,
      holders: 41_203,
      top10Pct: 65,
      flags: [{ id: 'top10_concentration' as const, tone: 'red' as const, label: 'Top 10 wallets own 65%' }],
    }
    await renderWithProviders(<TokenCard card={card} chart={[]} />)
    await goTo(3)
    expect(screen.getByText('41,203')).toBeTruthy()
    expect(screen.getByText('holders')).toBeTruthy()
    expect(screen.getByText('Top 10 own')).toBeTruthy()
    expect(colorOf(screen.getByText('65%'))).toBe(colors.down)
    await waitFor(() => expect(screen.getAllByTestId('admirer-row')).toHaveLength(3))
    expect(m.holders).toHaveBeenCalledWith('Mint1')
    expect(screen.getByText('7xKX…9fQa')).toBeTruthy()
    expect(screen.getByText('18%')).toBeTruthy()
    expect(screen.getByText('Everyone else')).toBeTruthy()
    expect(screen.getByText('35%')).toBeTruthy()
    expect(screen.queryByText('1111…2222')).toBeNull()
    for (const k of ['w0', 'w1', 'w2', 'rest', 'else']) expect(screen.getByTestId(`donut-${k}`)).toBeTruthy()
  })

  it('admirers without a holder list: count, Top 10 strip and a 2-slice donut', async () => {
    m.holders.mockRejectedValue(new Error('offline'))
    await renderWithProviders(<TokenCard card={{ ...base, holders: 1200, top10Pct: 30 }} chart={[]} />)
    await goTo(3)
    expect(screen.getByText('1,200')).toBeTruthy()
    expect(screen.getByText('30%')).toBeTruthy()
    expect(colorOf(screen.getByText('30%'))).toBe(colors.text)
    await waitFor(() => expect(m.holders).toHaveBeenCalled())
    expect(screen.queryAllByTestId('admirer-row')).toHaveLength(0)
    expect(screen.getByTestId('donut-top10')).toBeTruthy()
    expect(screen.getByTestId('donut-else')).toBeTruthy()
  })

  it('Verified seal only with no red flags and GT score ≥ 70', async () => {
    const ok = { ...base, gtScore: 80, flags: [green('Healthy holder spread')] }
    const r = await renderWithProviders(<TokenCard card={ok} chart={[]} />)
    expect(screen.getByLabelText('Verified: no red flags and GT Score 70+')).toBeTruthy()
    await r.rerender(<TokenCard card={{ ...ok, flags: [flag(1)] }} chart={[]} />)
    expect(screen.queryByLabelText('Verified: no red flags and GT Score 70+')).toBeNull()
  })

  it('tap on the name / meta line opens the profile; matched pill on the photo', async () => {
    const onOpen = vi.fn()
    await renderWithProviders(<TokenCard card={base} chart={[]} matched onOpen={onOpen} />)
    expect(screen.getByText('Matched')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Open WIF profile'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('no Matched pill otherwise; a Not tradable badge when a swap found no route', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.queryByText('Matched')).toBeNull()
    expect(screen.queryByText('Not tradable yet')).toBeNull()
    m.notTradable = true
    await renderWithProviders(<TokenCard card={{ ...base, mint: 'Mint2' }} chart={[]} />)
    expect(screen.getByText('Not tradable yet')).toBeTruthy()
  })
})
