import { create } from 'zustand'

export interface MatchInfo {
  symbol: string
  imageUrl: string | null
  signature: string
  network: 'devnet' | 'mainnet'
}

interface MatchOverlayState {
  match: MatchInfo | null
  show: (m: MatchInfo) => void
  hide: () => void
}

export const useMatchOverlay = create<MatchOverlayState>((set) => ({
  match: null,
  show: (match) => set({ match }),
  hide: () => set({ match: null }),
}))

export const solscanUrl = (m: Pick<MatchInfo, 'signature' | 'network'>) =>
  `https://solscan.io/tx/${m.signature}${m.network === 'devnet' ? '?cluster=devnet' : ''}`
