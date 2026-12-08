import type { LeaderRow, MatchRow, Me } from '@moonmatch/shared'
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native'
import { Alert, StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: {
    matches: vi.fn(),
    walletPnl: vi.fn(),
    leaderboard: vi.fn(),
    me: vi.fn(),
    putSettings: vi.fn(),
  },
  params: {} as Record<string, string>,
  push: vi.fn(),
  disconnect: vi.fn(),
  register: vi.fn(async () => null),
  toast: vi.fn(),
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
  router: { push: m.push },
  useLocalSearchParams: () => m.params,
}))
vi.mock('react-native-view-shot', () => ({ captureRef: vi.fn() }))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }))
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: vi.fn(), sell: vi.fn() }) }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/push/register', () => ({ registerForPush: m.register }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: null, disconnect: m.disconnect }),
}))

import Leaderboard from '../app/(tabs)/leaderboard'
import Matches from '../app/(tabs)/matches'
import Profile from '../app/(tabs)/profile'
import { useChatted } from '../src/matches/chattedStore'
import { useStore } from '../src/state/store'
import { colors } from '../src/theme'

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

const signedIn = (o: Record<string, unknown> = {}) =>
  useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W', ...o }, true)

const flat = (el: { props: Record<string, any> }) => StyleSheet.flatten(el.props.style)
const color = (el: { props: Record<string, any> }) => flat(el).color

describe('matches', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    signedIn()
    useChatted.setState({ wallet: 'W', mints: {} })
    m.api.walletPnl.mockResolvedValue([])
  })

  it('splits New matches (no chat yet) from Messages (chatted) with status lines', async () => {
    useChatted.setState({ wallet: 'W', mints: { M2: true, M3: true } })
    m.api.matches.mockResolvedValue({
      matches: [
        row({}),
        row({ mint: 'M2', symbol: 'BONK', swipedAt: '2026-12-02T00:00:00Z' }),
        row({ mint: 'M3', symbol: 'PIPMAS', currentPriceUsd: 0.59, swipedAt: '2026-12-03T00:00:00Z' }),
      ],
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByTestId('new-match-M1')).toBeTruthy())
    expect(screen.getByText('Matches')).toBeTruthy()
    expect(screen.getByText('New matches')).toBeTruthy()
    expect(screen.getByText('Messages')).toBeTruthy()
    expect(screen.queryByTestId('message-M1')).toBeNull()
    expect(screen.queryByTestId('new-match-M2')).toBeNull()
    expect(screen.getByTestId('message-M2')).toBeTruthy()
    expect(screen.getByText('Situationship · down 12% since you matched')).toBeTruthy()
    expect(screen.getByText('Ghosted you · −41%')).toBeTruthy()
    expect(screen.getByTestId('ghost-M3')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('message-M2'))
    expect(m.push).toHaveBeenCalledWith('/chat/M2')
    await fireEvent.press(screen.getByTestId('new-match-M1'))
    expect(m.push).toHaveBeenCalledWith('/token/M1')
  })

  it('a negative change is red; Practice has no sell button and no P&L header', async () => {
    useChatted.setState({ wallet: 'W', mints: { M1: true } })
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('WIF')).toBeTruthy())
    expect(color(screen.getByText('-12%'))).toBe('#FF3B5C')
    expect(screen.queryByLabelText('Break up with WIF')).toBeNull()
    expect(screen.getByLabelText('Share WIF')).toBeTruthy()
    expect(m.api.walletPnl).not.toHaveBeenCalled()
  })

  it('hints at saying hi when no match has been messaged yet', async () => {
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText("Say hi to a match — it'll show up here")).toBeTruthy())
  })

  it('shows the empty state', async () => {
    m.api.matches.mockResolvedValue({ matches: [] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('No matches yet — swipe right on something you like')).toBeTruthy())
  })

  it('a Ghosted deep link on mainnet highlights the match and opens the sell picker', async () => {
    m.params = { mint: 'M2', network: 'mainnet' }
    useChatted.setState({ wallet: 'W', mints: { M2: true } })
    m.api.matches.mockResolvedValue({
      matches: [row({ network: 'mainnet' }), row({ mint: 'M2', symbol: 'BONK', network: 'mainnet' })],
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('Break up with BONK: sell how much?')).toBeTruthy())
    expect(m.api.matches).toHaveBeenCalledWith('mainnet')
    expect(m.api.walletPnl).toHaveBeenCalled()
    expect(flat(screen.getByTestId('message-M2')).borderColor).toBe(colors.brand)
    expect(flat(screen.getByTestId('new-match-M1')).borderColor).not.toBe(colors.brand)
  })

  it('a deep link to a match not yet messaged also opens the sell picker', async () => {
    m.params = { mint: 'M1', network: 'mainnet' }
    m.api.matches.mockResolvedValue({ matches: [row({ network: 'mainnet' })] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('Break up with WIF: sell how much?')).toBeTruthy())
  })
})

const leader = (o: Partial<LeaderRow>): LeaderRow => ({
  wallet: 'A1b2c3d4e5f6g7h8',
  score: 142,
  hitRate: 68,
  picks: 31,
  verifiedSeeker: true,
  skrHolder: false,
  ...o,
})

describe('Hall of Flames', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signedIn()
    m.api.matches.mockResolvedValue({ matches: [] })
  })

  it('renders ranks, hit rate and dates; top 3 ranks in the warn colour', async () => {
    m.api.leaderboard.mockResolvedValue({
      rows: [leader({}), leader({ wallet: 'B2', score: -5, hitRate: 20, picks: 6, verifiedSeeker: false })],
    })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByText('68% hit · 31 dates')).toBeTruthy())
    expect(screen.getByText('Hall of Flames')).toBeTruthy()
    expect(color(screen.getByText('+142%'))).toBe(colors.up)
    expect(color(screen.getByText('-5%'))).toBe(colors.down)
    expect(color(screen.getByText('1'))).toBe(colors.warn)
    expect(screen.getByTestId('seal-A1b2c3d4e5f6g7h8')).toBeTruthy()
    expect(m.api.leaderboard).toHaveBeenCalledWith('devnet', undefined)
    await fireEvent.press(screen.getByLabelText('AI'))
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalledWith('devnet', 'ai'))
    await fireEvent.press(screen.getByLabelText('Real'))
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalledWith('mainnet', 'ai'))
  })

  it('highlights the own row in place when it is visible (no pin)', async () => {
    m.api.leaderboard.mockResolvedValue({ rows: [leader({}), leader({ wallet: 'W', score: 1 })] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('flames-row-W')).toBeTruthy())
    expect(flat(screen.getByTestId('flames-row-W')).borderColor).toBe(colors.brand)
    expect(screen.queryByTestId('pinned-own-row')).toBeNull()
  })

  it('pins the own row at the bottom when the user is not on the visible board', async () => {
    m.api.leaderboard.mockResolvedValue({ rows: [leader({})] })
    m.api.matches.mockResolvedValue({
      matches: ['a', 'b', 'c', 'd', 'e'].map((mint) => row({ mint, currentPriceUsd: 1.1 })),
    })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('pinned-own-row')).toBeTruthy())
    expect(screen.getByText('You')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('100% hit · 5 dates')).toBeTruthy())
  })

  it('pins a ranked own row that is far down the list', async () => {
    const rows = Array.from({ length: 40 }, (_, i) => leader({ wallet: i === 30 ? 'W' : `X${i}` }))
    m.api.leaderboard.mockResolvedValue({ rows })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('pinned-own-row')).toBeTruthy())
    expect(within(screen.getByTestId('pinned-own-row')).getByText('31')).toBeTruthy()
  })

  it('shows the empty state', async () => {
    m.api.leaderboard.mockResolvedValue({ rows: [] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByText('No Tastemakers yet — make 5 picks to get on the board')).toBeTruthy())
    expect(screen.queryByTestId('pinned-own-row')).toBeNull()
  })
})

const ME = {
  wallet: 'Ab12cdefghijklmnopqrstuvwxyz9xYz',
  dailyAllowance: 10,
  rightSwipesUsedToday: 4,
  verifiedSeeker: true,
  skrHolder: true,
  alertsEnabled: false,
  spend: { presetsUsd: [1, 5, 10], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
} as Me

describe('You tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signedIn({ wallet: ME.wallet, me: ME })
    m.api.matches.mockResolvedValue({ matches: [row({ mint: 'A' }), row({ mint: 'B' }), row({ mint: 'C' })] })
    m.api.putSettings.mockResolvedValue({ ok: true })
    m.api.me.mockReturnValue(new Promise(() => {}))
    m.disconnect.mockResolvedValue(undefined)
  })

  it('shows badges, Taste score / hit rate / likes left and the Hall of Flames hint', async () => {
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('Make 5 picks to join the Hall of Flames')).toBeTruthy())
    expect(screen.getByText('Ab12…9xYz')).toBeTruthy()
    expect(screen.getByText('Seeker')).toBeTruthy()
    expect(screen.getByText('SKR holder')).toBeTruthy()
    expect(screen.getByText('Taste score')).toBeTruthy()
    expect(screen.getByText('-12%')).toBeTruthy()
    expect(screen.getByText('Hit rate')).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
    expect(screen.getByText('Likes left')).toBeTruthy()
    expect(screen.getByText('6')).toBeTruthy()
  })

  it('Mode switch to Real asks for the one-time acknowledgement', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {})
    await renderWithProviders(<Profile />)
    await fireEvent.press(screen.getByText('Real · mainnet'))
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls[0][0]).toBe('Switch to Real mode?')
    expect(useStore.getState().network).toBe('devnet')
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]
    buttons.find((b) => b.text === 'Continue')?.onPress?.()
    expect(useStore.getState().network).toBe('mainnet')
    expect(useStore.getState().realAcknowledged).toBe(true)
    await fireEvent.press(screen.getByText('Practice · devnet'))
    await fireEvent.press(screen.getByText('Real · mainnet'))
    expect(alert).toHaveBeenCalledTimes(1)
    expect(useStore.getState().network).toBe('mainnet')
    alert.mockRestore()
  })

  it('Ghosted alerts toggle saves and forces push registration on enable', async () => {
    await renderWithProviders(<Profile />)
    await fireEvent(screen.getByTestId('alerts-toggle'), 'valueChange', true)
    await waitFor(() => expect(m.api.putSettings).toHaveBeenCalledWith({ alertsEnabled: true }))
    expect(m.register).toHaveBeenCalledWith({ force: true })
    await waitFor(() => expect(useStore.getState().me?.alertsEnabled).toBe(true))
  })

  it('a failed alerts save reverts the toggle', async () => {
    m.api.putSettings.mockRejectedValueOnce(new Error('down'))
    await renderWithProviders(<Profile />)
    await fireEvent(screen.getByTestId('alerts-toggle'), 'valueChange', true)
    await waitFor(() => expect(m.toast).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByTestId('alerts-toggle').props.on).toBe(false))
    expect(useStore.getState().me?.alertsEnabled).toBe(false)
  })

  it('Filters opens the dealbreakers sheet; Spending limits opens settings', async () => {
    await renderWithProviders(<Profile />)
    await fireEvent.press(screen.getByText('Filters & dealbreakers'))
    expect(screen.getByText('Dealbreakers — never show me tokens that…')).toBeTruthy()
    await fireEvent.press(screen.getByText('Spending limits'))
    expect(m.push).toHaveBeenCalledWith('/settings')
  })

  it('Disconnect disconnects the wallet, then logs out', async () => {
    await renderWithProviders(<Profile />)
    await fireEvent.press(screen.getByText('Disconnect'))
    await vi.waitFor(() => expect(useStore.getState().jwt).toBeNull())
    expect(m.disconnect).toHaveBeenCalled()
  })
})

describe('CoinGecko attribution on data screens', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    signedIn()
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
