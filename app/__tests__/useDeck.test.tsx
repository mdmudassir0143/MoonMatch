import type { TokenCard } from '@moonmatch/shared'
import { DEFAULT_DEALBREAKERS } from '@moonmatch/shared'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ deck: vi.fn(), chart: vi.fn() }))
vi.mock('../src/api', () => ({ api }))

import { useDeck } from '../src/deck/useDeck'

const card = (mint: string) => ({ mint, poolAddress: 'p' }) as TokenCard

describe('useDeck', () => {
  beforeEach(() => {
    api.deck.mockReset()
    api.chart.mockReset().mockResolvedValue({ points: [] })
  })

  it('stops after a bounded number of all-duplicate pages and offers loadMore instead of spinning', async () => {
    api.deck.mockImplementation(async (_d: string, cursor: string | null) => {
      if (!cursor) return { cards: [card('a')], nextCursor: 'c1' }
      return { cards: [card('a')], nextCursor: 'c-more' }
    })
    const { result } = await renderHook(() => useDeck('fresh', DEFAULT_DEALBREAKERS))
    await waitFor(() => expect(result.current.cards).toHaveLength(1))
    await act(async () => result.current.removeTop('a'))
    const before = api.deck.mock.calls.length
    await act(async () => result.current.loadMore())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    // One user action fetches at most 5 pages, then stops with an empty, not-done list.
    expect(api.deck.mock.calls.length - before).toBe(5)
    expect(result.current.cards).toHaveLength(0)
    expect(result.current.done).toBe(false)
    await act(async () => result.current.loadMore())
    await waitFor(() => expect(api.deck.mock.calls.length - before).toBe(10))
  })

  it('keeps fetching past empty pages until fresh cards arrive', async () => {
    let n = 0
    api.deck.mockImplementation(async () => {
      n++
      return n < 4 ? { cards: [], nextCursor: `c${n}` } : { cards: [card('z')], nextCursor: null }
    })
    const { result } = await renderHook(() => useDeck('fresh', DEFAULT_DEALBREAKERS))
    await waitFor(() => expect(result.current.cards.map((c) => c.mint)).toEqual(['z']))
    expect(result.current.done).toBe(true)
  })
})
