import type { Bankroll } from '@moonmatch/shared'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { resetBankroll: vi.fn(), bankroll: vi.fn(), matches: vi.fn() },
  toast: vi.fn(),
}))
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))

import { BankrollCard } from '../src/dates/BankrollCard'
import { resetBankroll, useBankroll } from '../src/dates/bankrollStore'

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

describe('BankrollCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetBankroll()
    useBankroll.getState().set(bankroll)
    m.api.matches.mockResolvedValue({ matches: [] })
  })

  it('shows total value, change vs $1,000, on dates vs free and open dates', async () => {
    await renderWithProviders(<BankrollCard />)
    expect(screen.getByText('Practice bankroll')).toBeTruthy()
    expect(screen.getByText('$1,038.40')).toBeTruthy()
    expect(color('+$38.40 · +3.8% all time')).toBe('#3DDC97')
    expect(screen.getByText('$300 on dates')).toBeTruthy()
    expect(screen.getByText('$738 free')).toBeTruthy()
    expect(screen.getByText('PAXG · Dinner')).toBeTruthy()
    expect(color('+4.2%')).toBe('#3DDC97')
    expect(screen.getByText('GRIFFAIN · Coffee')).toBeTruthy()
    expect(color('-8.1%')).toBe('#FF3B5C')
  })

  it('a loss is shown in red with a minus sign', async () => {
    useBankroll.getState().set({ ...bankroll, valueUsd: 950, changePct: -5 })
    await renderWithProviders(<BankrollCard />)
    expect(color('-$50.00 · -5.0% all time')).toBe('#FF3B5C')
  })

  it('Reset asks first with the branded dialog, then refreshes', async () => {
    const onReset = vi.fn()
    const fresh = { ...bankroll, cashUsd: 1000, valueUsd: 1000, changePct: 0, onDatesUsd: 0, open: [] }
    m.api.resetBankroll.mockResolvedValue(fresh)
    await renderWithProviders(<BankrollCard onReset={onReset} />)
    await fireEvent.press(screen.getByText('Reset bankroll to $1,000'))
    expect(screen.getByText('Start over with $1,000?')).toBeTruthy()
    expect(screen.getByText('Your open practice dates close without paying back.')).toBeTruthy()
    expect(m.api.resetBankroll).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('confirm-reset'))
    await waitFor(() => expect(onReset).toHaveBeenCalled())
    expect(useBankroll.getState().bankroll).toEqual(fresh)
    expect(m.api.matches).toHaveBeenCalledWith('devnet')
    expect(m.toast).toHaveBeenCalledWith('Bankroll reset to $1,000', 'success')
  })

  it('cancelling the reset changes nothing', async () => {
    await renderWithProviders(<BankrollCard />)
    await fireEvent.press(screen.getByText('Reset bankroll to $1,000'))
    await fireEvent.press(screen.getByTestId('dialog-cancel'))
    expect(m.api.resetBankroll).not.toHaveBeenCalled()
  })
})
