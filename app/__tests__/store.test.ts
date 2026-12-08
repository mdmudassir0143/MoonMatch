import { DEFAULT_DEALBREAKERS } from '@moonmatch/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => {
  const mem = new Map<string, string>()
  return {
    getItemAsync: async (k: string) => mem.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => void mem.set(k, v),
    deleteItemAsync: async (k: string) => void mem.delete(k),
  }
})

import { useStore } from '../src/state/store'

describe('store', () => {
  beforeEach(() => {
    useStore.setState(useStore.getInitialState(), true)
  })

  it('has the documented defaults', () => {
    const s = useStore.getState()
    expect(s.jwt).toBeNull()
    expect(s.wallet).toBeNull()
    expect(s.network).toBe('devnet')
    expect(s.dealbreakers).toEqual(DEFAULT_DEALBREAKERS)
    expect(s.activeDeck).toBe('fresh')
    expect(s.presetUsd).toBe(1)
    expect(s.me).toBeNull()
  })

  it('logout clears jwt and wallet but keeps dealbreakers', () => {
    const custom = { ...DEFAULT_DEALBREAKERS, minLiquidityUsd: 123456 }
    const s = useStore.getState()
    s.setDealbreakers(custom)
    s.setSession('jwt-1', 'Wallet1')
    expect(useStore.getState().jwt).toBe('jwt-1')
    useStore.getState().logout()
    const after = useStore.getState()
    expect(after.jwt).toBeNull()
    expect(after.wallet).toBeNull()
    expect(after.dealbreakers).toEqual(custom)
  })
})

describe('hydration failure', () => {
  it('still hydrates with defaults and no jwt when storage reads throw', async () => {
    const SecureStore = await import('expo-secure-store')
    const spy = vi.spyOn(SecureStore, 'getItemAsync').mockRejectedValue(new Error('keystore invalidated'))
    useStore.setState({ ...useStore.getInitialState(), hydrated: false }, true)
    await useStore.persist.rehydrate()
    await new Promise((r) => setTimeout(r, 0))
    spy.mockRestore()
    const s = useStore.getState()
    expect(s.hydrated).toBe(true)
    expect(s.jwt).toBeNull()
    expect(s.network).toBe('devnet')
  })
})
