import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
    ) {
      super(`${status} ${code}`)
    }
  }
  return { ApiError, api: { addPracticeDate: vi.fn(), bankroll: vi.fn(), unmatch: vi.fn(), matches: vi.fn() } }
})

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: m.ApiError }))
vi.mock('../src/solana/sleep', () => ({ sleep: async () => {} }))

import { addPracticeDate, isRetryable, newRequestId, practiceBreakUp, practiceDateError } from '../src/dates/practice'
import { resetMatches, useMatches } from '../src/matches/matchesStore'
import { resetBankroll, useBankroll } from '../src/dates/bankrollStore'
import { addSpent, dailyRemainingUsd, spentTodayUsd } from '../src/dates/dailySpend'
import { copy } from '../src/copy'

const ok = { ok: true, match: {}, position: null, cashUsd: 900, replayed: false }

describe('newRequestId', () => {
  it('is 32 hex characters and fresh each time', () => {
    const a = newRequestId()
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(newRequestId()).not.toBe(a)
  })
})

describe('addPracticeDate', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends the amount, tier and request id', async () => {
    m.api.addPracticeDate.mockResolvedValue(ok)
    await addPracticeDate('M', { tier: 'dinner', usd: 50 }, 'req-123456')
    expect(m.api.addPracticeDate).toHaveBeenCalledWith('M', { usdAmount: 50, tier: 'dinner', requestId: 'req-123456' })
  })

  it('retries a transient failure with the SAME request id', async () => {
    m.api.addPracticeDate
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockRejectedValueOnce(new m.ApiError(409, 'conflict'))
      .mockResolvedValueOnce({ ...ok, replayed: true })
    const res = await addPracticeDate('M', { tier: 'coffee', usd: 10 }, 'req-abcdef', [1, 1, 1])
    expect(res.replayed).toBe(true)
    const ids = m.api.addPracticeDate.mock.calls.map((c) => c[1].requestId)
    expect(ids).toEqual(['req-abcdef', 'req-abcdef', 'req-abcdef'])
  })

  it('does not retry a 400 and gives up after the retries', async () => {
    m.api.addPracticeDate.mockRejectedValue(new m.ApiError(400, 'insufficient_bankroll'))
    await expect(addPracticeDate('M', { tier: 'coffee', usd: 10 }, 'req-abcdef', [1, 1])).rejects.toMatchObject({
      code: 'insufficient_bankroll',
    })
    expect(m.api.addPracticeDate).toHaveBeenCalledTimes(1)
    m.api.addPracticeDate.mockClear()
    m.api.addPracticeDate.mockRejectedValue(new m.ApiError(503, 'x'))
    await expect(addPracticeDate('M', { tier: 'coffee', usd: 10 }, 'req-abcdef', [1, 1])).rejects.toBeTruthy()
    expect(m.api.addPracticeDate).toHaveBeenCalledTimes(3)
  })

  it('a new attempt (no id passed) gets a new id', async () => {
    m.api.addPracticeDate.mockResolvedValue(ok)
    await addPracticeDate('M', { tier: 'coffee', usd: 10 })
    await addPracticeDate('M', { tier: 'coffee', usd: 10 })
    const [a, b] = m.api.addPracticeDate.mock.calls.map((c) => c[1].requestId)
    expect(a).not.toBe(b)
  })

  it('classifies errors', () => {
    expect(isRetryable(new m.ApiError(400, 'invalid_amount'))).toBe(false)
    expect(isRetryable(new m.ApiError(502, 'price_unavailable'))).toBe(true)
    expect(practiceDateError(new m.ApiError(400, 'insufficient_bankroll'))).toBe(copy.dating.notEnough)
    expect(practiceDateError(new m.ApiError(502, 'price_unavailable'))).toBe(copy.dating.priceUnavailable)
    expect(practiceDateError(new Error('x'))).toBe(copy.dating.anotherDateFailed)
  })
})

describe('bankroll store', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetBankroll()
  })

  it('loads once for concurrent callers', async () => {
    m.api.bankroll.mockResolvedValue({ cashUsd: 950 })
    const [a, b] = await Promise.all([useBankroll.getState().load(), useBankroll.getState().load()])
    expect(a).toEqual({ cashUsd: 950 })
    expect(b).toBe(a)
    expect(m.api.bankroll).toHaveBeenCalledTimes(1)
    expect(useBankroll.getState().status).toBe('ready')
  })

  it('a failed first load is an error and resolves null', async () => {
    m.api.bankroll.mockRejectedValue(new Error('x'))
    expect(await useBankroll.getState().load()).toBeNull()
    expect(useBankroll.getState().status).toBe('error')
  })

  it('a reset drops a load still in flight', async () => {
    let resolve: (v: unknown) => void = () => {}
    m.api.bankroll.mockReturnValue(new Promise((r) => (resolve = r)))
    const p = useBankroll.getState().load()
    resetBankroll()
    resolve({ cashUsd: 1 })
    await p
    expect(useBankroll.getState().bankroll).toBeNull()
  })
})

describe('daily spend', () => {
  const now = Date.parse('2026-12-09T12:00:00Z')
  it('adds up today for this wallet and starts over on a new UTC day or wallet', () => {
    let s = addSpent(null, 'W', 5, now)
    s = addSpent(s, 'W', 25, now)
    expect(spentTodayUsd(s, 'W', now)).toBe(30)
    expect(spentTodayUsd(s, 'X', now)).toBe(0)
    expect(spentTodayUsd(s, 'W', Date.parse('2026-12-10T00:00:01Z'))).toBe(0)
    expect(addSpent(s, 'W', 1, Date.parse('2026-12-10T01:00:00Z')).usd).toBe(1)
  })
  it('remaining = cap - spent today; unknown without me', () => {
    const s = addSpent(null, 'W', 30, now)
    expect(dailyRemainingUsd({ spend: { dailyCapUsd: 100 } } as never, s, 'W', now)).toBe(70)
    expect(dailyRemainingUsd(null, s, 'W', now)).toBeNull()
  })
  it("the Worker's spentTodayUsd wins when it is higher (rent, other devices)", () => {
    const s = addSpent(null, 'W', 30, now)
    const me = (spent: number) => ({ spend: { dailyCapUsd: 100 }, spentTodayUsd: spent }) as never
    expect(dailyRemainingUsd(me(42.5), s, 'W', now)).toBe(57.5)
    expect(dailyRemainingUsd(me(10), s, 'W', now)).toBe(70)
  })
})

describe('practiceBreakUp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetMatches()
    m.api.bankroll.mockResolvedValue(null)
  })

  it('removes the match and reloads the matches, so the new ex shows under Exes', async () => {
    const ex = {
      mint: 'M1',
      symbol: 'WIF',
      imageUrl: null,
      tier: null,
      investedUsd: 50,
      realizedPnlUsd: 10,
      realizedPnlPct: 20,
      closedAt: '2026-12-09T00:00:00Z',
      reason: 'breakup' as const,
    }
    m.api.unmatch.mockResolvedValue({ ok: true, creditedUsd: 60, cashUsd: 1010 })
    m.api.matches.mockResolvedValue({ matches: [], exes: [ex] })
    expect(await practiceBreakUp('M1', 'WIF')).toBe(60)
    expect(m.api.matches).toHaveBeenCalledWith('devnet')
    await vi.waitFor(() => expect(useMatches.getState().exes).toEqual([ex]))
  })
})
