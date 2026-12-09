import type { ExRow, LeaderRow, MatchRow, Me } from '@moonmatch/shared'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: {
    matches: vi.fn(),
    walletPnl: vi.fn(),
    leaderboard: vi.fn(),
    me: vi.fn(),
    putSettings: vi.fn(),
    walletDates: vi.fn(),
    bankroll: vi.fn(),
  },
  params: {} as Record<string, string>,
  focused: true,
  push: vi.fn(),
  sell: vi.fn(),
  disconnect: vi.fn(),
  register: vi.fn(async () => null),
  toast: vi.fn(),
  copyAddress: vi.fn(),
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
  useIsFocused: () => m.focused,
}))
vi.mock('react-native-view-shot', () => ({ captureRef: vi.fn() }))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }))
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: vi.fn(), sell: m.sell }) }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/components/clipboard', () => ({ copyAddress: m.copyAddress }))
vi.mock('../src/push/register', () => ({ registerForPush: m.register }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: null, disconnect: m.disconnect }),
}))

import Leaderboard from '../app/(tabs)/leaderboard'
import Matches from '../app/(tabs)/matches'
import Profile from '../app/(tabs)/profile'
import { resetBankroll } from '../src/dates/bankrollStore'
import { useSwipeProgress } from '../src/deck/swipeProgress'
import { useChatted } from '../src/matches/chattedStore'
import { resetMatches, useMatches } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'
import { palettes } from '../src/theme'

// The test phone reports a light colour scheme and the theme preference defaults to System.
const colors = palettes.light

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

const signedIn = (o: Record<string, unknown> = {}) => {
  resetMatches()
  useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W', ...o }, true)
}

// Screens read global stores: unmount every tree so an earlier test's screen cannot react to a later one.
afterEach(async () => {
  await cleanup()
})

const flat = (el: { props: Record<string, any> }) => StyleSheet.flatten(el.props.style)
const color = (el: { props: Record<string, any> }) => flat(el).color

describe('matches', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    m.focused = true
    signedIn()
    useChatted.setState({ wallet: 'W', mints: {} })
    m.api.walletPnl.mockResolvedValue([])
  })

  const ex = (o: Partial<ExRow>): ExRow => ({
    mint: 'X1',
    symbol: 'BONK',
    imageUrl: null,
    tier: 'dinner',
    investedUsd: 25,
    realizedPnlUsd: 6.2,
    realizedPnlPct: 24.8,
    closedAt: new Date(Date.now() - 3 * 86_400_000 - 60_000).toISOString(),
    reason: 'breakup',
    ...o,
  })

  it('lists Exes after Dating: reason line, realized P&L in up / down colour or n/a; a tap opens the profile', async () => {
    m.api.matches.mockResolvedValue({
      matches: [row({})],
      exes: [
        ex({}),
        ex({ mint: 'X2', symbol: 'PIPMAS', reason: 'reset', realizedPnlUsd: null, realizedPnlPct: null }),
        ex({ mint: 'X3', symbol: 'WEN', realizedPnlUsd: -1.5, realizedPnlPct: -6 }),
      ],
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('Exes')).toBeTruthy())
    const x1 = within(screen.getByTestId('ex-X1'))
    expect(x1.getByText('BONK')).toBeTruthy()
    expect(x1.getByText('Broke up \u00b7 3 days ago')).toBeTruthy()
    expect(color(x1.getByText('+$6.20'))).toBe(colors.up)
    const x2 = within(screen.getByTestId('ex-X2'))
    expect(x2.getByText('Closed by reset')).toBeTruthy()
    expect(color(x2.getByText('n/a'))).toBe(colors.muted)
    const x3 = within(screen.getByTestId('ex-X3'))
    expect(color(x3.getByText('-$1.50'))).toBe(colors.down)
    expect(screen.getByLabelText('Open BONK profile')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('ex-X2'))
    expect(m.push).toHaveBeenCalledWith('/token/X2?network=devnet')
  })

  it('Commit exes read "Sold"; the Exes section shows even with no current matches', async () => {
    signedIn({ network: 'mainnet' })
    m.api.matches.mockResolvedValue({
      matches: [],
      exes: [ex({ reason: 'sold', closedAt: new Date(Date.now() - 2 * 86_400_000 - 60_000).toISOString() })],
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('Sold \u00b7 2 days ago')).toBeTruthy())
    expect(screen.getByText('Exes')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('ex-X1'))
    expect(m.push).toHaveBeenCalledWith('/token/X1?network=mainnet')
  })

  it('splits New matches (no chat yet) from Dating (chatted) with status lines', async () => {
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
    expect(screen.getByText('Dating')).toBeTruthy()
    expect(screen.queryByText('Messages')).toBeNull()
    expect(screen.queryByText('Exes')).toBeNull()
    expect(screen.queryByTestId('message-M1')).toBeNull()
    expect(screen.queryByTestId('new-match-M2')).toBeNull()
    expect(screen.getByTestId('message-M2')).toBeTruthy()
    expect(screen.getByText('Situationship · \u221212.0%')).toBeTruthy()
    expect(screen.getByText('Ghosted you · \u221241.0%')).toBeTruthy()
    expect(screen.getByTestId('ghost-M3')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('message-M2'))
    expect(m.push).toHaveBeenCalledWith('/chat/M2?network=devnet')
    await fireEvent.press(screen.getByTestId('new-match-M1'))
    expect(m.push).toHaveBeenCalledWith('/token/M1?network=devnet')
  })

  it('a negative change is red; Practice has no sell button and no P&L header', async () => {
    useChatted.setState({ wallet: 'W', mints: { M1: true } })
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('WIF')).toBeTruthy())
    // One since-match figure per row: the status line (red for a Situationship), no right-hand %.
    expect(color(screen.getByText('Situationship · \u221212.0%'))).toBe(colors.down)
    expect(screen.queryByText('\u221212.0%')).toBeNull()
    expect(screen.queryByLabelText('Break up with WIF')).toBeNull()
    expect(screen.getByLabelText('Share WIF')).toBeTruthy()
    expect(m.api.walletPnl).not.toHaveBeenCalled()
  })

  it('hints at saying hi when no match has been messaged yet', async () => {
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText("Say hi to a match. It'll show up here")).toBeTruthy())
  })

  it('shows the empty state', async () => {
    m.api.matches.mockResolvedValue({ matches: [] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByText('No matches yet. Swipe right on something you like')).toBeTruthy())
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
    // The header no longer reads the whole wallet's P&L from CoinGecko; it sums Moonmatch dates only.
    expect(m.api.walletPnl).not.toHaveBeenCalled()
    expect(flat(screen.getByTestId('message-M2')).borderColor).toBe(colors.brand)
    expect(flat(screen.getByTestId('new-match-M1')).borderColor).not.toBe(colors.brand)
    // The link's mode travels with the row, so profile / chat open read-only in the other mode.
    await fireEvent.press(screen.getByText('Cancel'))
    await fireEvent.press(screen.getByTestId('message-M2'))
    expect(m.push).toHaveBeenCalledWith('/chat/M2?network=mainnet')
    await fireEvent.press(screen.getByTestId('new-match-M1'))
    expect(m.push).toHaveBeenCalledWith('/token/M1?network=mainnet')
  })

  it('renders from the matches store: an unmatch / sold match disappears, a new match appears', async () => {
    useChatted.setState({ wallet: 'W', mints: { M1: true } })
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByTestId('message-M1')).toBeTruthy())
    // Practice break-up on the profile (or a 100% sell) removes it from the store.
    await act(async () => useMatches.getState().remove('M1'))
    expect(screen.queryByTestId('message-M1')).toBeNull()
    expect(screen.getByText('No matches yet. Swipe right on something you like')).toBeTruthy()
    // A new match recorded on the deck (celebrateMatch -> add) shows up without a refetch.
    await act(async () => useMatches.getState().add({ ...row({ mint: 'M9', symbol: 'NEW' }), isSuper: false }))
    expect(screen.getByTestId('new-match-M9')).toBeTruthy()
  })

  it('reloads the store on every tab focus (the tab stays mounted)', async () => {
    m.focused = false
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    const view = await renderWithProviders(<Matches />)
    expect(m.api.matches).not.toHaveBeenCalled()
    m.focused = true
    await view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <Matches />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('new-match-M1')).toBeTruthy())
    expect(m.api.matches).toHaveBeenCalledTimes(1)
    // Broken up elsewhere while the tab was in the background: the next focus drops it.
    m.focused = false
    await view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <Matches />
      </QueryClientProvider>,
    )
    m.api.matches.mockResolvedValue({ matches: [] })
    m.focused = true
    await view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <Matches />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(screen.queryByTestId('new-match-M1')).toBeNull())
    expect(m.api.matches).toHaveBeenCalledTimes(2)
  })

  it('pull-to-refresh reloads the store', async () => {
    m.api.matches.mockResolvedValue({ matches: [row({})] })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByTestId('new-match-M1')).toBeTruthy())
    m.api.matches.mockResolvedValue({ matches: [row({}), row({ mint: 'M2', symbol: 'BONK' })] })
    await act(async () => {
      await fireEvent(screen.getByTestId('matches-list'), 'refresh')
    })
    await waitFor(() => expect(screen.getByTestId('new-match-M2')).toBeTruthy())
    expect(m.api.matches).toHaveBeenCalledTimes(2)
  })

  it('Real: the P&L header sums Moonmatch dates only, not the whole wallet', async () => {
    signedIn({ network: 'mainnet' })
    m.api.matches.mockResolvedValue({
      matches: [row({ network: 'mainnet', investedUsd: 1, qty: 10, currentPriceUsd: 0.12 })],
      exes: [
        {
          mint: 'X',
          symbol: 'X',
          imageUrl: null,
          tier: 'coffee',
          investedUsd: 1,
          realizedPnlUsd: 0.5,
          realizedPnlPct: 50,
          closedAt: '2026-12-09T00:00:00Z',
          reason: 'sold',
        },
      ],
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByTestId('pnl-header')).toBeTruthy())
    expect(screen.getByText('$0.20')).toBeTruthy()
    expect(screen.getByText('$0.50')).toBeTruthy()
    expect(m.api.walletPnl).not.toHaveBeenCalled()
  })

  it('Break up on the Matches tab sells; a 100% sell removes the row, a partial keeps it', async () => {
    signedIn({ network: 'mainnet' })
    useChatted.setState({ wallet: 'W', mints: { M1: true, M2: true } })
    m.api.matches.mockResolvedValue({
      matches: [row({ network: 'mainnet' }), row({ mint: 'M2', symbol: 'BONK', network: 'mainnet' })],
    })
    // The real useSwap.sell removes the match from the store on a successful 100% sell.
    m.sell.mockImplementation(async (mint: string, pct: number) => {
      if (pct === 100) useMatches.getState().remove(mint)
      return true
    })
    await renderWithProviders(<Matches />)
    await waitFor(() => expect(screen.getByTestId('message-M2')).toBeTruthy())

    await fireEvent.press(screen.getByLabelText('Break up with BONK'))
    await fireEvent.press(screen.getByText('50%'))
    expect(m.sell).toHaveBeenCalledWith('M2', 50, 'BONK')
    await waitFor(() => expect(screen.getByTestId('message-M2')).toBeTruthy())

    await fireEvent.press(screen.getByLabelText('Break up with BONK'))
    await fireEvent.press(screen.getByText('100%'))
    expect(m.sell).toHaveBeenCalledWith('M2', 100, 'BONK')
    await waitFor(() => expect(screen.queryByTestId('message-M2')).toBeNull())
    expect(screen.getByTestId('message-M1')).toBeTruthy()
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
    m.focused = true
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
    // No separate Practice / Real selector: the board follows the app's mode, live.
    expect(screen.queryByLabelText('Real')).toBeNull()
    await act(async () => useStore.getState().setNetwork('mainnet'))
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalledWith('mainnet', 'ai'))
    await act(async () => useStore.getState().setNetwork('devnet'))
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenLastCalledWith('devnet', 'ai'))
  })

  it('shows the Real board when the app starts in Real', async () => {
    signedIn({ network: 'mainnet' })
    m.api.leaderboard.mockResolvedValue({ rows: [leader({})] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalledWith('mainnet', undefined))
    expect(m.api.leaderboard).not.toHaveBeenCalledWith('devnet', undefined)
  })

  it('labels the Practice score Bankroll % for all decks, Return for one deck; Real has no label', async () => {
    m.api.leaderboard.mockResolvedValue({ rows: [leader({})] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('score-label')).toBeTruthy())
    expect(screen.getByText('Date fund %')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('AI'))
    await waitFor(() => expect(screen.getByText('Return')).toBeTruthy())
    await act(async () => useStore.getState().setNetwork('mainnet'))
    await waitFor(() => expect(screen.queryByTestId('score-label')).toBeNull())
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

  it('shows the empty state, with the own row pinned so the join hint shows', async () => {
    m.api.leaderboard.mockResolvedValue({ rows: [] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByText('No Tastemakers yet. Make 5 picks to get on the board')).toBeTruthy())
    expect(screen.getByTestId('pinned-own-row')).toBeTruthy()
    expect(within(screen.getByTestId('pinned-own-row')).getByText('Make 5 picks to get on the board')).toBeTruthy()
  })
})

describe('Hall of Flames dates sheet', () => {
  const date = (o: Record<string, unknown> = {}) => ({
    mint: 'DM1',
    symbol: 'BONK',
    imageUrl: null,
    kind: 'like',
    swipedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    entryPriceUsd: 1,
    currentPriceUsd: 1.5,
    changePct: 50,
    ...o,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    m.focused = true
    signedIn()
    m.api.matches.mockResolvedValue({ matches: [] })
    m.api.leaderboard.mockResolvedValue({ rows: [leader({})] })
  })

  const open = async () => {
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('flames-row-A1b2c3d4e5f6g7h8')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('flames-row-A1b2c3d4e5f6g7h8'))
  }

  it('tapping a row opens the sheet with the short address, stats and the dates for the hall network', async () => {
    m.api.walletDates.mockResolvedValue({
      wallet: 'A1b2c3d4e5f6g7h8',
      dates: [
        date(),
        date({ mint: 'DM2', symbol: 'WIF', kind: 'super', changePct: -12.34 }),
        date({ mint: 'DM3', symbol: 'POPCAT', changePct: null }),
      ],
    })
    await open()
    const sheet = await waitFor(() => screen.getByTestId('dates-sheet'))
    expect(within(sheet).getByText('A1b2…g7h8')).toBeTruthy()
    expect(within(sheet).getByText('68% hit · 31 dates · +142%')).toBeTruthy()
    expect(m.api.walletDates).toHaveBeenCalledWith('A1b2c3d4e5f6g7h8', 'devnet')
    await waitFor(() => expect(within(sheet).getByText('BONK')).toBeTruthy())
    expect(within(sheet).getAllByText('matched 3h ago')).toHaveLength(3)
    expect(color(within(sheet).getByText('50.0%'))).toBe(colors.up)
    expect(color(within(sheet).getByText('12.3%'))).toBe(colors.down)
    expect(within(sheet).getByText('n/a')).toBeTruthy()
    expect(within(sheet).getByTestId('crush-DM2')).toBeTruthy()
    expect(within(sheet).queryByTestId('crush-DM1')).toBeNull()

    await fireEvent.press(within(sheet).getByText('WIF'))
    expect(m.push).toHaveBeenCalledWith('/token/DM2?network=devnet')
  })

  it('uses the Real network when the hall is on Real, and copies the full address', async () => {
    m.api.walletDates.mockResolvedValue({ wallet: 'A1b2c3d4e5f6g7h8', dates: [] })
    await renderWithProviders(<Leaderboard />)
    await waitFor(() => expect(screen.getByTestId('flames-row-A1b2c3d4e5f6g7h8')).toBeTruthy())
    await act(async () => useStore.getState().setNetwork('mainnet'))
    await waitFor(() => expect(m.api.leaderboard).toHaveBeenCalledWith('mainnet', undefined))
    await fireEvent.press(await waitFor(() => screen.getByTestId('flames-row-A1b2c3d4e5f6g7h8')))
    await waitFor(() => expect(m.api.walletDates).toHaveBeenCalledWith('A1b2c3d4e5f6g7h8', 'mainnet'))
    await waitFor(() => expect(screen.getByText('No dates yet')).toBeTruthy())
    await fireEvent.press(screen.getByLabelText('Copy address'))
    expect(m.copyAddress).toHaveBeenCalledWith('A1b2c3d4e5f6g7h8')
  })

  it('shows a loading skeleton, then an error with retry', async () => {
    let reject: (e: Error) => void = () => {}
    m.api.walletDates.mockReturnValueOnce(new Promise((_, r) => (reject = r)))
    await open()
    expect(await waitFor(() => screen.getByTestId('dates-skeleton'))).toBeTruthy()
    m.api.walletDates.mockResolvedValue({ wallet: 'A1b2c3d4e5f6g7h8', dates: [date()] })
    await act(async () => reject(new Error('down')))
    await waitFor(() => expect(screen.getByText("Couldn't load dates")).toBeTruthy())
    await fireEvent.press(screen.getByLabelText('Retry dates'))
    await waitFor(() => expect(screen.getByText('BONK')).toBeTruthy())
  })

  it('closes from the close button', async () => {
    m.api.walletDates.mockResolvedValue({ wallet: 'A1b2c3d4e5f6g7h8', dates: [] })
    await open()
    await waitFor(() => expect(screen.getByTestId('dates-sheet')).toBeTruthy())
    await fireEvent.press(screen.getByLabelText('Close dates'))
    expect(screen.queryByTestId('dates-sheet')).toBeNull()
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

describe('Me tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.focused = true
    signedIn({ wallet: ME.wallet, me: ME })
    resetBankroll()
    m.api.matches.mockResolvedValue({ matches: [row({ mint: 'A' }), row({ mint: 'B' }), row({ mint: 'C' })] })
    m.api.leaderboard.mockResolvedValue({ rows: [] })
    m.api.me.mockReturnValue(new Promise(() => {}))
    m.api.bankroll.mockReturnValue(new Promise(() => {}))
  })

  it('header: wallet initials, short address with copy, badges, gear opens Settings', async () => {
    await renderWithProviders(<Profile />)
    expect(screen.getByText('Me')).toBeTruthy()
    expect(screen.getByText('AB')).toBeTruthy()
    expect(screen.getByText('Ab12…9xYz')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Copy wallet address'))
    expect(m.copyAddress).toHaveBeenCalledWith(ME.wallet)
    expect(screen.getByText('Verified Seeker')).toBeTruthy()
    expect(screen.getByText('SKR holder')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Open settings'))
    expect(m.push).toHaveBeenCalledWith('/settings')
  })

  it('Taste card: score, dates, hit rate and the Hall of Flames hint', async () => {
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('Make 5 picks to join the Hall of Flames')).toBeTruthy())
    expect(screen.getByText('Taste')).toBeTruthy()
    expect(screen.getByText('Score')).toBeTruthy()
    expect(screen.getByText('-12%')).toBeTruthy()
    expect(screen.getByText('Hit rate')).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
  })

  it("prefers the user's own Hall of Flames row (it keeps sold positions) over the local computation", async () => {
    m.api.leaderboard.mockResolvedValue({
      rows: [leader({}), leader({ wallet: ME.wallet, score: 37, hitRate: 80, picks: 9 })],
    })
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('+37%')).toBeTruthy())
    expect(screen.getByText('80%')).toBeTruthy()
    expect(screen.getByText('9')).toBeTruthy()
    expect(m.api.leaderboard).toHaveBeenCalledWith('devnet', undefined)
    expect(screen.queryByText('Make 5 picks to join the Hall of Flames')).toBeNull()
  })

  it('local stats follow the matches store (a break-up updates them)', async () => {
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('-12%')).toBeTruthy())
    await act(async () => {
      for (const mint of ['A', 'B', 'C']) useMatches.getState().remove(mint)
    })
    expect(screen.queryByText('-12%')).toBeNull()
    expect(screen.getByText('n/a')).toBeTruthy()
  })

  it('Mode card: Flirt | Commit switch; Commit asks for confirmation every time', async () => {
    await renderWithProviders(<Profile />)
    expect(screen.getByText('Flirt uses play money. Nothing real moves.')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Commit mode'))
    expect(screen.getByText('Switch to Commit?')).toBeTruthy()
    expect(
      screen.getByText(
        'Commit uses your real SOL. Every right swipe buys the token with SOL from your wallet. You confirm each buy before it happens.',
      ),
    ).toBeTruthy()
    expect(useStore.getState().network).toBe('devnet')
    await fireEvent.press(screen.getByLabelText('Use real SOL'))
    await waitFor(() => expect(useStore.getState().network).toBe('mainnet'))
    expect(screen.getByText('Commit uses your real SOL. You confirm every buy.')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Flirt mode'))
    expect(screen.queryByText('Switch to Commit?')).toBeNull()
    expect(useStore.getState().network).toBe('devnet')
    await fireEvent.press(screen.getByLabelText('Commit mode'))
    expect(screen.getByText('Switch to Commit?')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Cancel'))
    await waitFor(() => expect(screen.queryByText('Switch to Commit?')).toBeNull())
    expect(useStore.getState().network).toBe('devnet')
  })

  it('the mode switch is locked while a swipe is in flight', async () => {
    useSwipeProgress.setState({ mint: 'X' })
    try {
      await renderWithProviders(<Profile />)
      expect(screen.getByLabelText('Commit mode').props.accessibilityState).toMatchObject({ disabled: true })
    } finally {
      useSwipeProgress.setState({ mint: null })
    }
  })

  it('My dates: Flirt reads the date fund, Commit the real positions', async () => {
    m.api.bankroll.mockResolvedValue({
      cashUsd: 900,
      valueUsd: 1010,
      startUsd: 1000,
      changePct: 1,
      onDatesUsd: 100,
      runStartedAt: null,
      open: [],
    })
    await renderWithProviders(<Profile />)
    await waitFor(() => expect(screen.getByText('$1,010.00')).toBeTruthy())
    expect(screen.getByText('Date fund')).toBeTruthy()
    m.api.matches.mockResolvedValue({
      matches: [row({ mint: 'R', symbol: 'JUP', network: 'mainnet', qty: 10, investedUsd: 10, currentPriceUsd: 1.2 })],
    })
    await act(async () => useStore.setState({ network: 'mainnet' }))
    await waitFor(() => expect(screen.getByText('$12.00')).toBeTruthy())
    expect(screen.queryByText('Date fund')).toBeNull()
    expect(screen.getByText('+$2.00')).toBeTruthy()
  })

  it('holds no settings rows (they live in Settings)', async () => {
    await renderWithProviders(<Profile />)
    expect(screen.queryByText('Disconnect')).toBeNull()
    expect(screen.queryByTestId('alerts-toggle')).toBeNull()
    expect(screen.queryByText('Spending limits')).toBeNull()
  })
})

describe('CoinGecko attribution on data screens', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = {}
    m.focused = true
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
