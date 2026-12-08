import type { DeckId, MatchRow, SwipeKind, TokenCard } from '@moonmatch/shared'
import { create } from 'zustand'
import { useMatches } from '../matches/matchesStore'

export interface MatchInfo {
  mint: string
  symbol: string
  imageUrl: string | null
  signature: string
  network: 'devnet' | 'mainnet'
  /** Entry price (from the record response when available, else the card price); null when unknown. */
  priceUsd: number | null
  /**
   * The record was queued (Worker not reachable yet): chat would answer 403 until the queue flushes,
   * so Message stays disabled.
   */
  syncing?: boolean
}

interface MatchOverlayState {
  match: MatchInfo | null
  show: (m: MatchInfo) => void
  hide: () => void
}

/** Drives the persistent Match screen: it stays until the user acts (no timer). */
export const useMatchOverlay = create<MatchOverlayState>((set) => ({
  match: null,
  show: (match) => set({ match }),
  hide: () => set({ match: null }),
}))

export const solscanUrl = (m: Pick<MatchInfo, 'signature' | 'network'>) =>
  `https://solscan.io/tx/${m.signature}${m.network === 'devnet' ? '?cluster=devnet' : ''}`

/**
 * A swipe was recorded (or queued): remember the match and open the Match screen.
 * `row` is the Worker's match row when the record answered with one; `queued` when it is still syncing.
 */
export function celebrateMatch(
  card: TokenCard,
  opts: {
    signature: string
    network: 'devnet' | 'mainnet'
    kind: SwipeKind
    deck: DeckId
    row: MatchRow | null
    queued?: boolean
  },
) {
  const { signature, network, kind, deck, row, queued = false } = opts
  const priceUsd =
    row && typeof row.entryPriceUsd === 'number' && Number.isFinite(row.entryPriceUsd)
      ? row.entryPriceUsd
      : (card.priceUsd ?? null)
  useMatches.getState().add({
    symbol: card.symbol,
    imageUrl: card.imageUrl,
    deck,
    signature,
    swipedAt: new Date().toISOString(),
    currentPriceUsd: card.priceUsd ?? null,
    changePct: null,
    usdAmount: null,
    ...row,
    mint: card.mint,
    network,
    kind,
    entryPriceUsd: priceUsd,
  })
  useMatchOverlay.getState().show({
    mint: card.mint,
    symbol: card.symbol,
    imageUrl: card.imageUrl,
    signature,
    network,
    priceUsd,
    syncing: queued,
  })
}
