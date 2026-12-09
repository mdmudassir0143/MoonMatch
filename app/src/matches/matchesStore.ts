import type { ExRow, MatchRow, Network } from '@moonmatch/shared'
import { create } from 'zustand'
import { api } from '../api'
import { groupByMint } from '../deck/matchRows'
import { useSwipeProgress } from '../deck/swipeProgress'

/** One match per mint: the earliest entry; `isSuper` if any row for the mint was a Crush. */
export interface MatchEntry extends Omit<MatchRow, 'entryPriceUsd'> {
  /** null when the entry price is unknown (never 0). */
  entryPriceUsd: number | null
  isSuper: boolean
}

/**
 * The user's matches on one network, keyed by mint: the single source of truth for the deck's
 * matched marks, the Matches tab list, the Me tab's local stats, profile and chat. Loaded from
 * /matches on deck / Matches / You focus and pull-to-refresh; updated after each recorded match
 * (add), break-up or 100% sell (remove) and re-match.
 */
interface MatchesState {
  byMint: Record<string, MatchEntry>
  /** Closed dates of the loaded network (Matches tab "Exes"), newest first, as /matches sent them. */
  exes: ExRow[]
  /** The network `byMint` was successfully loaded for; null until a load succeeds. */
  network: Network | null
  /** The network whose last load failed (cleared by the next successful load). */
  failedFor: Network | null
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

/** % change since the match, when both prices are known. */
const changeOf = (entry: number | null, current: number | null) =>
  entry !== null && entry > 0 && current !== null ? (current / entry - 1) * 100 : null

/** One entry per mint (earliest entry price, never 0) from raw /matches rows. */
export function toEntries(rows: MatchRow[]): MatchEntry[] {
  return groupByMint(rows).map((r) => {
    const entryPriceUsd = r.entryPriceUsd > 0 ? r.entryPriceUsd : null
    return { ...r, entryPriceUsd, changePct: r.changePct ?? changeOf(entryPriceUsd, r.currentPriceUsd) }
  })
}

/** The Matches tab order: newest match first. */
export function sortedMatches(byMint: Record<string, MatchEntry>): MatchEntry[] {
  return Object.values(byMint).sort((a, b) => (Date.parse(b.swipedAt) || 0) - (Date.parse(a.swipedAt) || 0))
}

/** Bumped by `resetMatches`: results of loads started before a reset are dropped. */
let loadSeq = 0
/** The network most recently asked for; only its result may be applied (A, B, A applies A's). */
let latest: Network | null = null
const inFlight = new Map<Network, Promise<void>>()
/** A /matches request that hangs longer than this counts as failed for its mode (the deck then fails open). */
export const MATCHES_TIMEOUT_MS = 8000

export const useMatches = create<MatchesState>((set, get) => ({
  byMint: {},
  exes: [],
  network: null,
  failedFor: null,
  load: (network) => {
    latest = network
    // Another mode's failure never counts for this one; this load decides its own readiness.
    if (get().failedFor !== null) set({ failedFor: null })
    const existing = inFlight.get(network)
    if (existing) return existing
    const seq = loadSeq
    // Never show the other network's matches while this one loads.
    if (get().network !== null && get().network !== network) set({ byMint: {}, exes: [], network: null })
    const current = () => seq === loadSeq && latest === network
    let timer: ReturnType<typeof setTimeout> | undefined
    const self: { p?: Promise<void> } = {}
    const p = (async () => {
      const fetched = Promise.resolve()
        .then(() => api.matches(network))
        .then(({ matches, exes }) => {
          if (!current()) return
          const byMint: Record<string, MatchEntry> = {}
          for (const r of toEntries(matches)) byMint[r.mint] = r
          set({ byMint, exes: exes ?? [], network, failedFor: null })
        })
        .catch(() => {
          // Keep what we have; the next focus retries.
          if (current() && get().network !== network) set({ failedFor: network })
        })
      const timedOut = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          if (current() && get().network !== network) set({ failedFor: network })
          resolve()
        }, MATCHES_TIMEOUT_MS)
      })
      try {
        await Promise.race([fetched, timedOut])
      } finally {
        clearTimeout(timer)
        if (inFlight.get(network) === self.p) inFlight.delete(network)
      }
    })()
    self.p = p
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
    const entry: MatchEntry = {
      ...row,
      changePct: row.changePct ?? changeOf(row.entryPriceUsd, row.currentPriceUsd),
      isSuper: row.isSuper ?? row.kind === 'super',
    }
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
  latest = null
  inFlight.clear()
  useMatches.setState({ byMint: {}, exes: [], network: null, failedFor: null })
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

/**
 * `resolveMatchedSwipe` for the deck: while the matched check waits, the swipe is tracked so the
 * pending overlay shows its "Checking…" row. Cleared on every exit path (the like itself then tracks
 * its own progress).
 */
export async function resolveMatchedSwipeTracked(
  mint: string,
  dir: 'left' | 'right' | 'up',
  network: Network,
): Promise<MatchedSwipe> {
  if (dir === 'left') return 'swipe'
  useSwipeProgress.getState().start(mint)
  try {
    return await resolveMatchedSwipe(mint, dir, network)
  } finally {
    useSwipeProgress.getState().clear(mint)
  }
}
