import type { Me } from '@moonmatch/shared'
import { DEFAULT_DEALBREAKERS } from '@moonmatch/shared'
import { fireEvent, screen } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: { putSettings: vi.fn() },
  toast: vi.fn(),
  disconnect: vi.fn(),
  back: vi.fn(),
  confirmReal: vi.fn(),
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))
vi.mock('../src/push/register', () => ({ registerForPush: vi.fn(async () => null) }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('expo-router', () => ({ router: { back: m.back, canGoBack: () => true } }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: null, disconnect: m.disconnect }),
}))

import Settings from '../app/settings'
import { useStore } from '../src/state/store'

const me = {
  wallet: 'W',
  spend: { presetsUsd: [1, 5, 10], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
  alertsEnabled: true,
} as Me

describe('settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState(
      { ...useStore.getInitialState(), me, network: 'mainnet', jwt: 'j', wallet: 'W', realAcknowledged: true },
      true,
    )
    m.api.putSettings.mockResolvedValue({ ok: true })
    m.disconnect.mockResolvedValue(undefined)
  })

  it('a preset of 60 shows the validation error and does not call the API', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('preset-0'), '60')
    await fireEvent.press(screen.getByText('Save'))
    expect(screen.getByText('Preset $60 exceeds the $50 per-buy limit')).toBeTruthy()
    expect(m.api.putSettings).not.toHaveBeenCalled()
  })

  it('a super buy over the limit is rejected', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('preset-2'), '20')
    await fireEvent.press(screen.getByText('Save'))
    expect(screen.getByText(/Super buy for preset \$20/)).toBeTruthy()
    expect(m.api.putSettings).not.toHaveBeenCalled()
  })

  it('saves valid settings (slippage % -> bps) and updates the store', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('preset-0'), '2')
    await fireEvent.changeText(screen.getByTestId('daily-cap'), '80')
    await fireEvent.changeText(screen.getByTestId('slippage'), '3')
    await fireEvent.changeText(screen.getByTestId('min-liquidity'), '5000')
    await fireEvent.changeText(screen.getByTestId('max-top10'), '40')
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).toHaveBeenCalledWith({
      spend: { presetsUsd: [2, 5, 10], superMultiplier: 3, dailyCapUsd: 80, slippageBps: 300 },
      alertsEnabled: true,
    })
    const s = useStore.getState()
    expect(s.me?.spend.slippageBps).toBe(300)
    expect(s.dealbreakers).toEqual({ ...DEFAULT_DEALBREAKERS, minLiquidityUsd: 5000, maxTop10Pct: 40 })
  })

  it('rejects slippage outside 1-10%', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('slippage'), '15')
    await fireEvent.press(screen.getByText('Save'))
    expect(screen.getByText('Slippage must be 100-1000 bps')).toBeTruthy()
    expect(m.api.putSettings).not.toHaveBeenCalled()
  })

  it('rejects non-numeric input', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('daily-cap'), 'abc')
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).not.toHaveBeenCalled()
    expect(screen.getByText('Enter valid numbers')).toBeTruthy()
  })

  it('with no loaded me, a dealbreaker-only save does not send spend', async () => {
    useStore.setState({ me: null })
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('min-liquidity'), '7000')
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).toHaveBeenCalledWith({ alertsEnabled: true })
  })

  it('Disconnect disconnects the wallet, then logs out', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByText('Disconnect'))
    await vi.waitFor(() => expect(useStore.getState().jwt).toBeNull())
    expect(m.disconnect).toHaveBeenCalled()
  })
})
