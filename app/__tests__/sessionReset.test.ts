import AsyncStorage from '@react-native-async-storage/async-storage'
import { waitFor } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: {}, ApiError: class extends Error {} }))

import { chattedKey, chattedStore, useChatted } from '../src/matches/chattedStore'
import { useMatches } from '../src/matches/matchesStore'
import { installSessionReset, isPerWalletQuery } from '../src/state/sessionReset'
import { useStore } from '../src/state/store'

describe('session reset', () => {
  let off: () => void = () => {}
  const queryClient = { resetQueries: vi.fn() }
  beforeEach(async () => {
    queryClient.resetQueries.mockClear()
    await AsyncStorage.clear()
    useStore.setState({ ...useStore.getInitialState(), wallet: 'W1', jwt: 'j' }, true)
    useMatches.setState({ byMint: { M: {} as never }, network: 'devnet' })
    useChatted.setState({ wallet: 'W1', mints: { M: true } })
    off = installSessionReset(queryClient)
  })
  afterEach(() => off())

  it('logout clears matches and chatted mints', () => {
    useStore.getState().logout()
    expect(useMatches.getState().byMint).toEqual({})
    expect(useMatches.getState().network).toBeNull()
    expect(useChatted.getState().mints).toEqual({})
  })

  it('switching wallets clears them too', () => {
    useStore.getState().setSession('j2', 'W2')
    expect(useMatches.getState().byMint).toEqual({})
    expect(useChatted.getState().wallet).toBeNull()
  })

  it('logout and wallet switches clear the react-query cache (no stale P&L / leaderboard rows)', () => {
    useStore.getState().setSession('j2', 'W2')
    expect(queryClient.resetQueries).toHaveBeenCalledTimes(1)
    useStore.getState().logout()
    expect(queryClient.resetQueries).toHaveBeenCalledTimes(2)
  })

  it('the reset keeps the wallet provider queries (its account must not go stale after a wallet switch)', () => {
    expect(isPerWalletQuery({ queryKey: ['seeker-authorization', 'solana:mainnet'] })).toBe(false)
    expect(isPerWalletQuery({ queryKey: ['wallet-backend'] })).toBe(false)
    expect(isPerWalletQuery({ queryKey: ['leaderboard', 'devnet'] })).toBe(true)
  })

  it('unrelated store changes keep them', () => {
    useStore.getState().setPresetUsd(5)
    expect(queryClient.resetQueries).not.toHaveBeenCalled()
    expect(Object.keys(useMatches.getState().byMint)).toEqual(['M'])
    expect(useChatted.getState().mints).toEqual({ M: true })
  })

  it('a new wallet (sign-in, switch, or hydration) loads its persisted chatted mints', async () => {
    await AsyncStorage.setItem(chattedKey('W2'), JSON.stringify(['C1']))
    useStore.getState().setSession('j2', 'W2')
    await waitFor(() => expect(chattedStore.has('C1')).toBe(true))
    expect(useChatted.getState().wallet).toBe('W2')
  })

  it('logout loads nothing', async () => {
    useStore.getState().logout()
    await new Promise((r) => setTimeout(r, 10))
    expect(useChatted.getState()).toEqual({ wallet: null, mints: {} })
  })
})

describe('session reset at startup', () => {
  it('loads the chatted mints of a wallet that is already signed in when installed', async () => {
    await AsyncStorage.clear()
    await AsyncStorage.setItem(chattedKey('W9'), JSON.stringify(['X']))
    useChatted.setState({ wallet: null, mints: {} })
    useStore.setState({ ...useStore.getInitialState(), wallet: 'W9', jwt: 'j' }, true)
    const off = installSessionReset()
    try {
      await waitFor(() => expect(chattedStore.has('X')).toBe(true))
    } finally {
      off()
    }
  })
})
