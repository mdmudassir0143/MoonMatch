import type { Network } from '@moonmatch/shared'
import { create } from 'zustand'
import { copy } from '../copy'

/**
 * Real progress of the swipe being committed (right swipe / Crush), for the pending overlay.
 * `useSwipeActions` (Practice) and `useSwap.buy` (Real) drive it; every exit path clears it.
 */
export type SwipeStep = 'topping_up' | 'quote' | 'awaiting_signature' | 'confirming'

interface SwipeProgressState {
  mint: string | null
  step: SwipeStep | null
  /** The Practice faucet actually ran during this swipe. */
  toppedUp: boolean
  start: (mint: string) => void
  /** Ignored when no swipe is tracked, so a late step cannot resurrect a cleared overlay. */
  set: (step: SwipeStep) => void
  /** With a mint, clears only if that mint is the tracked swipe. */
  clear: (mint?: string) => void
}

const IDLE = { mint: null, step: null, toppedUp: false } as const

export const useSwipeProgress = create<SwipeProgressState>((set, get) => ({
  ...IDLE,
  start: (mint) => set({ mint, step: null, toppedUp: false }),
  set: (step) => {
    if (get().mint === null) return
    set(step === 'topping_up' ? { step, toppedUp: true } : { step })
  },
  clear: (mint) => {
    if (mint !== undefined && get().mint !== mint) return
    set(IDLE)
  },
}))

/** Sets a step only while `mint` is the tracked swipe (a profile sell never shows the deck overlay). */
export function setSwipeStep(mint: string, step: SwipeStep) {
  const s = useSwipeProgress.getState()
  if (s.mint === mint) s.set(step)
}

/** Tracks `fn` as the in-flight swipe for `mint`; always clears (success, 'return', throw). */
export async function trackSwipe<T>(mint: string, fn: () => Promise<T>): Promise<T> {
  useSwipeProgress.getState().start(mint)
  try {
    return await fn()
  } finally {
    useSwipeProgress.getState().clear(mint)
  }
}

/** The Practice/Real switch is locked while a swipe commits or its transaction is in flight. */
export const modeSwitchLocked = (committing: boolean, trackedMint: string | null) => committing || trackedMint !== null

export type ChecklistState = 'checking' | 'done' | 'active' | 'todo' | 'skipped'
export interface ChecklistItem {
  label: string
  state: ChecklistState
}

/**
 * The 3-step checklist for the pending overlay. Row 1 reads "Checking…" (neutral) until a real step
 * arrives; on Practice "Practice SOL topped up" is only marked done if the faucet actually ran,
 * otherwise it shows as skipped once the wallet prompt starts.
 */
export function checklist(network: Network, step: SwipeStep | null, toppedUp: boolean): ChecklistItem[] {
  const stage = step === 'awaiting_signature' ? 1 : step === 'confirming' ? 2 : 0
  const at = (i: number): ChecklistState => (stage === i ? 'active' : stage > i ? 'done' : 'todo')
  const label1 = network === 'devnet' ? copy.pending.toppedUp : copy.pending.quoteReady
  let first: ChecklistItem
  if (step === null) first = { label: copy.pending.checking, state: 'checking' }
  else if (stage === 0) first = { label: label1, state: 'active' }
  else if (network === 'devnet') first = { label: label1, state: toppedUp ? 'done' : 'skipped' }
  else first = { label: label1, state: 'done' }
  return [first, { label: copy.pending.confirmInWallet, state: at(1) }, { label: copy.pending.onChain, state: at(2) }]
}
