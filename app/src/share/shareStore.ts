import { create } from 'zustand'

export type ShareVariant = 'match' | 'dating' | 'breakup'

export interface ShareData {
  symbol: string
  imageUrl: string | null
  changePct: number
  /** The user's Taste Score in percent; hidden on the card when unknown. */
  tasteScore: number | null
}

export interface ShareRequest {
  variant: ShareVariant
  data: ShareData
}

interface ShareState {
  request: ShareRequest | null
  open: (r: ShareRequest) => void
  close: () => void
}

export const useShareStore = create<ShareState>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}))

export const openShare = (r: ShareRequest) => useShareStore.getState().open(r)
