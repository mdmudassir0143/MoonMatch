import type { MatchRow } from '@moonmatch/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ api: { matches: vi.fn() } }))
vi.mock('../src/api', () => ({ api: m.api }))

import { opensProfileInstead, useMatches } from '../src/matches/matchesStore'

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
    useMatches.setState(useMatches.getInitialState(), true)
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

describe('matched cards in the deck', () => {
  beforeEach(() => useMatches.setState(useMatches.getInitialState(), true))

  it('a Like or Crush on an already matched token opens its profile instead of signing again', () => {
    useMatches.getState().add(row('a'))
    expect(opensProfileInstead('a', 'right')).toBe(true)
    expect(opensProfileInstead('a', 'up')).toBe(true)
    // Pass still just passes.
    expect(opensProfileInstead('a', 'left')).toBe(false)
    expect(opensProfileInstead('b', 'right')).toBe(false)
  })
})
