import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { useDialog } from '../src/components/Dialog'
import { REAL_MODE_DIALOG } from '../src/components/NetworkToggle'
import {
  STEP_COUNT,
  SUCCESS_DISTANCE,
  WRONG_DISTANCE,
  finishOnboarding,
  firstDeck,
  nextStep,
  segmentOn,
  SETUP_STEP,
  swipeOutcome,
  toggleDeck,
} from '../src/onboarding/flow'
import { useStore } from '../src/state/store'

describe('step machine', () => {
  it('has 4 steps: hello, pass, date, setup', () => {
    expect(STEP_COUNT).toBe(4)
    expect(SETUP_STEP).toBe(3)
  })

  it('advances one step at a time and stops at setup', () => {
    expect(nextStep(0)).toBe(1)
    expect(nextStep(1)).toBe(2)
    expect(nextStep(2)).toBe(3)
    expect(nextStep(3)).toBe(3)
  })

  it('lights every segment up to and including the current step', () => {
    expect([0, 1, 2, 3].map((i) => segmentOn(i, 0))).toEqual([true, false, false, false])
    expect([0, 1, 2, 3].map((i) => segmentOn(i, 2))).toEqual([true, true, true, false])
    expect([0, 1, 2, 3].map((i) => segmentOn(i, 3))).toEqual([true, true, true, true])
  })
})

describe('swipeOutcome', () => {
  const past = SUCCESS_DISTANCE + 1
  const nudge = WRONG_DISTANCE + 1

  it('pass step: only a left swipe past the threshold succeeds', () => {
    expect(swipeOutcome('left', -past, 0)).toBe('success')
    expect(swipeOutcome('left', -past, -20)).toBe('success')
    expect(swipeOutcome('left', -(SUCCESS_DISTANCE - 1), 0)).toBe('none')
    expect(swipeOutcome('left', past, 0)).toBe('wrong')
    expect(swipeOutcome('left', 0, -past)).toBe('none')
  })

  it('date step: right or up past the threshold succeeds', () => {
    expect(swipeOutcome('right', past, 0)).toBe('success')
    expect(swipeOutcome('right', 0, -past)).toBe('success')
    expect(swipeOutcome('right', 20, -past)).toBe('success')
    expect(swipeOutcome('right', SUCCESS_DISTANCE - 1, 0)).toBe('none')
    expect(swipeOutcome('right', -past, 0)).toBe('wrong')
    expect(swipeOutcome('right', 0, past)).toBe('none')
  })

  it('a small release the other way is wrong; a smaller one is just a spring back', () => {
    expect(swipeOutcome('left', nudge, 0)).toBe('wrong')
    expect(swipeOutcome('left', WRONG_DISTANCE - 1, 0)).toBe('none')
    expect(swipeOutcome('right', -nudge, 0)).toBe('wrong')
    expect(swipeOutcome('right', -(WRONG_DISTANCE - 1), 0)).toBe('none')
  })
})

describe('deck chips', () => {
  it('toggles a deck on and off', () => {
    expect(toggleDeck(['fresh'], 'ai')).toEqual(['fresh', 'ai'])
    expect(toggleDeck(['fresh', 'ai'], 'fresh')).toEqual(['ai'])
  })

  it('keeps at least one deck selected', () => {
    expect(toggleDeck(['fresh'], 'fresh')).toEqual(['fresh'])
  })

  it('the first deck follows the app deck order, not the tap order', () => {
    expect(firstDeck(['fresh'])).toBe('fresh')
    expect(firstDeck(['rwa', 'ai'])).toBe('ai')
    expect(firstDeck(['rwa', 'pq', 'ai'])).toBe('pq')
    expect(firstDeck([])).toBe('fresh')
  })
})

describe('finishOnboarding', () => {
  beforeEach(() => {
    useStore.setState({ ...useStore.getInitialState(), jwt: 'j', wallet: 'W' }, true)
    useDialog.getState().settle(false)
  })

  it('Flirt: sets devnet, opens the first chosen deck and marks onboarding shown', async () => {
    useStore.setState({ network: 'mainnet' })
    const mode = await finishOnboarding({ network: 'devnet', decks: ['rwa', 'ai'] })
    expect(mode).toBe('devnet')
    expect(useDialog.getState().current).toBeNull()
    const s = useStore.getState()
    expect(s.network).toBe('devnet')
    expect(s.activeDeck).toBe('ai')
    expect(s.tutorialSeen).toBe(true)
  })

  it('Commit: shows the Commit warning, and confirming switches to mainnet', async () => {
    const done = finishOnboarding({ network: 'mainnet', decks: ['fresh'] })
    await Promise.resolve()
    expect(useDialog.getState().current).toEqual(REAL_MODE_DIALOG)
    expect(useStore.getState().tutorialSeen).toBe(false)
    useDialog.getState().settle(true)
    expect(await done).toBe('mainnet')
    expect(useStore.getState().network).toBe('mainnet')
    expect(useStore.getState().activeDeck).toBe('fresh')
    expect(useStore.getState().tutorialSeen).toBe(true)
  })

  it('Commit, Cancel: keeps Flirt and still finishes', async () => {
    const done = finishOnboarding({ network: 'mainnet', decks: ['pq'] })
    await Promise.resolve()
    useDialog.getState().settle(false)
    expect(await done).toBe('devnet')
    const s = useStore.getState()
    expect(s.network).toBe('devnet')
    expect(s.activeDeck).toBe('pq')
    expect(s.tutorialSeen).toBe(true)
  })
})
