import type { TokenCard } from '@moonmatch/shared'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { picks: vi.fn(), trending: vi.fn() },
  push: vi.fn(),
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
vi.mock('expo-router', () => ({ router: { push: m.push } }))

import Picks from '../app/(tabs)/picks'
import { getCachedCard } from '../src/deck/cardCache'
import { useStore } from '../src/state/store'

const card = (i: number, o: Partial<TokenCard> = {}): TokenCard => ({
  mint: `P${i}`,
  poolAddress: 'pool',
  deck: 'fresh',
  symbol: `SYM${i}`,
  name: `Token ${i}`,
  imageUrl: null,
  priceUsd: null,
  change24hPct: null,
  liquidityUsd: null,
  holders: null,
  top10Pct: null,
  poolCreatedAt: null,
  gtScore: 80,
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
  ...o,
})

const SIX = [
  card(0),
  card(1, { gtScore: 55 }),
  card(2, { gtScore: null }),
  card(3, { gtScore: 90, flags: [{ id: 'mint_authority', tone: 'red', label: 'Can mint' }] }),
  card(4),
  card(5),
]

describe('Top Picks tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W' }, true)
    m.api.picks.mockResolvedValue({ picks: SIX, refreshesAt: Date.now() + 14 * 3_600_000 - 60_000 })
    m.api.trending.mockResolvedValue({ rows: [{ mint: 'T1', symbol: 'CLAUDIA', imageUrl: null, likes24h: 128 }] })
  })

  it('renders the 6 picks with their one-liners and the Trending crushes list', async () => {
    await renderWithProviders(<Picks />)
    await waitFor(() => expect(screen.getByText('SYM5')).toBeTruthy())
    expect(screen.getByText('Top Picks')).toBeTruthy()
    expect(screen.getByText("Today's 6 best-looking dates · refreshes in 14h")).toBeTruthy()
    for (let i = 0; i < 6; i++) expect(screen.getByTestId(`pick-P${i}`)).toBeTruthy()
    expect(screen.getAllByText('Verified')).toHaveLength(3)
    expect(screen.getByText('GT 55')).toBeTruthy()
    expect(screen.getByText('n/a')).toBeTruthy()
    expect(screen.getByText('GT 90')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('CLAUDIA')).toBeTruthy())
    expect(screen.getByText('Trending crushes')).toBeTruthy()
    expect(screen.getByText('128 admirers today')).toBeTruthy()
    expect(m.api.trending).toHaveBeenCalledWith('devnet')
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('tapping a pick caches the card and opens its profile; a crush opens its profile', async () => {
    await renderWithProviders(<Picks />)
    await waitFor(() => expect(screen.getByTestId('pick-P1')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('pick-P1'))
    expect(getCachedCard('P1')?.symbol).toBe('SYM1')
    expect(m.push).toHaveBeenCalledWith('/token/P1')
    await waitFor(() => expect(screen.getByText('CLAUDIA')).toBeTruthy())
    await fireEvent.press(screen.getByText('CLAUDIA'))
    expect(m.push).toHaveBeenCalledWith('/token/T1')
  })

  it('shows empty states', async () => {
    m.api.picks.mockResolvedValue({ picks: [], refreshesAt: Date.now() + 3_600_000 })
    m.api.trending.mockResolvedValue({ rows: [] })
    await renderWithProviders(<Picks />)
    await waitFor(() => expect(screen.getByText('No picks yet. Check back soon')).toBeTruthy())
    await waitFor(() => expect(screen.getByText('No crushes yet today')).toBeTruthy())
  })

  it('shows an error with retry', async () => {
    m.api.picks.mockRejectedValueOnce(new Error('down'))
    m.api.trending.mockRejectedValueOnce(new Error('down'))
    await renderWithProviders(<Picks />)
    await waitFor(() => expect(screen.getByText("Couldn't load Top Picks")).toBeTruthy())
    await waitFor(() => expect(screen.getByText("Couldn't load Trending crushes")).toBeTruthy())
    await fireEvent.press(screen.getByLabelText('Retry Top Picks'))
    await waitFor(() => expect(screen.getByText('SYM0')).toBeTruthy())
    expect(m.api.picks).toHaveBeenCalledTimes(2)
    await fireEvent.press(screen.getByLabelText('Retry Trending crushes'))
    await waitFor(() => expect(screen.getByText('CLAUDIA')).toBeTruthy())
  })
})
