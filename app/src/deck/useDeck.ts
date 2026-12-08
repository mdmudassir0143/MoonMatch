import type { Dealbreakers, DeckId, TokenCard } from '@moonmatch/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ChartPoint } from '../api'
import { mergeCards } from './mergeCards'

export type DeckStatus = 'loading' | 'ready' | 'error'
const PREFETCH = 3
const MAX_EMPTY_PAGES = 5

export function useDeck(deck: DeckId, dealbreakers: Dealbreakers) {
  const [cards, setCards] = useState<TokenCard[]>([])
  const [status, setStatus] = useState<DeckStatus>('loading')
  const [done, setDone] = useState(false)
  const [charts, setCharts] = useState<Record<string, ChartPoint[]>>({})
  const cursor = useRef<string | null>(null)
  const exhausted = useRef(false)
  const fetching = useRef(false)
  const seen = useRef(new Set<string>())
  const gen = useRef(0)
  const requested = useRef(new Set<string>())
  const filterKey = JSON.stringify(dealbreakers)

  const fetchPages = useCallback(
    async (reset: boolean) => {
      if (fetching.current && !reset) return
      const myGen = reset ? ++gen.current : gen.current
      fetching.current = true
      if (reset) {
        cursor.current = null
        exhausted.current = false
        seen.current = new Set()
        setCards([])
        setDone(false)
        setStatus('loading')
      }
      try {
        for (let page = 0; page < MAX_EMPTY_PAGES; page++) {
          if (exhausted.current) break
          const res = await api.deck(deck, cursor.current, dealbreakers)
          if (myGen !== gen.current) return
          cursor.current = res.nextCursor
          if (res.nextCursor === null) exhausted.current = true
          const fresh = res.cards.filter((c) => !seen.current.has(c.mint))
          fresh.forEach((c) => seen.current.add(c.mint))
          if (fresh.length) setCards((prev) => mergeCards(prev, fresh))
          if (fresh.length) break
        }
        if (exhausted.current) setDone(true)
        setStatus('ready')
      } catch {
        if (myGen === gen.current) setStatus('error')
      } finally {
        if (myGen === gen.current) fetching.current = false
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck, filterKey],
  )

  useEffect(() => {
    fetchPages(true)
  }, [fetchPages])

  const loadMore = useCallback(() => {
    if (!exhausted.current) void fetchPages(false)
  }, [fetchPages])

  const retry = useCallback(() => void fetchPages(cards.length === 0), [fetchPages, cards.length])

  const removeTop = useCallback((mint: string) => setCards((prev) => prev.filter((c) => c.mint !== mint)), [])
  const restore = useCallback(
    (card: TokenCard) => setCards((prev) => (prev.some((c) => c.mint === card.mint) ? prev : [card, ...prev])),
    [],
  )

  // Prefetch charts for the top card and the next 3.
  const head = cards.slice(0, PREFETCH + 1)
  const headKey = head.map((c) => c.mint).join(',')
  useEffect(() => {
    for (const c of head) {
      if (requested.current.has(c.mint)) continue
      requested.current.add(c.mint)
      api
        .chart(c.mint, c.poolAddress, 'hour')
        .then((r) => setCharts((prev) => ({ ...prev, [c.mint]: r.points })))
        .catch(() => requested.current.delete(c.mint))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headKey])

  return { cards, charts, status, done, loadMore, retry, removeTop, restore }
}
