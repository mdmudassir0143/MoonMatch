import type { Me } from '@moonmatch/shared'
import { act, fireEvent, screen } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({ api: { bankroll: vi.fn() } }))

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))

import { DateSheetHost } from '../src/dates/DateSheet'
import { requestDate, type DateRequest } from '../src/dates/dateSheetStore'
import { resetBankroll } from '../src/dates/bankrollStore'
import { useStore } from '../src/state/store'

const me = {
  dailyAllowance: 10,
  rightSwipesUsedToday: 0,
  spend: { presetsUsd: [1, 5, 25], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
} as Me
const real: DateRequest = { mint: 'M', symbol: 'PAXG', imageUrl: null, network: 'mainnet', kind: 'like' }
const practice: DateRequest = { ...real, network: 'devnet' }

const selected = (tier: string) => screen.getByTestId(`tier-${tier}`).props.accessibilityState.selected
const disabled = (tier: string) => screen.getByTestId(`tier-${tier}`).props.accessibilityState.disabled

async function open(req: DateRequest) {
  await renderWithProviders(<DateSheetHost />)
  let p: Promise<unknown> = Promise.resolve()
  await act(async () => {
    p = requestDate(req)
  })
  return () => p
}

describe('How serious are you?', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetBankroll()
    useStore.setState({ ...useStore.getInitialState(), me, wallet: 'W' }, true)
    m.api.bankroll.mockResolvedValue({ cashUsd: 1000 })
  })

  it('Real: presets as tiers, Dinner pre-selected, "Go on a $5 date"', async () => {
    const result = await open(real)
    expect(screen.getByText('How serious are you?')).toBeTruthy()
    expect(screen.getByText('Pick a date with PAXG')).toBeTruthy()
    for (const t of ['Coffee', 'Dinner', 'Weekend away', 'Custom', '$1', '$5', '$25', 'Your call']) {
      expect(screen.getByText(t)).toBeTruthy()
    }
    expect(selected('dinner')).toBe(true)
    await fireEvent.press(screen.getByText('Go on a $5 date'))
    expect(await result()).toEqual({ tier: 'dinner', usd: 5 })
    expect(useStore.getState().lastDate.mainnet).toEqual({ tier: 'dinner', usd: 5 })
  })

  it('pre-selects the last tier of the mode; a Crush starts on Weekend away', async () => {
    useStore.setState({ lastDate: { mainnet: { tier: 'coffee', usd: 1 } } })
    let result = await open(real)
    expect(selected('coffee')).toBe(true)
    await fireEvent.press(screen.getByTestId('date-pass'))
    expect(await result()).toBeNull()
    result = await open({ ...real, kind: 'super' })
    expect(selected('weekend')).toBe(true)
    await fireEvent.press(screen.getByText('Go on a $25 date'))
    expect(await result()).toEqual({ tier: 'weekend', usd: 25 })
  })

  it('"Not now, just pass" resolves null', async () => {
    const result = await open(real)
    await fireEvent.press(screen.getByText('Not now, just pass'))
    expect(await result()).toBeNull()
  })

  it('Real: tiers over the remaining daily cap are disabled with a reason', async () => {
    useStore.getState().addSpentToday('W', 97)
    await open(real)
    expect(disabled('coffee')).toBe(false)
    expect(disabled('dinner')).toBe(true)
    expect(screen.getAllByText("Over today's limit").length).toBe(2)
    // Dinner was the default; it falls back to Coffee.
    expect(selected('coffee')).toBe(true)
  })

  it('Practice: play money tiers, bankroll left, and tiers over the free cash disabled', async () => {
    m.api.bankroll.mockResolvedValue({ cashUsd: 120 })
    const result = await open(practice)
    await act(async () => {})
    expect(screen.getByText('play money')).toBeTruthy()
    expect(screen.getByText('$120.00 left in your date fund')).toBeTruthy()
    expect(disabled('weekend')).toBe(true)
    expect(screen.getByText('More than your date fund has left')).toBeTruthy()
    await fireEvent.press(screen.getByText('Go on a $50 Flirt date'))
    expect(await result()).toEqual({ tier: 'dinner', usd: 50 })
  })

  it('Custom: keypad, quick picks capped by Max, validation', async () => {
    const result = await open(real)
    await fireEvent.press(screen.getByTestId('tier-custom'))
    expect(screen.getByText('Your own date')).toBeTruthy()
    expect(screen.getByText('Max $50')).toBeTruthy()
    for (const k of ['6', '0']) await fireEvent.press(screen.getByLabelText(k))
    expect(screen.getByText('$60')).toBeTruthy()
    expect(screen.getByText('Over the $50 per-buy cap')).toBeTruthy()
    expect(screen.getByTestId('custom-go').props.accessibilityState.disabled).toBe(true)
    await fireEvent.press(screen.getByLabelText('Delete'))
    await fireEvent.press(screen.getByLabelText('Delete'))
    for (const k of ['1', '2']) await fireEvent.press(screen.getByLabelText(k))
    await fireEvent.press(screen.getByText('Go on a $12 date'))
    expect(await result()).toEqual({ tier: 'custom', usd: 12 })
  })

  it('Practice Custom: All-in floors the cash to cents', async () => {
    m.api.bankroll.mockResolvedValue({ cashUsd: 738.4099999 })
    const result = await open(practice)
    await act(async () => {})
    await fireEvent.press(screen.getByTestId('tier-custom'))
    await fireEvent.press(screen.getByLabelText('All-in'))
    expect(screen.getByText('$738.4')).toBeTruthy()
    await fireEvent.press(screen.getByText('Go on a $738.40 Flirt date'))
    expect(await result()).toEqual({ tier: 'custom', usd: 738.4 })
  })
})
