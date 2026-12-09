import type { Me } from '@moonmatch/shared'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { putSettings: vi.fn(), me: vi.fn(), resetBankroll: vi.fn(), matches: vi.fn() },
  toast: vi.fn(),
  disconnect: vi.fn(),
  back: vi.fn(),
  push: vi.fn(),
  register: vi.fn(async () => null),
  copyAddress: vi.fn(),
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.2.3' } } }))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))
vi.mock('../src/push/register', () => ({ registerForPush: m.register }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/components/clipboard', () => ({ copyAddress: m.copyAddress }))
vi.mock('expo-router', () => ({ router: { back: m.back, push: m.push, canGoBack: () => true } }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: null, disconnect: m.disconnect }),
}))

import Settings from '../app/settings'
import { resetBankroll, useBankroll } from '../src/dates/bankrollStore'
import { useStore } from '../src/state/store'
import { useThemePref } from '../src/state/themePref'
import { palettes } from '../src/theme'

const ME = {
  wallet: 'Ab12cdefghijklmnopqrstuvwxyz9xYz',
  spend: { presetsUsd: [1, 5, 25], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
  alertsEnabled: false,
} as Me

describe('Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetBankroll()
    useThemePref.setState({ pref: 'system' })
    useStore.setState({ ...useStore.getInitialState(), me: ME, network: 'devnet', jwt: 'j', wallet: ME.wallet }, true)
    m.api.putSettings.mockResolvedValue({ ok: true })
    m.api.matches.mockResolvedValue({ matches: [] })
    m.api.me.mockReturnValue(new Promise(() => {}))
    m.disconnect.mockResolvedValue(undefined)
  })

  it('lists the sections in order, with no Daily Top Picks toggle', async () => {
    await renderWithProviders(<Settings />)
    for (const t of ['Settings', 'Appearance', 'Notifications', 'Commit (real money)', 'Swiping', 'Account'])
      expect(screen.getByText(t)).toBeTruthy()
    expect(screen.queryByText(/Top Picks/)).toBeNull()
    expect(screen.getByText('When a date drops 30%')).toBeTruthy()
    expect(screen.getByText('· v1.2.3')).toBeTruthy()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('Back goes back', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByLabelText('Back'))
    expect(m.back).toHaveBeenCalled()
  })

  it('Theme defaults to System and stores the choice', async () => {
    await renderWithProviders(<Settings />)
    expect(screen.getByLabelText('System').props.accessibilityState).toMatchObject({ checked: true })
    await fireEvent.press(screen.getByLabelText('Light'))
    expect(useThemePref.getState().pref).toBe('light')
    expect(screen.getByLabelText('Light').props.accessibilityState).toMatchObject({ checked: true })
    expect(screen.getByLabelText('System').props.accessibilityState).toMatchObject({ checked: false })
  })

  it('applies the Theme choice instantly, with the selected segment on the knob colours', async () => {
    await renderWithProviders(<Settings />)
    const bg = () => StyleSheet.flatten(screen.getByTestId('settings-root').props.style).backgroundColor
    // System on a light test phone.
    expect(bg()).toBe(palettes.light.ink)
    await fireEvent.press(screen.getByLabelText('Dark'))
    expect(bg()).toBe(palettes.dark.ink)
    const darkOn = StyleSheet.flatten(screen.getByLabelText('Dark').props.style)
    expect(darkOn.backgroundColor).toBe(palettes.dark.knob)
    expect(StyleSheet.flatten(screen.getByText('Dark').props.style).color).toBe(palettes.dark.onKnob)
    await fireEvent.press(screen.getByLabelText('Light'))
    expect(bg()).toBe(palettes.light.ink)
    expect(StyleSheet.flatten(screen.getByLabelText('Light').props.style).backgroundColor).toBe(palettes.light.knob)
    expect(StyleSheet.flatten(screen.getByText('Light').props.style).color).toBe(palettes.light.onKnob)
  })

  it('shows the Commit limits and opens the spending limits screen from each', async () => {
    await renderWithProviders(<Settings />)
    expect(screen.getByText('$1 · $5 · $25')).toBeTruthy()
    expect(screen.getByText('$100')).toBeTruthy()
    expect(screen.getByText('5%')).toBeTruthy()
    for (const l of ['Date sizes', 'Daily limit', 'Max slippage']) await fireEvent.press(screen.getByLabelText(l))
    expect(m.push).toHaveBeenCalledTimes(3)
    expect(m.push).toHaveBeenCalledWith('/spend')
  })

  it('Ghosted alerts toggle saves and forces push registration on enable', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent(screen.getByTestId('alerts-toggle'), 'valueChange', true)
    await waitFor(() => expect(m.api.putSettings).toHaveBeenCalledWith({ alertsEnabled: true }))
    expect(m.register).toHaveBeenCalledWith({ force: true })
    await waitFor(() => expect(useStore.getState().me?.alertsEnabled).toBe(true))
  })

  it('a failed alerts save reverts the toggle', async () => {
    m.api.putSettings.mockRejectedValueOnce(new Error('down'))
    await renderWithProviders(<Settings />)
    await fireEvent(screen.getByTestId('alerts-toggle'), 'valueChange', true)
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith("Couldn't update Ghosted alerts, try again", 'error'))
    await waitFor(() => expect(screen.getByTestId('alerts-toggle').props.on).toBe(false))
    expect(useStore.getState().me?.alertsEnabled).toBe(false)
  })

  it('Dealbreakers opens the filters sheet', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByLabelText('Dealbreakers'))
    expect(screen.getByText('Dealbreakers: never show me tokens that…')).toBeTruthy()
  })

  it('Reset date fund asks first in the branded dialog, then resets', async () => {
    const fresh = {
      cashUsd: 1000,
      valueUsd: 1000,
      startUsd: 1000 as const,
      changePct: 0,
      onDatesUsd: 0,
      runStartedAt: null,
      open: [],
    }
    m.api.resetBankroll.mockResolvedValue(fresh)
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByText('Reset date fund to $1,000'))
    expect(screen.getByText('Start over with $1,000?')).toBeTruthy()
    expect(screen.getByText('Your Flirt dates end without paying back.')).toBeTruthy()
    expect(m.api.resetBankroll).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('confirm-reset'))
    await waitFor(() => expect(useBankroll.getState().bankroll).toEqual(fresh))
    expect(m.api.matches).toHaveBeenCalledWith('devnet')
    expect(m.toast).toHaveBeenCalledWith('Date fund reset to $1,000', 'success')
  })

  it('cancelling the reset changes nothing; a failed reset toasts', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByText('Reset date fund to $1,000'))
    await fireEvent.press(screen.getByTestId('dialog-cancel'))
    expect(m.api.resetBankroll).not.toHaveBeenCalled()
    m.api.resetBankroll.mockRejectedValueOnce(new Error('down'))
    await fireEvent.press(screen.getByText('Reset date fund to $1,000'))
    await fireEvent.press(screen.getByTestId('confirm-reset'))
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith("Couldn't reset your date fund, try again", 'error'))
  })

  it('Copy wallet address copies the full address', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByLabelText('Copy wallet address'))
    expect(m.copyAddress).toHaveBeenCalledWith(ME.wallet)
  })

  it('Disconnect disconnects the wallet, then logs out', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByLabelText('Disconnect'))
    await vi.waitFor(() => expect(useStore.getState().jwt).toBeNull())
    expect(m.disconnect).toHaveBeenCalled()
  })

  it('loads the profile when it is missing', async () => {
    m.api.me.mockResolvedValue(ME)
    await act(async () => useStore.setState({ me: null }))
    await renderWithProviders(<Settings />)
    await waitFor(() => expect(useStore.getState().me).toEqual(ME))
  })
})
