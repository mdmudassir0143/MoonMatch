import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      public detail?: string,
    ) {
      super(`${status} ${code}`)
    }
  }
  return { ApiError, api: { recordSwipe: vi.fn(), me: vi.fn() } }
})
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: m.ApiError }))

import { useStore } from '../src/state/store'
import { enqueuePendingSwipe, flushPendingSwipes, loadPendingSwipes, MAX_AGE_MS } from '../src/deck/pendingSwipes'

const NOW = 1_000_000_000
const entry = (signature: string, age = 0) => ({
  signature,
  network: 'devnet' as const,
  mint: 'M',
  deck: 'fresh' as const,
  kind: 'like' as const,
  createdAt: NOW - age,
})

describe('pending swipe queue', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await AsyncStorage.clear()
    m.api.me.mockResolvedValue({})
    useStore.setState({ wallet: 'W1' })
  })

  it('dedupes by signature', async () => {
    await enqueuePendingSwipe(entry('a'))
    await enqueuePendingSwipe(entry('a'))
    expect(await loadPendingSwipes()).toHaveLength(1)
  })

  it('a queued Real sell keeps its percent when flushed', async () => {
    await enqueuePendingSwipe({ ...entry('sell'), network: 'mainnet', side: 'sell', percent: 100, wallet: 'W1' })
    m.api.recordSwipe.mockResolvedValue({ recorded: true })
    await flushPendingSwipes(() => NOW)
    expect(m.api.recordSwipe).toHaveBeenCalledWith(
      expect.objectContaining({ signature: 'sell', side: 'sell', percent: 100 }),
    )
    expect(m.api.recordSwipe.mock.calls[0][0]).not.toHaveProperty('wallet')
  })

  it('drops expired entries and 400s, keeps transient failures, removes successes', async () => {
    for (const e of [entry('old', MAX_AGE_MS + 1), entry('bad'), entry('dup'), entry('flaky'), entry('ok')])
      await enqueuePendingSwipe(e)
    m.api.recordSwipe.mockImplementation(async (b: { signature: string }) => {
      if (b.signature === 'bad') throw new m.ApiError(400, 'verification_failed', 'tx_too_old')
      if (b.signature === 'dup') throw new m.ApiError(400, 'verification_failed', 'already_recorded')
      if (b.signature === 'flaky') throw new m.ApiError(503, 'verification_unavailable')
      return { recorded: true }
    })
    await flushPendingSwipes(() => NOW)
    expect((await loadPendingSwipes()).map((e) => e.signature)).toEqual(['flaky'])
    expect(m.api.recordSwipe).not.toHaveBeenCalledWith(expect.objectContaining({ signature: 'old' }))
    expect(m.api.me).toHaveBeenCalled()
  })

  it('keeps entries of another wallet without sending, retries tx_not_found', async () => {
    await enqueuePendingSwipe({ ...entry('other'), wallet: 'W2' })
    await enqueuePendingSwipe({ ...entry('mine'), wallet: 'W1' })
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(400, 'verification_failed', 'tx_not_found'))
    await flushPendingSwipes(() => NOW)
    expect(m.api.recordSwipe).toHaveBeenCalledTimes(1)
    expect((await loadPendingSwipes()).map((e) => e.signature)).toEqual(['other', 'mine'])
  })
})
