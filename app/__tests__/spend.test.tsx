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

import Settings from '../app/spend'
import { useStore } from '../src/state/store'

const me = {
  wallet: 'W',
  spend: { presetsUsd: [1, 5, 10], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
  alertsEnabled: true,
} as Me

describe('settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState({ ...useStore.getInitialState(), me, network: 'mainnet', jwt: 'j', wallet: 'W' }, true)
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

  it('labels the presets as the dating tiers; the Crush multiplier no longer applies', async () => {
    await renderWithProviders(<Settings />)
    expect(screen.getByText('Date sizes')).toBeTruthy()
    for (const t of ['Coffee', 'Dinner', 'Weekend away']) expect(screen.getByText(t)).toBeTruthy()
    expect(screen.queryByText(/fixed/)).toBeNull()
    await fireEvent.changeText(screen.getByTestId('preset-2'), '20')
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).toHaveBeenCalledWith({
      spend: { presetsUsd: [1, 5, 20], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
    })
  })

  it('saves valid spend limits (slippage % -> bps) and updates the store', async () => {
    await renderWithProviders(<Settings />)
    await fireEvent.changeText(screen.getByTestId('preset-0'), '2')
    await fireEvent.changeText(screen.getByTestId('daily-cap'), '80')
    await fireEvent.changeText(screen.getByTestId('slippage'), '3')
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).toHaveBeenCalledWith({
      spend: { presetsUsd: [2, 5, 10], superMultiplier: 3, dailyCapUsd: 80, slippageBps: 300 },
    })
    const s = useStore.getState()
    expect(s.me?.spend.slippageBps).toBe(300)
    expect(s.dealbreakers).toEqual(DEFAULT_DEALBREAKERS)
    expect(m.toast).toHaveBeenCalledWith('Spending limits saved', 'success')
  })

  it('only holds spending limits (dealbreakers, alerts and disconnect live in Settings)', async () => {
    await renderWithProviders(<Settings />)
    expect(screen.getByText('Spending limits')).toBeTruthy()
    expect(screen.getByText('Daily limit')).toBeTruthy()
    expect(screen.getByText('Max slippage')).toBeTruthy()
    expect(screen.queryByTestId('min-liquidity')).toBeNull()
    expect(screen.queryByText('Disconnect')).toBeNull()
    expect(screen.queryByText('Ghosted alerts')).toBeNull()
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

  it('with no loaded me, an unedited save does not send spend', async () => {
    useStore.setState({ me: null })
    await renderWithProviders(<Settings />)
    await fireEvent.press(screen.getByText('Save'))
    expect(m.api.putSettings).not.toHaveBeenCalled()
  })
})
