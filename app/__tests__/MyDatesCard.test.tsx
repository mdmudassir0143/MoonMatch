import type { Bankroll } from '@moonmatch/shared'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { palettes } from '../src/theme'

// The test phone reports a light colour scheme and the theme preference defaults to System.
const colors = palettes.light
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { bankroll: vi.fn() },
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

import { resetBankroll, useBankroll } from '../src/dates/bankrollStore'
import type { MatchEntry } from '../src/matches/matchesStore'
import { MyDatesCard, commitTotals } from '../src/me/MyDatesCard'

const bankroll: Bankroll = {
  cashUsd: 738.4,
  valueUsd: 1038.4,
  startUsd: 1000,
  changePct: 3.84,
  onDatesUsd: 300,
  runStartedAt: null,
  open: [
    {
      mint: 'A',
      symbol: 'PAXG',
      imageUrl: null,
      tier: 'dinner',
      investedUsd: 50,
      qty: 1,
      entryPriceUsd: 50,
      currentPriceUsd: 52.1,
      valueUsd: 52.1,
      pnlUsd: 2.1,
      pnlPct: 4.2,
      openedAt: '2026-12-08T00:00:00Z',
    },
    {
      mint: 'B',
      symbol: 'GRIFFAIN',
      imageUrl: null,
      tier: 'coffee',
      investedUsd: 10,
      qty: 1,
      entryPriceUsd: 10,
      currentPriceUsd: null,
      valueUsd: null,
      pnlUsd: null,
      pnlPct: -8.14,
      openedAt: '2026-12-08T00:00:00Z',
    },
  ],
}
const color = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color

const entry = (o: Partial<MatchEntry>): MatchEntry => ({
  mint: 'M',
  symbol: 'JUP',
  imageUrl: null,
  network: 'mainnet',
  deck: 'fresh',
  kind: 'like',
  signature: 's',
  swipedAt: '2026-12-01T00:00:00Z',
  entryPriceUsd: 1,
  currentPriceUsd: 1.1,
  changePct: 10,
  usdAmount: 10,
  isSuper: false,
  tier: 'dinner',
  qty: 10,
  investedUsd: 10,
  ...o,
})

describe('My dates, Flirt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetBankroll()
    useBankroll.getState().set(bankroll)
  })

  it('shows the date fund, change vs $1,000, dating vs free and who you are dating', async () => {
    await renderWithProviders(<MyDatesCard network="devnet" items={[]} />)
    expect(screen.getByText('My dates')).toBeTruthy()
    expect(screen.getByText('Date fund')).toBeTruthy()
    expect(screen.getByText('$1,038.40')).toBeTruthy()
    expect(color('+3.8%')).toBe(colors.up)
    expect(screen.getByText('$300 dating')).toBeTruthy()
    expect(screen.getByText('$738 free')).toBeTruthy()
    expect(screen.getByText('Dating')).toBeTruthy()
    expect(screen.getByLabelText('PAXG · Dinner, +4.2%')).toBeTruthy()
    expect(color('+4.2%')).toBe(colors.up)
    expect(screen.getByLabelText('GRIFFAIN · Coffee, -8.1%')).toBeTruthy()
    expect(color('-8.1%')).toBe(colors.down)
    expect(screen.getByTestId('bar-dates')).toBeTruthy()
  })

  it('a loss is red with a minus sign; nobody yet says so', async () => {
    useBankroll.getState().set({ ...bankroll, valueUsd: 950, changePct: -5, open: [] })
    await renderWithProviders(<MyDatesCard network="devnet" items={[]} />)
    expect(color('-5.0%')).toBe(colors.down)
    expect(screen.getByText('Nobody yet. Swipe right to go on a date')).toBeTruthy()
  })

  it('a failed load offers a retry', async () => {
    resetBankroll()
    useBankroll.setState({ status: 'error' })
    m.api.bankroll.mockResolvedValue(bankroll)
    await renderWithProviders(<MyDatesCard network="devnet" items={[]} />)
    await fireEvent.press(screen.getByLabelText('Retry date fund'))
    await waitFor(() => expect(screen.getByText('$1,038.40')).toBeTruthy())
  })

  it('See all opens Matches', async () => {
    await renderWithProviders(<MyDatesCard network="devnet" items={[]} />)
    await fireEvent.press(screen.getByLabelText('See all your dates in Matches'))
    expect(m.push).toHaveBeenCalledWith('/matches')
  })
})

describe('My dates, Commit', () => {
  it('totals the real positions (cost when the value is unknown) and lists them', async () => {
    const items = [
      entry({ mint: 'A', symbol: 'JUP' }),
      entry({ mint: 'B', symbol: 'arc', tier: 'weekend', currentPriceUsd: 0.5, qty: 20, investedUsd: 25 }),
      entry({ mint: 'C', symbol: 'OLD', qty: null, investedUsd: 5 }),
      entry({ mint: 'D', symbol: 'GONE', qty: null, investedUsd: null }),
    ]
    expect(commitTotals(items).valueUsd).toBe(11 + 10 + 5)
    expect(commitTotals(items).pnlUsd).toBe(1 - 15)
    await renderWithProviders(<MyDatesCard network="mainnet" items={items} />)
    expect(screen.queryByText('Date fund')).toBeNull()
    expect(screen.getByText("Value of who you're dating")).toBeTruthy()
    expect(screen.getByText('$26.00')).toBeTruthy()
    expect(color('-$14.00')).toBe(colors.down)
    expect(screen.getByLabelText('JUP · Dinner, +10.0%')).toBeTruthy()
    expect(screen.getByLabelText('arc · Weekend, -60.0%')).toBeTruthy()
    expect(screen.getByLabelText('OLD · Dinner, n/a')).toBeTruthy()
    expect(screen.queryByLabelText(/GONE/)).toBeNull()
  })

  it('nobody yet without positions', async () => {
    await renderWithProviders(<MyDatesCard network="mainnet" items={[]} />)
    expect(screen.getByText('$0.00')).toBeTruthy()
    expect(screen.getByText('Nobody yet. Swipe right to go on a date')).toBeTruthy()
  })
})
