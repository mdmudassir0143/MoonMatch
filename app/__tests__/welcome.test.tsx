import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  signIn: vi.fn(),
  availability: 'none' as string,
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
vi.mock('@solana-mobile/seeker-connect-react-native', async () => {
  const { Pressable, Text } = await import('react-native')
  return {
    SeekerConnect: {
      configure: async () => {},
      walletAvailability: async () => m.availability,
    },
    SeekerConnectButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable onPress={onPress} testID="seeker-connect-button">
        <Text>Seeker Connect</Text>
      </Pressable>
    ),
  }
})

import Onboarding from '../app/onboarding'
import { useStore } from '../src/state/store'

describe('welcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.availability = 'none'
    useStore.setState(useStore.getInitialState(), true)
    m.signIn.mockResolvedValue({ jwt: 'jwt', wallet: 'W' })
  })

  it('shows the brand, pitch, both connect actions and the attribution', async () => {
    await render(<Onboarding />)
    expect(screen.getByText('moonmatch')).toBeTruthy()
    expect(screen.getByText('Swipe tokens. See the red flags. Match on-chain.')).toBeTruthy()
    expect(screen.getByText('Connect with Seeker')).toBeTruthy()
    expect(screen.getByText('Use another wallet')).toBeTruthy()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('either action signs in and stores the session', async () => {
    await render(<Onboarding />)
    await fireEvent.press(screen.getByText('Use another wallet'))
    await waitFor(() => expect(useStore.getState().jwt).toBe('jwt'))
    expect(useStore.getState().wallet).toBe('W')
    expect(m.signIn).toHaveBeenCalledTimes(1)
  })

  it('uses the Seeker Connect button on a certified Seeker', async () => {
    m.availability = 'certified'
    await render(<Onboarding />)
    await waitFor(() => expect(screen.getByTestId('seeker-connect-button')).toBeTruthy())
    await fireEvent.press(screen.getByTestId('seeker-connect-button'))
    await waitFor(() => expect(useStore.getState().jwt).toBe('jwt'))
  })
})
