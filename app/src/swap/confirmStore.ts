import type { Tier } from '@moonmatch/shared'
import { create } from 'zustand'

export interface ConfirmQuote {
  usd: number
  /** UI-unit amount of the bought token; null when its decimals could not be read. */
  outAmount: string | null
  symbol: string
  priceImpactPct: number
  slippageBps: number
}

/** A buy made as a date: the sheet reads "Dinner with PAXG" and offers "Change amount". */
export interface ConfirmDate {
  tier: Tier
  imageUrl: string | null
}

export interface ConfirmRequest {
  quote: ConfirmQuote
  side: 'buy' | 'sell'
  /** Sell only: share of the position being sold. */
  percent?: number
  date?: ConfirmDate
}

/** Practice date details ("From bankroll", "You'd hold", "At price (live)"). */
export interface PracticeConfirm {
  symbol: string
  imageUrl: string | null
  tier: Tier
  usd: number
  /** Live price the paper position would open at; null when unknown. */
  priceUsd: number | null
}

/** true = confirmed, false = cancelled (or superseded), 'change' = back to the tier sheet. */
export type ConfirmResult = boolean | 'change'

type Pending =
  | (ConfirmRequest & { type: 'swap'; resolve: (r: ConfirmResult) => void })
  | { type: 'practice'; practice: PracticeConfirm; resolve: (r: ConfirmResult) => void }

interface ConfirmState {
  request: Pending | null
}

export const useConfirm = create<ConfirmState>(() => ({ request: null }))

function open(make: (resolve: (r: ConfirmResult) => void) => Pending): Promise<ConfirmResult> {
  return new Promise((resolve) => {
    useConfirm.getState().request?.resolve(false)
    useConfirm.setState({
      request: make((r) => {
        useConfirm.setState({ request: null })
        resolve(r)
      }),
    })
  })
}

/** Shows the swap confirm sheet; resolves true on Confirm, false on Cancel (or if superseded), 'change' on Change amount. */
export function requestConfirm(req: ConfirmRequest): Promise<ConfirmResult> {
  return open((resolve) => ({ ...req, type: 'swap', resolve }))
}

/** Shows the Practice date confirm sheet ("Sign to save the date"). */
export function requestPracticeConfirm(practice: PracticeConfirm): Promise<ConfirmResult> {
  return open((resolve) => ({ type: 'practice', practice, resolve }))
}
