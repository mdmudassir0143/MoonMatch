import type { MatchRow, Network } from '@moonmatch/shared'
import { create } from 'zustand'
import { api } from '../api'
import { groupByMint } from '../deck/matchRows'

/**
 * The user's matches on the current network, keyed by mint (earliest entry per mint).
 * Loaded from /matches on deck focus, updated after each recorded match.
 */
interface MatchesState {
  byMint: Record<string, MatchRow>
  network: Network | null
  load: (network: Network) => Promise<void>
  /** Keeps an existing (earlier) match for the mint. */
  add: (row: MatchRow) => void
  remove: (mint: string) => void
  isMatched: (mint: string) => boolean
}

let loadSeq = 0

export const useMatches = create<MatchesState>((set, get) => ({
  byMint: {},
  network: null,
  load: async (network) => {
    const seq = ++loadSeq
    // Never show the other network's matches while this one loads.
    if (get().network !== null && get().network !== network) set({ byMint: {}, network })
    try {
      const { matches } = await api.matches(network)
      if (seq !== loadSeq) return
      const byMint: Record<string, MatchRow> = {}
      for (const { isSuper: _s, ...r } of groupByMint(matches)) byMint[r.mint] = r
      set({ byMint, network })
    } catch {
      // Keep what we have; the next focus retries.
    }
  },
  add: (row) => {
    if (get().byMint[row.mint]) return
    set((s) => ({ byMint: { ...s.byMint, [row.mint]: row } }))
  },
  remove: (mint) =>
    set((s) => {
      const { [mint]: _gone, ...rest } = s.byMint
      return { byMint: rest }
    }),
  isMatched: (mint) => mint in get().byMint,
}))

/** A Like / Crush on a token you already matched opens its profile instead of signing again. */
export const opensProfileInstead = (mint: string, dir: 'left' | 'right' | 'up') =>
  dir !== 'left' && useMatches.getState().isMatched(mint)
