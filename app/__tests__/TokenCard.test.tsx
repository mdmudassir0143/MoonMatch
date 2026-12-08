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
import { colors } from '../src/theme'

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
    expect(screen.getByText('Flags')).toBeTruthy()
    for (let i = 0; i < 3; i++) await next()
    expect(screen.getByTestId('pager-segment-3').props.accessibilityState).toEqual({ selected: true })
    expect(screen.getByText('Admirers')).toBeTruthy()
  })

  it('chart page: price, 24h change and the RWA premium line', async () => {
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
    expect(screen.getAllByText('+12.4%').length).toBe(2)
    expect(screen.getByText('Issuer Ondo · 1.5% vs real asset')).toBeTruthy()
  })

  it('flags page: red first, then green, at most 5 rows then "+N more"', async () => {
    const flags: Flag[] = [
      green('Healthy holder spread'),
      { id: 'low_liquidity', tone: 'red', label: 'Low liquidity' },
      { id: 'gt_score_high', tone: 'green', label: 'GT Score 92' },
      { id: 'honeypot', tone: 'red', label: 'Possible honeypot' },
      { id: 'no_mint_authority', tone: 'green', label: 'No mint authority' },
      { id: 'dev_holding', tone: 'red', label: 'Dev holds a lot' },
      { id: 'bonding_curve', tone: 'info', label: 'On a bonding curve' },
    ]
    await renderWithProviders(<TokenCard card={{ ...base, flags }} chart={[]} />)
    await goTo(2)
    const order = ['Possible honeypot', 'Dev holds a lot', 'Low liquidity', 'GT Score 92', 'No mint authority']
    for (const label of order) expect(screen.getByText(label)).toBeTruthy()
    expect(screen.queryByText('Healthy holder spread')).toBeNull()
    expect(screen.queryByText('On a bonding curve')).toBeNull()
    expect(screen.getByText('+2 more')).toBeTruthy()
  })

  it('flags page with no flags', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, flags: [flag(1)] }} chart={[]} />)
    await goTo(2)
    expect(screen.getByText('Flag number 1')).toBeTruthy()
    expect(screen.queryByText(/more$/)).toBeNull()
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    await goTo(2)
    expect(screen.getByText('No flags yet')).toBeTruthy()
  })

  it('admirers page: holder count, top 10 share (red when flagged) and the top 3 wallets', async () => {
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
    expect(colorOf(screen.getByText('65%'))).toBe(colors.down)
    await waitFor(() => expect(screen.getAllByTestId('admirer-row')).toHaveLength(3))
    expect(m.holders).toHaveBeenCalledWith('Mint1')
    expect(screen.getByText('7xKX…9fQa')).toBeTruthy()
    expect(screen.getByText('18%')).toBeTruthy()
    expect(screen.queryByText('1111…2222')).toBeNull()
  })

  it('admirers page without a holder list: count and top 10 only', async () => {
    m.holders.mockRejectedValue(new Error('offline'))
    await renderWithProviders(<TokenCard card={{ ...base, holders: 1200, top10Pct: 30 }} chart={[]} />)
    await goTo(3)
    expect(screen.getByText('1,200')).toBeTruthy()
    expect(screen.getByText('30%')).toBeTruthy()
    expect(colorOf(screen.getByText('30%'))).toBe(colors.text)
    await waitFor(() => expect(m.holders).toHaveBeenCalled())
    expect(screen.queryAllByTestId('admirer-row')).toHaveLength(0)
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
