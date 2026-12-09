import AsyncStorage from '@react-native-async-storage/async-storage'
import { PRACTICE, type DeckId, type Network, type SwipeKind, type Tier } from '@moonmatch/shared'
import { api, ApiError } from '../api'
import { refreshBankroll } from '../dates/bankrollStore'
import { useMatches } from '../matches/matchesStore'
import { useStore } from '../state/store'

const KEY = 'moonmatch.pendingSwipes'
/** The Worker rejects transactions older than 30 minutes; drop a little earlier. */
export const MAX_AGE_MS = 25 * 60 * 1000
export const RETRY_DELAYS_MS = [500, 1500, 3000]

export interface PendingSwipe {
  signature: string
  network: Network
  mint: string
  deck: DeckId
  kind: SwipeKind
  side?: 'buy' | 'sell'
  /** Real sells: share of the position sold, kept so a queued 100% sell still clears the match. */
  percent?: number
  /** Practice: dollars on this date (the Worker requires it on devnet). */
  usdAmount?: number
  tier?: Tier
  createdAt: number
  /** Session wallet that signed; entries are only sent while that wallet is signed in. */
  wallet?: string
}

export async function loadPendingSwipes(): Promise<PendingSwipe[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as PendingSwipe[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function save(list: PendingSwipe[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {})
}

export async function enqueuePendingSwipe(entry: PendingSwipe) {
  const list = await loadPendingSwipes()
  if (list.some((e) => e.signature === entry.signature)) return
  await save([...list, entry])
}

export const isAlreadyRecorded = (e: unknown) =>
  e instanceof ApiError && e.status === 400 && e.detail === 'already_recorded'

/** The tx may simply not be indexed/visible to the Worker yet. */
const RETRYABLE_400 = new Set(['tx_not_found', 'like_account_not_found'])
export const isTransient = (e: unknown) =>
  !(e instanceof ApiError) ||
  e.status === 401 ||
  // 409 conflict: a concurrent bankroll change; the Worker asks for a retry.
  e.status === 409 ||
  e.status >= 500 ||
  (e.status === 400 && e.detail !== undefined && RETRYABLE_400.has(e.detail))

export async function refreshMe() {
  try {
    useStore.getState().setMe(await api.me())
  } catch {
    // Non-fatal: the count self-corrects on the next fetch.
  }
}

/**
 * Retries queued records. Success and `already_recorded` remove an entry; a 400 or an expired entry is
 * dropped; transient failures stay for the next focus. Concurrent calls are collapsed.
 */
let flushing: Promise<void> | null = null
export function flushPendingSwipes(now: () => number = Date.now): Promise<void> {
  if (!flushing) {
    flushing = doFlush(now).finally(() => {
      flushing = null
    })
  }
  return flushing
}

async function doFlush(now: () => number) {
  const list = await loadPendingSwipes()
  if (list.length === 0) return
  const keep: PendingSwipe[] = []
  let recorded = false
  const session = useStore.getState().wallet
  for (const e of list) {
    if (now() - e.createdAt > MAX_AGE_MS) continue
    if (e.wallet && e.wallet !== session) {
      keep.push(e)
      continue
    }
    try {
      const { createdAt: _c, wallet: _w, ...rest } = e
      // Entries queued before dates had amounts: a devnet record needs one, so the like is saved as a Dinner date
      // (the Worker records it as a like only when the bankroll cannot pay).
      const body =
        rest.network === 'devnet' && rest.usdAmount === undefined
          ? { ...rest, usdAmount: PRACTICE.tiersUsd[1], tier: 'dinner' as const }
          : rest
      await api.recordSwipe(body)
      recorded = true
    } catch (err) {
      if (isAlreadyRecorded(err)) continue
      if (isTransient(err)) keep.push(e)
    }
  }
  await save(keep)
  if (recorded) {
    await refreshMe()
    // A queued date just landed: no stale cash or position.
    refreshBankroll()
    const network = useStore.getState().network
    void useMatches.getState().load(network)
  }
}
