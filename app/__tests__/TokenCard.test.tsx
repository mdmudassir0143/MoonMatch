import type { Flag, TokenCard as TokenCardData } from '@moonmatch/shared'
import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { fireEvent, screen } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('../src/swap/caches', () => ({ useNotTradable: () => false }))
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native')
  return { LinearGradient: View }
})

import { TokenCard } from '../src/deck/TokenCard'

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

describe('TokenCard', () => {
  it('renders n/a and a placeholder initial when every nullable field is null', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getByText('WIF')).toBeTruthy()
    expect(screen.getByText('n/a · n/a admirers ·')).toBeTruthy()
    // 24h change and the liquidity chip
    expect(screen.getAllByText('n/a')).toHaveLength(2)
    expect(screen.getByText('W')).toBeTruthy()
  })

  it('shows at most 3 chips (best green, worst red, liquidity); the flags page lists every flag', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, flags: [1, 2, 3, 4, 5].map(flag) }} chart={[]} />)
    expect(screen.getByText('Flag number 1')).toBeTruthy()
    expect(screen.queryByText('Flag number 3')).toBeNull()
    expect(screen.queryByText('Flag number 4')).toBeNull()
    await fireEvent.press(screen.getByLabelText('Next photo'))
    await fireEvent.press(screen.getByLabelText('Next photo'))
    for (const i of [1, 2, 3, 4, 5]) expect(screen.getAllByText(`Flag number ${i}`).length).toBeGreaterThan(0)
  })

  it('pages logo → chart → flags → admirers with tap halves and a 4-segment bar', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, holders: 41_000, top10Pct: 65 }} chart={[]} />)
    expect(screen.getAllByTestId(/^pager-segment-/)).toHaveLength(4)
    expect(screen.getByTestId('pager-segment-0').props.accessibilityState).toEqual({ selected: true })
    await fireEvent.press(screen.getByLabelText('Previous photo'))
    expect(screen.getByTestId('pager-segment-0').props.accessibilityState).toEqual({ selected: true })
    for (let i = 0; i < 5; i++) await fireEvent.press(screen.getByLabelText('Next photo'))
    expect(screen.getByTestId('pager-segment-3').props.accessibilityState).toEqual({ selected: true })
    expect(screen.getByText('41K')).toBeTruthy()
    expect(screen.getByText('65%')).toBeTruthy()
  })

  it('shows the RWA premium line', async () => {
    const card = { ...base, deck: 'rwa' as const, rwa: { issuer: 'Ondo', referencePriceUsd: 100, premiumPct: 1.5 } }
    await renderWithProviders(<TokenCard card={card} chart={[]} />)
    expect(screen.getByText('Issuer Ondo · 1.5% vs real asset')).toBeTruthy()
  })

  it('shows the attribution text', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getByLabelText(ATTRIBUTION_TEXT)).toBeTruthy()
  })

  it('formats real values', async () => {
    const card = {
      ...base,
      priceUsd: 0.5,
      change24hPct: -12.34,
      liquidityUsd: 25_000,
      holders: 1200,
      poolCreatedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
    }
    await renderWithProviders(<TokenCard card={card} chart={[]} />)
    expect(screen.getByText('3h · 1.2K admirers ·')).toBeTruthy()
    expect(screen.getByText('-12.34%')).toBeTruthy()
    expect(screen.getByText('$25K')).toBeTruthy()
  })

  it('Verified seal only with no red flags and GT score ≥ 70', async () => {
    const ok = { ...base, gtScore: 80, flags: [green('Healthy holder spread')] }
    const r = await renderWithProviders(<TokenCard card={ok} chart={[]} />)
    expect(screen.getByLabelText('Verified: no red flags and GT Score 70+')).toBeTruthy()
    await r.rerender(<TokenCard card={{ ...ok, flags: [flag(1)] }} chart={[]} />)
    expect(screen.queryByLabelText('Verified: no red flags and GT Score 70+')).toBeNull()
  })

  it('marks an already matched token and opens the profile from the info button', async () => {
    const onInfo = vi.fn()
    await renderWithProviders(<TokenCard card={base} chart={[]} matched onInfo={onInfo} />)
    expect(screen.getByText('Matched')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Open WIF profile'))
    expect(onInfo).toHaveBeenCalled()
  })

  it('no Matched chip otherwise', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.queryByText('Matched')).toBeNull()
  })
})
