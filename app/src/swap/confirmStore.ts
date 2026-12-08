import { create } from 'zustand'

export interface ConfirmQuote {
  usd: number
  /** UI-unit amount of the bought token; null when its decimals could not be read. */
  outAmount: string | null
  symbol: string
  priceImpactPct: number
  slippageBps: number
}

export interface ConfirmRequest {
  quote: ConfirmQuote
  side: 'buy' | 'sell'
  /** Sell only: share of the position being sold. */
  percent?: number
}

interface ConfirmState {
  request: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null
}

export const useConfirm = create<ConfirmState>(() => ({ request: null }))

/** Shows the confirm sheet; resolves true on Confirm, false on Cancel (or if superseded). */
export function requestConfirm(req: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirm.getState().request?.resolve(false)
    useConfirm.setState({
      request: {
        ...req,
        resolve: (ok) => {
          useConfirm.setState({ request: null })
          resolve(ok)
        },
      },
    })
  })
}
