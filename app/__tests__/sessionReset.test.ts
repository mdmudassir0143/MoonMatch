import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: {}, ApiError: class extends Error {} }))

import { useChatted } from '../src/matches/chattedStore'
import { useMatches } from '../src/matches/matchesStore'
import { installSessionReset } from '../src/state/sessionReset'
import { useStore } from '../src/state/store'

describe('session reset', () => {
  let off: () => void = () => {}
  beforeEach(() => {
    useStore.setState({ ...useStore.getInitialState(), wallet: 'W1', jwt: 'j' }, true)
    useMatches.setState({ byMint: { M: {} as never }, network: 'devnet' })
    useChatted.setState({ wallet: 'W1', mints: { M: true } })
    off = installSessionReset()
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

  it('unrelated store changes keep them', () => {
    useStore.getState().setPresetUsd(5)
    expect(Object.keys(useMatches.getState().byMint)).toEqual(['M'])
    expect(useChatted.getState().mints).toEqual({ M: true })
  })
})
