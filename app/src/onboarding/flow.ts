import type { DeckId, Network } from '@moonmatch/shared'
import { requestNetwork } from '../components/NetworkToggle'
import { DECK_ORDER } from '../deck/PassportTabs'
import { useStore } from '../state/store'

/**
 * Logic for the 4-step interactive onboarding (Hello, swipe left, swipe right, setup). Nothing here signs or
 * calls the backend: finishing only writes the local store.
 */

export type Step = 0 | 1 | 2 | 3
export const STEP_COUNT = 4
/** "I know Tinder, skip" jumps straight here. */
export const SETUP_STEP: Step = 3

export const nextStep = (step: Step): Step => Math.min(step + 1, SETUP_STEP) as Step

/** Progress bar: done and current segments are lit. */
export const segmentOn = (segment: number, step: Step) => segment <= step

/** How far the practice card must travel to count (a touch gentler than the deck's 120). */
export const SUCCESS_DISTANCE = 100
/** Released at least this far the wrong way: the hint says "Other way". Less is just a spring back. */
export const WRONG_DISTANCE = 30

export type PracticeTarget = 'left' | 'right'
export type SwipeOutcome = 'success' | 'wrong' | 'none'

/**
 * What a release does. The pass step wants left; the date step wants right, and also takes up (a Crush).
 * Runs on the UI thread too (the gesture's release), hence the worklet directive.
 */
export function swipeOutcome(target: PracticeTarget, dx: number, dy: number): SwipeOutcome {
  'worklet'
  if (target === 'left') {
    if (dx < -SUCCESS_DISTANCE) return 'success'
    return dx > WRONG_DISTANCE ? 'wrong' : 'none'
  }
  if (dx > SUCCESS_DISTANCE || (dy < -SUCCESS_DISTANCE && Math.abs(dy) >= Math.abs(dx))) return 'success'
  return dx < -WRONG_DISTANCE ? 'wrong' : 'none'
}

/** Chip tap: toggles the deck, but the last selected deck stays on. */
export function toggleDeck(selected: DeckId[], deck: DeckId): DeckId[] {
  if (!selected.includes(deck)) return [...selected, deck]
  return selected.length > 1 ? selected.filter((d) => d !== deck) : selected
}

/** The deck to open: the first chosen one in the app's deck order. */
export const firstDeck = (selected: DeckId[]): DeckId => DECK_ORDER.find((d) => selected.includes(d)) ?? DECK_ORDER[0]

/**
 * "Start swiping": Commit goes through the usual Commit warning. Cancel (button, scrim or back) changes nothing and
 * resolves false, so the setup step stays open with Flirt re-selected. Otherwise the deck is set and onboarding
 * is marked shown, which lets the root navigator open the app, and it resolves true.
 */
export async function finishOnboarding({ network, decks }: { network: Network; decks: DeckId[] }): Promise<boolean> {
  const store = useStore.getState()
  if (network === 'mainnet') {
    if (store.network !== 'mainnet' && !(await requestNetwork('mainnet'))) return false
  } else {
    store.setNetwork('devnet')
  }
  const s = useStore.getState()
  s.setDeck(firstDeck(decks))
  s.markTutorialSeen()
  return true
}
