import type { Me, TokenCard } from '@moonmatch/shared'
import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const card: TokenCard = {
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

const m = vi.hoisted(() => ({
  api: {
    matches: vi.fn(async () => ({ matches: [] })),
    holders: vi.fn(async () => ({ holders: [] })),
    bankroll: vi.fn(async () => ({ cashUsd: 950, valueUsd: 1012.5, open: [] })),
  },
  push: vi.fn(),
  cards: [] as TokenCard[],
  status: 'ready' as string,
  done: false,
  loadMore: vi.fn(),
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
vi.mock('expo-haptics', () => ({
  impactAsync: async () => {},
  notificationAsync: async () => {},
  ImpactFeedbackStyle: { Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success' },
}))
// The deck's swipe worklets hop back to JS with scheduleOnRN; no native worklets runtime in tests.
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...a: unknown[]) => void, ...a: unknown[]) => fn(...a) }))
// Gesture handler v3 hooks are not in the test preset: the pan gesture is inert here (buttons and taps still work).
vi.mock('react-native-gesture-handler', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePanGesture: () => ({}),
  GestureDetector: ({ children }: { children: unknown }) => children,
}))
vi.mock('expo-router', () => ({ router: { push: m.push }, useIsFocused: () => true }))
vi.mock('../src/deck/useShakeUndo', () => ({ useShakeUndo: () => {} }))
vi.mock('../src/deck/pendingSwipes', () => ({ flushPendingSwipes: async () => {} }))
vi.mock('../src/deck/useSwipeActions', () => ({ useSwipeActions: () => ({ onSwipe: vi.fn() }) }))
vi.mock('../src/swap/caches', () => ({ useNotTradable: () => false }))
vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }))
vi.mock('../src/deck/useDeck', () => ({
  useDeck: () => ({
    cards: m.cards,
    charts: {},
    status: m.status,
    done: m.done,
    loadMore: m.loadMore,
    retry: () => {},
    removeTop: () => {},
    restore: () => {},
  }),
}))

import DeckScreen from '../app/(tabs)/index'
import { useSwipeProgress } from '../src/deck/swipeProgress'
import { MATCHES_TIMEOUT_MS, resetMatches, useMatches } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'
import { resetBankroll } from '../src/dates/bankrollStore'

const me = { dailyAllowance: 10, rightSwipesUsedToday: 4 } as Me

beforeEach(() => {
  m.cards = [card]
  m.status = 'ready'
  m.done = false
  m.loadMore.mockReset()
  resetMatches()
  useStore.setState({ network: 'devnet', me })
  useSwipeProgress.getState().clear()
  m.push.mockReset()
})

describe('Deck screen chrome', () => {
  it('the right-drag stamp says DATE (left NOPE, up CRUSH)', async () => {
    await renderWithProviders(<DeckScreen />)
    expect(screen.getByText('DATE')).toBeTruthy()
    expect(screen.queryByText('LIKE')).toBeNull()
    expect(screen.getByText('NOPE')).toBeTruthy()
    expect(screen.getByText('CRUSH')).toBeTruthy()
  })
  it('a Practice | Real switch with the likes count beside it; Real asks first, Practice is instant', async () => {
    await renderWithProviders(<DeckScreen />)
    expect(screen.getByText('6 left')).toBeTruthy()
    expect(screen.queryByText('Flirt · 6')).toBeNull()
    const practice = screen.getByLabelText('Flirt mode')
    const real = screen.getByLabelText('Commit mode')
    expect(practice.props.accessibilityRole).toBe('switch')
    expect(practice.props.accessibilityState).toMatchObject({ checked: true })
    expect(real.props.accessibilityState).toMatchObject({ checked: false })

    await fireEvent.press(real)
    expect(screen.getByText('Switch to Commit?')).toBeTruthy()
    // Cancel keeps Practice.
    await fireEvent.press(screen.getByLabelText('Cancel'))
    await waitFor(() => expect(screen.queryByText('Switch to Commit?')).toBeNull())
    expect(useStore.getState().network).toBe('devnet')

    // Every switch to Real asks again.
    await fireEvent.press(screen.getByLabelText('Commit mode'))
    await fireEvent.press(screen.getByLabelText('Use real SOL'))
    await waitFor(() => expect(useStore.getState().network).toBe('mainnet'))
    expect(screen.getByLabelText('Commit mode').props.accessibilityState).toMatchObject({ checked: true })

    await fireEvent.press(screen.getByLabelText('Flirt mode'))
    await waitFor(() => expect(useStore.getState().network).toBe('devnet'))
    expect(screen.queryByText('Switch to Commit?')).toBeNull()
  })

  it('the switch is locked while a swipe is in flight', async () => {
    await renderWithProviders(<DeckScreen />)
    await act(async () => useSwipeProgress.getState().start('Mint1'))
    const real = screen.getByLabelText('Commit mode')
    expect(real.props.accessibilityState).toMatchObject({ disabled: true })
    await fireEvent.press(real)
    expect(screen.queryByText('Switch to Commit?')).toBeNull()
  })

  it('the bankroll bar opens the You tab', async () => {
    resetBankroll()
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByLabelText('Open your date fund')).toBeTruthy())
    await fireEvent.press(screen.getByLabelText('Open your date fund'))
    expect(m.push).toHaveBeenCalledWith('/profile')
  })

  it('already-matched tokens are not shown as cards; a broken-up token returns', async () => {
    resetMatches()
    m.api.matches.mockResolvedValueOnce({
      matches: [{ mint: 'Mint1', network: 'devnet', kind: 'like', swipedAt: '2026-01-01T00:00:00Z', entryPriceUsd: 1 }],
    } as never)
    m.cards = [card, { ...card, mint: 'Mint2', symbol: 'BONK', poolAddress: 'Pool2' }]
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByLabelText('Open BONK profile')).toBeTruthy())
    expect(screen.queryByLabelText('Open WIF profile')).toBeNull()
    await act(async () => useMatches.getState().remove('Mint1'))
    await waitFor(() => expect(screen.getByLabelText('Open WIF profile')).toBeTruthy())
    m.cards = [card]
  })

  it('Practice shows the slim bankroll bar under the header; Real does not', async () => {
    resetBankroll()
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByTestId('deck-bankroll')).toBeTruthy())
    expect(screen.getByText('Date fund')).toBeTruthy()
    expect(screen.getByText('$1,012.50')).toBeTruthy()
    await act(async () => useStore.setState({ network: 'mainnet' }))
    expect(screen.queryByTestId('deck-bankroll')).toBeNull()
  })

  it('shows "Practice" alone before the profile loads', async () => {
    useStore.setState({ me: null })
    await renderWithProviders(<DeckScreen />)
    expect(screen.queryByText(/left$/)).toBeNull()
    expect(screen.getByLabelText('Flirt mode')).toBeTruthy()
  })

  const matchedMint1 = () =>
    m.api.matches.mockResolvedValueOnce({
      matches: [{ mint: 'Mint1', network: 'devnet', kind: 'like', swipedAt: '2026-01-01T00:00:00Z', entryPriceUsd: 1 }],
    } as never)

  it('every fetched card matched and the deck exhausted shows the empty state, not a skeleton', async () => {
    matchedMint1()
    m.done = true
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByText('Open filters')).toBeTruthy())
    expect(screen.queryByLabelText('Open WIF profile')).toBeNull()
  })

  it('every fetched card matched and loadMore failed shows Retry', async () => {
    matchedMint1()
    m.status = 'error'
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByText('Retry')).toBeTruthy())
  })

  it('every fetched card matched after the page cap offers Load more', async () => {
    matchedMint1()
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByText('Load more')).toBeTruthy())
    await fireEvent.press(screen.getByText('Load more'))
    expect(m.loadMore).toHaveBeenCalled()
  })

  it('a hung /matches request fails open after the timeout instead of loading forever', async () => {
    vi.useFakeTimers()
    try {
      m.api.matches.mockImplementationOnce(() => new Promise(() => {}) as never)
      await renderWithProviders(<DeckScreen />)
      expect(screen.queryByLabelText('Open WIF profile')).toBeNull()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MATCHES_TIMEOUT_MS + 10)
      })
      expect(screen.getByLabelText('Open WIF profile')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('tabs are plain text pills; the CoinGecko attribution sits under the action buttons', async () => {
    await renderWithProviders(<DeckScreen />)
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Fresh', 'PQ', 'AI', 'RWAs'])
    expect(screen.getByLabelText(ATTRIBUTION_TEXT)).toBeTruthy()
    expect(screen.getByTestId('coingecko-logo')).toBeTruthy()
  })

  it('tapping the card name opens the token profile', async () => {
    await renderWithProviders(<DeckScreen />)
    await fireEvent.press(screen.getByLabelText('Open WIF profile'))
    expect(m.push).toHaveBeenCalledWith('/token/Mint1')
  })
})
