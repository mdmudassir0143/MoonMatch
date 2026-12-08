import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  signIn: vi.fn(),
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: {}, ApiError: class extends Error {} }))
vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }))
vi.mock('../src/wallet/auth', () => ({ signIn: m.signIn }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ chain: 'solana:devnet', identity: { name: 'app' } }),
}))
import Onboarding from '../app/onboarding'
import { useStore } from '../src/state/store'

describe('welcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState(useStore.getInitialState(), true)
    m.signIn.mockResolvedValue({ jwt: 'jwt', wallet: 'W' })
  })

  it('shows the brand, pitch, one Connect wallet button and the attribution', async () => {
    await render(<Onboarding />)
    expect(screen.getByText('moonmatch')).toBeTruthy()
    expect(screen.getByText('Swipe tokens. See the red flags. Match on-chain.')).toBeTruthy()
    expect(screen.getByText('Connect wallet')).toBeTruthy()
    expect(screen.queryByText('Use another wallet')).toBeNull()
    expect(screen.queryByText('Connect with Seeker')).toBeNull()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('Connect wallet signs in and stores the session', async () => {
    await render(<Onboarding />)
    await fireEvent.press(screen.getByText('Connect wallet'))
    await waitFor(() => expect(useStore.getState().jwt).toBe('jwt'))
    expect(useStore.getState().wallet).toBe('W')
    expect(m.signIn).toHaveBeenCalledTimes(1)
  })
})
