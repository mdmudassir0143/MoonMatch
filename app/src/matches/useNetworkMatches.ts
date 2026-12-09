import type { ExRow, Network } from '@moonmatch/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { useStore } from '../state/store'
import { sortedMatches, toEntries, useMatches, type MatchEntry } from './matchesStore'

export type MatchesStatus = 'loading' | 'ready' | 'error'

interface Other {
  network: Network
  status: MatchesStatus
  items: MatchEntry[]
  exes: ExRow[]
}

const NO_EXES: ExRow[] = []

/**
 * The user's matches on `network`, newest first, and its exes (closed dates, newest first).
 * - The current mode's network reads the `useMatches` store (the single source of truth, so breaks-ups,
 *   100% sells and new matches show at once) and `reload` refreshes the store.
 * - The other mode's network (a cross-mode push link, the Hall of Flames' other segment) is a read-only
 *   load kept here: it never replaces the store, which always belongs to the current mode.
 * Loads whenever `focused` turns true (tabs stay mounted) and `enabled`.
 */
export function useNetworkMatches(network: Network, { focused = true, enabled = true } = {}) {
  const storeNetwork = useStore((s) => s.network)
  const foreign = network !== storeNetwork
  const byMint = useMatches((s) => s.byMint)
  const storeExes = useMatches((s) => s.exes)
  const loadedFor = useMatches((s) => s.network)
  const failedFor = useMatches((s) => s.failedFor)
  const [other, setOther] = useState<Other | null>(null)
  const seq = useRef(0)

  useEffect(
    () => () => {
      seq.current++
    },
    [],
  )

  /** One read-only load of `network`; the newest call wins. */
  const loadOther = useCallback((): Promise<void> => {
    const id = ++seq.current
    // Until this network's first answer, `other` belongs to another network and reads as 'loading'.
    return api.matches(network).then(
      ({ matches, exes }) => {
        if (id !== seq.current) return
        const items = sortedMatches(Object.fromEntries(toEntries(matches).map((e) => [e.mint, e])))
        setOther({ network, status: 'ready', items, exes: exes ?? [] })
      },
      () => {
        if (id !== seq.current) return
        // Keep a list already shown; only a first load turns into an error.
        setOther((o) =>
          o?.network === network && o.status === 'ready' ? o : { network, status: 'error', items: [], exes: [] },
        )
      },
    )
  }, [network])

  const reload = useCallback(
    (): Promise<void> => (foreign ? loadOther() : useMatches.getState().load(network)),
    [foreign, network, loadOther],
  )

  useEffect(() => {
    if (!focused || !enabled) return
    if (foreign) void loadOther()
    else void useMatches.getState().load(network)
  }, [focused, enabled, foreign, network, loadOther])

  const storeItems = useMemo(() => sortedMatches(byMint).filter((e) => e.network === network), [byMint, network])

  if (foreign) {
    const mine = other?.network === network ? other : null
    return {
      items: mine?.items ?? [],
      exes: mine?.exes ?? NO_EXES,
      status: mine?.status ?? 'loading',
      reload,
      foreign,
    } as const
  }
  const status: MatchesStatus = loadedFor === network ? 'ready' : failedFor === network ? 'error' : 'loading'
  const exes = loadedFor === network ? storeExes : NO_EXES
  return { items: storeItems, exes, status, reload, foreign } as const
}
