import type { MatchRow, Network } from '@moonmatch/shared'
import { create } from 'zustand'
import { api } from '../api'
import { groupByMint } from '../deck/matchRows'

/** One match per mint: the earliest entry; `isSuper` if any row for the mint was a Crush. */
export interface MatchEntry extends Omit<MatchRow, 'entryPriceUsd'> {
  /** null when the entry price is unknown (never 0). */
  entryPriceUsd: number | null
  isSuper: boolean
}

/**
 * The user's matches on one network, keyed by mint. Loaded from /matches on deck focus,
 * updated after each recorded match.
 */
interface MatchesState {
  byMint: Record<string, MatchEntry>
  /** The network `byMint` was successfully loaded for; null until a load succeeds. */
  network: Network | null
  load: (network: Network) => Promise<void>
  /**
   * Resolves once `network` is loaded (reusing a load already in flight), or after `timeoutMs`
   * either way, so a slow /matches never blocks a swipe for long.
   */
  ensureLoaded: (network: Network, timeoutMs?: number) => Promise<void>
  /** Keeps an existing (earlier) match; ignores rows for a network other than the loaded one. */
  add: (row: Omit<MatchEntry, 'isSuper'> & { isSuper?: boolean }) => void
  remove: (mint: string) => void
  isMatched: (mint: string) => boolean
}

export const ENSURE_LOADED_TIMEOUT_MS = 2000

let loadSeq = 0
const inFlight = new Map<Network, Promise<void>>()

export const useMatches = create<MatchesState>((set, get) => ({
  byMint: {},
  network: null,
  load: (network) => {
    const existing = inFlight.get(network)
    if (existing) return existing
    const seq = ++loadSeq
    // Never show the other network's matches while this one loads.
    if (get().network !== null && get().network !== network) set({ byMint: {}, network: null })
    const p = (async () => {
      try {
        const { matches } = await api.matches(network)
        if (seq !== loadSeq) return
        const byMint: Record<string, MatchEntry> = {}
        for (const r of groupByMint(matches)) byMint[r.mint] = r
        set({ byMint, network })
      } catch {
        // Keep what we have; the next focus retries.
      } finally {
        inFlight.delete(network)
      }
    })()
    inFlight.set(network, p)
    return p
  },
  ensureLoaded: async (network, timeoutMs = ENSURE_LOADED_TIMEOUT_MS) => {
    if (get().network === network && !inFlight.has(network)) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
    try {
      await Promise.race([get().load(network), timeout])
    } finally {
      clearTimeout(timer)
    }
  },
  add: (row) => {
    const s = get()
    if (s.network !== null && row.network !== s.network) return
    const existing = s.byMint[row.mint]
    if (existing) {
      // A Crush that upgraded an earlier plain like makes the match super; nothing else changes.
      if ((row.isSuper || row.kind === 'super') && !existing.isSuper) {
        set((st) => ({ byMint: { ...st.byMint, [row.mint]: { ...existing, isSuper: true } } }))
      }
      return
    }
    const entry: MatchEntry = { ...row, isSuper: row.isSuper ?? row.kind === 'super' }
    set((st) => ({ byMint: { ...st.byMint, [row.mint]: entry } }))
  },
  remove: (mint) =>
    set((s) => {
      const { [mint]: _gone, ...rest } = s.byMint
      return { byMint: rest }
    }),
  isMatched: (mint) => mint in get().byMint,
}))

/** Forget everything (sign-out, tests), including loads still in flight. */
export function resetMatches() {
  loadSeq++
  inFlight.clear()
  useMatches.setState({ byMint: {}, network: null })
}

export type MatchedSwipe = 'swipe' | 'profile'

/**
 * What a swipe on this mint should do, given what is already matched:
 * - Pass always passes; an unmatched token swipes normally.
 * - Like on a matched token opens its profile (never signs again).
 * - Crush on a matched Practice (devnet) plain like proceeds: it upgrades that like to super on-chain.
 * - Crush on a matched super, or on any matched Real (mainnet) token, opens the profile.
 */
export function matchedSwipeAction(mint: string, dir: 'left' | 'right' | 'up'): MatchedSwipe {
  if (dir === 'left') return 'swipe'
  const entry = useMatches.getState().byMint[mint]
  if (!entry) return 'swipe'
  if (dir === 'up' && entry.network === 'devnet' && !entry.isSuper) return 'swipe'
  return 'profile'
}

/** Waits (≤ 2 s) for this network's matches, then decides like `matchedSwipeAction`. */
export async function resolveMatchedSwipe(
  mint: string,
  dir: 'left' | 'right' | 'up',
  network: Network,
): Promise<MatchedSwipe> {
  if (dir === 'left') return 'swipe'
  await useMatches.getState().ensureLoaded(network)
  return matchedSwipeAction(mint, dir)
}
