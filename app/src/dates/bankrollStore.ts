import type { Bankroll } from '@moonmatch/shared'
import { create } from 'zustand'
import { api } from '../api'

export type BankrollStatus = 'idle' | 'loading' | 'ready' | 'error'

interface BankrollState {
  bankroll: Bankroll | null
  status: BankrollStatus
  /** Fetches GET /me/bankroll (a load already in flight is reused); resolves null on failure. */
  load: (opts?: { force?: boolean }) => Promise<Bankroll | null>
  set: (b: Bankroll) => void
}

let seq = 0
let inFlight: Promise<Bankroll | null> | null = null

/**
 * The signed-in wallet's Practice bankroll: the deck bar, the tier sheet ("$N left"), the profile position and the
 * You tab read it. Reloaded after every Practice mutation (first date, another date, break up, reset).
 */
export const useBankroll = create<BankrollState>((set) => ({
  bankroll: null,
  status: 'idle',
  load: (opts) => {
    if (inFlight && !opts?.force) return inFlight
    const id = ++seq
    set((s) => ({ status: s.bankroll ? s.status : 'loading' }))
    const p = (async () => {
      try {
        const b = await api.bankroll()
        if (id === seq) set({ bankroll: b, status: 'ready' })
        return b
      } catch {
        if (id === seq) set((s) => ({ status: s.bankroll ? s.status : 'error' }))
        return null
      } finally {
        if (id === seq) inFlight = null
      }
    })()
    inFlight = p
    return p
  },
  set: (bankroll) => {
    seq++
    inFlight = null
    set({ bankroll, status: 'ready' })
  },
}))

/** Forget the bankroll (sign-out, wallet switch, tests), including a load still in flight. */
export function resetBankroll() {
  seq++
  inFlight = null
  useBankroll.setState({ bankroll: null, status: 'idle' })
}

/** Reload the bankroll after a mutation, never reusing a request sent before it; does not wait or fail. */
export function refreshBankroll() {
  void useBankroll.getState().load({ force: true })
}
