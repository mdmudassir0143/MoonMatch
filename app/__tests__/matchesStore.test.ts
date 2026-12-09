import type { MatchRow } from '@moonmatch/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ api: { matches: vi.fn() } }))
vi.mock('../src/api', () => ({ api: m.api }))

import { useSwipeProgress } from '../src/deck/swipeProgress'
import {
  MATCHES_TIMEOUT_MS,
  matchedSwipeAction,
  resetMatches,
  resolveMatchedSwipe,
  resolveMatchedSwipeTracked,
  sortedMatches,
  useMatches,
} from '../src/matches/matchesStore'

const row = (mint: string, over: Partial<MatchRow> = {}): MatchRow => ({
  mint,
  symbol: mint.toUpperCase(),
  imageUrl: null,
  network: 'devnet',
  deck: 'fresh',
  kind: 'like',
  signature: `sig-${mint}`,
  swipedAt: '2026-12-01T00:00:00Z',
  entryPriceUsd: 1,
  currentPriceUsd: 1.5,
  changePct: 50,
  usdAmount: null,
  ...over,
})

describe('matchesStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetMatches()
  })

  it('load(network) fills byMint from /matches (earliest row per mint) and replaces the previous network', async () => {
    m.api.matches.mockResolvedValueOnce({
      matches: [row('a', { swipedAt: '2026-12-02T00:00:00Z', entryPriceUsd: 2 }), row('a'), row('b')],
    })
    await useMatches.getState().load('devnet')
    expect(m.api.matches).toHaveBeenCalledWith('devnet')
    expect(Object.keys(useMatches.getState().byMint).sort()).toEqual(['a', 'b'])
    expect(useMatches.getState().byMint.a.entryPriceUsd).toBe(1)
    expect(useMatches.getState().network).toBe('devnet')

    m.api.matches.mockResolvedValueOnce({ matches: [row('c', { network: 'mainnet' })] })
    await useMatches.getState().load('mainnet')
    expect(Object.keys(useMatches.getState().byMint)).toEqual(['c'])
  })

  it('keeps the exes of the loaded network; an older worker without exes reads as none; reset clears them', async () => {
    const ex = {
      mint: 'x',
      symbol: 'X',
      imageUrl: null,
      tier: null,
      investedUsd: 5,
      realizedPnlUsd: 1,
      realizedPnlPct: 20,
      closedAt: '2026-12-01T00:00:00Z',
      reason: 'breakup' as const,
    }
    m.api.matches.mockResolvedValueOnce({ matches: [row('a')], exes: [ex] })
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().exes).toEqual([ex])
    m.api.matches.mockResolvedValueOnce({ matches: [row('c', { network: 'mainnet' })] })
    await useMatches.getState().load('mainnet')
    expect(useMatches.getState().exes).toEqual([])
    m.api.matches.mockResolvedValueOnce({ matches: [], exes: [ex] })
    await useMatches.getState().load('devnet')
    resetMatches()
    expect(useMatches.getState().exes).toEqual([])
  })

  it('a failed load keeps what was there', async () => {
    useMatches.getState().add(row('a'))
    m.api.matches.mockRejectedValueOnce(new Error('offline'))
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().isMatched('a')).toBe(true)
  })

  it('add / remove / isMatched', () => {
    const s = useMatches.getState()
    expect(s.isMatched('a')).toBe(false)
    s.add(row('a'))
    expect(useMatches.getState().isMatched('a')).toBe(true)
    // An existing (earlier) match is kept rather than overwritten by a later row.
    s.add(row('a', { entryPriceUsd: 9 }))
    expect(useMatches.getState().byMint.a.entryPriceUsd).toBe(1)
    s.remove('a')
    expect(useMatches.getState().isMatched('a')).toBe(false)
  })

  it('a stale load response does not clobber a newer network load', async () => {
    let resolveDevnet: (v: { matches: MatchRow[] }) => void = () => {}
    m.api.matches
      .mockReturnValueOnce(new Promise((r) => (resolveDevnet = r)))
      .mockResolvedValueOnce({ matches: [row('m', { network: 'mainnet' })] })
    const first = useMatches.getState().load('devnet')
    await useMatches.getState().load('mainnet')
    resolveDevnet({ matches: [row('d')] })
    await first
    expect(Object.keys(useMatches.getState().byMint)).toEqual(['m'])
  })
})

describe('matchesStore details', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    resetMatches()
  })

  it('load keeps isSuper (any super row for the mint)', async () => {
    m.api.matches.mockResolvedValueOnce({
      matches: [row('a'), row('a', { kind: 'super', swipedAt: '2026-12-03T00:00:00Z' }), row('b')],
    })
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().byMint.a.isSuper).toBe(true)
    expect(useMatches.getState().byMint.b.isSuper).toBe(false)
  })

  it('add ignores rows for a network other than the loaded one', async () => {
    m.api.matches.mockResolvedValueOnce({ matches: [] })
    await useMatches.getState().load('devnet')
    useMatches.getState().add(row('x', { network: 'mainnet' }))
    expect(useMatches.getState().isMatched('x')).toBe(false)
    useMatches.getState().add(row('y'))
    expect(useMatches.getState().isMatched('y')).toBe(true)
  })

  it('an unknown entry price is stored as null, not 0', () => {
    useMatches.getState().add({ ...row('a'), entryPriceUsd: null })
    expect(useMatches.getState().byMint.a.entryPriceUsd).toBeNull()
  })

  it('a Crush that upgrades an existing plain like marks the match super', () => {
    useMatches.getState().add(row('a'))
    useMatches.getState().add(row('a', { kind: 'super', entryPriceUsd: 9 }))
    expect(useMatches.getState().byMint.a).toMatchObject({ isSuper: true, entryPriceUsd: 1 })
  })

  it('ensureLoaded shares one in-flight load and is a no-op once loaded', async () => {
    let resolve: (v: { matches: MatchRow[] }) => void = () => {}
    m.api.matches.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const a = useMatches.getState().ensureLoaded('devnet')
    const b = useMatches.getState().ensureLoaded('devnet')
    resolve({ matches: [row('a')] })
    await Promise.all([a, b])
    expect(m.api.matches).toHaveBeenCalledTimes(1)
    await useMatches.getState().ensureLoaded('devnet')
    expect(m.api.matches).toHaveBeenCalledTimes(1)
    expect(useMatches.getState().isMatched('a')).toBe(true)
  })

  it('ensureLoaded gives up after the timeout so a slow /matches never blocks a swipe', async () => {
    vi.useFakeTimers()
    m.api.matches.mockReturnValueOnce(new Promise(() => {}))
    let done = false
    const p = useMatches
      .getState()
      .ensureLoaded('devnet')
      .then(() => (done = true))
    await vi.advanceTimersByTimeAsync(1999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await p
    expect(done).toBe(true)
  })
})

describe('matched cards in the deck', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    resetMatches()
  })

  it('Pass always passes; unmatched tokens swipe normally', () => {
    useMatches.getState().add(row('a'))
    expect(matchedSwipeAction('a', 'left')).toBe('swipe')
    expect(matchedSwipeAction('b', 'right')).toBe('swipe')
    expect(matchedSwipeAction('b', 'up')).toBe('swipe')
  })

  it('Like on any matched token opens the profile instead of signing again', () => {
    useMatches.getState().add(row('a'))
    expect(matchedSwipeAction('a', 'right')).toBe('profile')
    resetMatches()
    useMatches.getState().add(row('m', { network: 'mainnet' }))
    expect(matchedSwipeAction('m', 'right')).toBe('profile')
  })

  it('Crush on a matched Practice plain like proceeds (on-chain upgrade to super)', () => {
    useMatches.getState().add(row('a'))
    expect(matchedSwipeAction('a', 'up')).toBe('swipe')
  })

  it('Crush on a matched Practice super opens the profile', () => {
    useMatches.getState().add(row('a', { kind: 'super' }))
    expect(matchedSwipeAction('a', 'up')).toBe('profile')
  })

  it('Crush on any matched Real token opens the profile', () => {
    useMatches.getState().add(row('m', { network: 'mainnet' }))
    expect(matchedSwipeAction('m', 'up')).toBe('profile')
  })

  it('resolveMatchedSwipe waits for this network to load before deciding', async () => {
    let resolve: (v: { matches: MatchRow[] }) => void = () => {}
    m.api.matches.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const decision = resolveMatchedSwipe('a', 'right', 'devnet')
    resolve({ matches: [row('a')] })
    expect(await decision).toBe('profile')
  })

  it('resolveMatchedSwipe never loads for a Pass', async () => {
    expect(await resolveMatchedSwipe('a', 'left', 'devnet')).toBe('swipe')
    expect(m.api.matches).not.toHaveBeenCalled()
  })
})

describe('matches list fields (one source of truth for the Matches tab)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    resetMatches()
  })

  it('load keeps the list fields (symbol, image, current price, change) and stores an unknown entry price as null', async () => {
    m.api.matches.mockResolvedValueOnce({
      matches: [row('a', { symbol: 'AAA', imageUrl: 'https://x/a.png' }), row('z', { entryPriceUsd: 0 })],
    })
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().byMint.a).toMatchObject({
      symbol: 'AAA',
      imageUrl: 'https://x/a.png',
      currentPriceUsd: 1.5,
      changePct: 50,
    })
    expect(useMatches.getState().byMint.z.entryPriceUsd).toBeNull()
    expect(useMatches.getState().byMint.z.changePct).toBeNull()
  })

  it('add fills a missing change from the entry and current prices', () => {
    useMatches.getState().add(row('a', { entryPriceUsd: 2, currentPriceUsd: 2, changePct: null }))
    expect(useMatches.getState().byMint.a.changePct).toBe(0)
  })

  it('sortedMatches lists newest first', () => {
    useMatches.getState().add(row('old', { swipedAt: '2026-12-01T00:00:00Z' }))
    useMatches.getState().add(row('new', { swipedAt: '2026-12-05T00:00:00Z' }))
    useMatches.getState().add(row('mid', { swipedAt: '2026-12-03T00:00:00Z' }))
    expect(sortedMatches(useMatches.getState().byMint).map((e) => e.mint)).toEqual(['new', 'mid', 'old'])
  })

  it('a failed load is remembered for that network until a load succeeds', async () => {
    m.api.matches.mockRejectedValueOnce(new Error('offline'))
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().failedFor).toBe('devnet')
    m.api.matches.mockResolvedValueOnce({ matches: [] })
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().failedFor).toBeNull()
  })
})

describe('resolveMatchedSwipeTracked (deck "Checking…" state)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    resetMatches()
    useSwipeProgress.getState().clear()
  })

  it('tracks the swipe (step null = "Checking…") while the matched check waits, then clears', async () => {
    let resolve: (v: { matches: MatchRow[] }) => void = () => {}
    m.api.matches.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const decision = resolveMatchedSwipeTracked('a', 'right', 'devnet')
    expect(useSwipeProgress.getState()).toMatchObject({ mint: 'a', step: null })
    resolve({ matches: [row('a')] })
    expect(await decision).toBe('profile')
    expect(useSwipeProgress.getState().mint).toBeNull()
  })

  it('clears when the check throws', async () => {
    const spy = vi.spyOn(useMatches.getState(), 'ensureLoaded').mockRejectedValueOnce(new Error('boom'))
    await expect(resolveMatchedSwipeTracked('a', 'up', 'devnet')).rejects.toThrow('boom')
    expect(useSwipeProgress.getState().mint).toBeNull()
    spy.mockRestore()
  })

  it('a Pass is never tracked', async () => {
    expect(await resolveMatchedSwipeTracked('a', 'left', 'devnet')).toBe('swipe')
    expect(useSwipeProgress.getState().mint).toBeNull()
  })
})

describe('load readiness across mode toggles', () => {
  beforeEach(() => {
    resetMatches()
    m.api.matches.mockReset()
  })

  it('A to B to A resolves with the current mode loaded, not a discarded result', async () => {
    const gates: Record<string, (v: unknown) => void> = {}
    m.api.matches.mockImplementation((n: string) => new Promise((r) => (gates[n] = r)))
    const a = useMatches.getState().load('devnet')
    void useMatches.getState().load('mainnet')
    const a2 = useMatches.getState().load('devnet')
    await Promise.resolve()
    await Promise.resolve()
    gates.devnet({ matches: [row('x')] })
    await Promise.all([a, a2])
    expect(useMatches.getState().network).toBe('devnet')
    expect(useMatches.getState().byMint.x).toBeTruthy()
    gates.mainnet({ matches: [] })
    await Promise.resolve()
    expect(useMatches.getState().network).toBe('devnet')
  })

  it("another mode's failure never marks this mode failed", async () => {
    m.api.matches.mockRejectedValueOnce(new Error('x'))
    await useMatches.getState().load('devnet')
    expect(useMatches.getState().failedFor).toBe('devnet')
    m.api.matches.mockImplementationOnce(() => new Promise(() => {}))
    void useMatches.getState().load('mainnet')
    expect(useMatches.getState().failedFor).toBeNull()
  })

  it('a hung request marks only its own mode failed after the timeout', async () => {
    vi.useFakeTimers()
    try {
      m.api.matches.mockImplementation(() => new Promise(() => {}))
      const p = useMatches.getState().load('devnet')
      await vi.advanceTimersByTimeAsync(MATCHES_TIMEOUT_MS + 10)
      await p
      expect(useMatches.getState().failedFor).toBe('devnet')
    } finally {
      vi.useRealTimers()
    }
  })
})
