import type { Network, SwipeKind } from '@moonmatch/shared'
import { create } from 'zustand'
import type { DateChoice } from './tiers'

export interface DateRequest {
  mint: string
  symbol: string
  imageUrl: string | null
  network: Network
  /** A Crush pre-selects Weekend away. */
  kind: SwipeKind
  /** Back from "Change amount": start on this choice. */
  initial?: DateChoice | null
}

interface DateSheetState {
  request: (DateRequest & { resolve: (c: DateChoice | null) => void }) | null
}

export const useDateSheet = create<DateSheetState>(() => ({ request: null }))

/**
 * Shows "How serious are you?"; resolves the chosen tier and amount, or null on "Not now, just pass" (or when
 * superseded). Nothing is signed or recorded by the sheet itself.
 */
export function requestDate(req: DateRequest): Promise<DateChoice | null> {
  return new Promise((resolve) => {
    useDateSheet.getState().request?.resolve(null)
    useDateSheet.setState({
      request: {
        ...req,
        resolve: (c) => {
          useDateSheet.setState({ request: null })
          resolve(c)
        },
      },
    })
  })
}
