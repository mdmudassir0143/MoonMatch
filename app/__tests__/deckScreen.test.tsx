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
    cards: [card],
    charts: {},
    status: 'ready',
    done: false,
    loadMore: () => {},
    retry: () => {},
    removeTop: () => {},
    restore: () => {},
  }),
}))

import DeckScreen from '../app/(tabs)/index'
import { useSwipeProgress } from '../src/deck/swipeProgress'
import { useStore } from '../src/state/store'
import { resetBankroll } from '../src/dates/bankrollStore'

const me = { dailyAllowance: 50, rightSwipesUsedToday: 4 } as Me

beforeEach(() => {
  useStore.setState({ network: 'devnet', me })
  useSwipeProgress.getState().clear()
  m.push.mockReset()
})

describe('Deck screen chrome', () => {
  it('one merged mode + likes pill that switches mode through the Real-mode dialog', async () => {
    await renderWithProviders(<DeckScreen />)
    expect(screen.getByText('Practice · 46')).toBeTruthy()
    // Mode and likes are one pill now.
    expect(screen.queryByText('46 left')).toBeNull()

    await fireEvent.press(screen.getByText('Practice · 46'))
    expect(screen.getByText('Switch to Real mode?')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Use real SOL'))
    await waitFor(() => expect(screen.getByText('Real · 46')).toBeTruthy())
    expect(useStore.getState().network).toBe('mainnet')

    // Back to Practice never asks.
    await fireEvent.press(screen.getByText('Real · 46'))
    await waitFor(() => expect(useStore.getState().network).toBe('devnet'))
    expect(screen.queryByText('Switch to Real mode?')).toBeNull()
  })

  it('the pill is locked while a swipe is in flight', async () => {
    await renderWithProviders(<DeckScreen />)
    await act(async () => useSwipeProgress.getState().start('Mint1'))
    const pill = screen.getByLabelText('Mode: Practice, 46 left')
    expect(pill.props.accessibilityState).toMatchObject({ disabled: true })
    await fireEvent.press(pill)
    expect(screen.queryByText('Switch to Real mode?')).toBeNull()
  })

  it('Practice shows the slim bankroll bar under the header; Real does not', async () => {
    resetBankroll()
    await renderWithProviders(<DeckScreen />)
    await waitFor(() => expect(screen.getByTestId('deck-bankroll')).toBeTruthy())
    expect(screen.getByText('Practice bankroll')).toBeTruthy()
    expect(screen.getByText('$1,012.50')).toBeTruthy()
    await act(async () => useStore.setState({ network: 'mainnet' }))
    expect(screen.queryByTestId('deck-bankroll')).toBeNull()
  })

  it('shows "Practice" alone before the profile loads', async () => {
    useStore.setState({ me: null })
    await renderWithProviders(<DeckScreen />)
    expect(screen.getByText('Practice')).toBeTruthy()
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
