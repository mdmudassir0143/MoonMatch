import type { MatchRow, Me } from '@moonmatch/shared'
import { screen, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { matches: vi.fn(), walletPnl: vi.fn(), leaderboard: vi.fn(), me: vi.fn() },
  params: {} as Record<string, string>,
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))
vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-router', () => ({
  router: { push: vi.fn() },
  useLocalSearchParams: () => m.params,
}))
vi.mock('react-native-view-shot', () => ({ captureRef: vi.fn() }))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }))
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: vi.fn(), sell: vi.fn() }) }))
vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }))

import Leaderboard from '../app/(tabs)/leaderboard'
import Matches from '../app/(tabs)/matches'
import Profile from '../app/(tabs)/profile'
import { useStore } from '../src/state/store'

const row = (o: Partial<MatchRow>): MatchRow => ({
  mint: 'M1',
  symbol: 'WIF',
  imageUrl: null,
  network: 'devnet',
  deck: 'fresh',
  kind: 'like',
  signature: 's',
  swipedAt: '2026-12-01T00:00:00Z',
  entryPriceUsd: 1,
  currentPriceUsd: 0.88,
  changePct: -12,
  usdAmount: 1,
  ...o,
})

describe('matches', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W' }, true)
  })

  it('in Practice the Sell button is tagged Mainnet only, and a negative change is red', async () => {
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('WIF')).toBeTruthy())
    expect(screen.getByText('Mainnet only')).toBeTruthy()
    expect(StyleSheet.flatten(screen.getByText('-12%').props.style).color).toBe('#FF3B5C')
    expect(m.api.walletPnl).not.toHaveBeenCalled()
  })

  it('shows the empty state', async () => {
    m.api.matches.mockResolvedValue({ matches: [] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('No matches yet — swipe right on something you like')).toBeTruthy())
  })
})

describe('profile', () => {
  it('asks for 5 picks when there are only 3', async () => {
    useStore.setState(
      {
        ...useStore.getInitialState(),
        network: 'devnet',
        wallet: 'Ab12cdefghijklmnopqrstuvwxyz9xYz',
        me: { dailyAllowance: 10, rightSwipesUsedToday: 4, verifiedSeeker: true, skrHolder: false } as Me,
      },
      true,
    )
    m.api.matches.mockResolvedValue({ matches: [row({ mint: 'A' }), row({ mint: 'B' }), row({ mint: 'C' })] })
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('Make 5 picks to join the leaderboard')).toBeTruthy())
    expect(screen.getByText('Swipes left today 6/10')).toBeTruthy()
    expect(screen.getByText('Verified Seeker ✓')).toBeTruthy()
  })
})

describe('CoinGecko attribution on data screens', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W' }, true)
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    m.api.leaderboard.mockResolvedValue({ rows: [] })
    m.api.me.mockReturnValue(new Promise(() => {}))
  })

  it('Matches shows the attribution as a list footer', async () => {
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('WIF')).toBeTruthy())
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('Profile shows the attribution', async () => {
    await renderWithProviders(<Profile />)
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('Leaderboard shows the attribution', async () => {
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalled())
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })
})
