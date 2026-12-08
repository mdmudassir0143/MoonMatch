import type { Flag, TokenCard as TokenCardData } from '@moonmatch/shared'
import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { screen } from '@testing-library/react-native'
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

describe('TokenCard', () => {
  it('renders n/a and a placeholder initial when every nullable field is null', async () => {
    await renderWithProviders(<TokenCard card={base} chart={[]} />)
    expect(screen.getByText('$WIF')).toBeTruthy()
    expect(screen.getByText('Age n/a')).toBeTruthy()
    expect(screen.getAllByText('n/a')).toHaveLength(2)
    expect(screen.getByText('n/a liq · n/a holders')).toBeTruthy()
    expect(screen.getByText('W')).toBeTruthy()
  })

  it('shows only the first 3 of 5 flags', async () => {
    await renderWithProviders(<TokenCard card={{ ...base, flags: [1, 2, 3, 4, 5].map(flag) }} chart={[]} />)
    expect(screen.getByText('Flag number 1')).toBeTruthy()
    expect(screen.getByText('Flag number 3')).toBeTruthy()
    expect(screen.queryByText('Flag number 4')).toBeNull()
    expect(screen.queryByText('Flag number 5')).toBeNull()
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
    expect(screen.getByText('Born 3h ago')).toBeTruthy()
    expect(screen.getByText('-12.34%')).toBeTruthy()
    expect(screen.getByText(/\$25K liq/)).toBeTruthy()
  })
})
