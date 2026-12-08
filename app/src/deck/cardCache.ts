import type { TokenCard } from '@moonmatch/shared'
import { create } from 'zustand'

const cards = new Map<string, TokenCard>()

/** Tiny in-memory cache so the detail/chat screens render instantly with the deck's card. */
export function cacheCard(card: TokenCard) {
  cards.set(card.mint, card)
}
export function getCachedCard(mint: string): TokenCard | undefined {
  return cards.get(mint)
}

interface DismissState {
  mints: string[]
  dismiss: (mint: string) => void
  consume: () => string[]
}

/** Mints liked/passed from the detail screen; the deck removes them next time it looks. */
export const useDismissed = create<DismissState>((set, get) => ({
  mints: [],
  dismiss: (mint) => set((s) => (s.mints.includes(mint) ? s : { mints: [...s.mints, mint] })),
  consume: () => {
    const out = get().mints
    if (out.length) set({ mints: [] })
    return out
  },
}))
