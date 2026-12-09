import { beforeEach, describe, expect, it } from 'vitest'
import {
  checklist,
  modeSwitchLocked,
  setSwipeStep,
  setSwipeTier,
  trackSwipe,
  useSwipeProgress,
} from '../src/deck/swipeProgress'

const state = () => {
  const { mint, step, toppedUp } = useSwipeProgress.getState()
  return { mint, step, toppedUp }
}

describe('swipeProgress store', () => {
  beforeEach(() => useSwipeProgress.getState().clear())

  it('start → set → clear', () => {
    const s = useSwipeProgress.getState()
    s.start('M1')
    expect(state()).toEqual({ mint: 'M1', step: null, toppedUp: false })
    s.set('topping_up')
    expect(state()).toEqual({ mint: 'M1', step: 'topping_up', toppedUp: true })
    s.set('awaiting_signature')
    s.set('confirming')
    expect(state()).toEqual({ mint: 'M1', step: 'confirming', toppedUp: true })
    s.clear()
    expect(state()).toEqual({ mint: null, step: null, toppedUp: false })
  })

  it('ignores steps when nothing is tracked (a late step after unmount cannot resurrect the overlay)', () => {
    useSwipeProgress.getState().set('confirming')
    expect(state().step).toBeNull()
  })

  it('clear(mint) only clears its own swipe', () => {
    useSwipeProgress.getState().start('M1')
    useSwipeProgress.getState().clear('OTHER')
    expect(state().mint).toBe('M1')
    useSwipeProgress.getState().clear('M1')
    expect(state().mint).toBeNull()
  })

  it('setSwipeStep only applies to the tracked mint', () => {
    useSwipeProgress.getState().start('M1')
    setSwipeStep('OTHER', 'quote')
    expect(state().step).toBeNull()
    setSwipeStep('M1', 'quote')
    expect(state().step).toBe('quote')
  })

  it('trackSwipe clears on success', async () => {
    const out = await trackSwipe('M1', async () => {
      expect(state().mint).toBe('M1')
      setSwipeStep('M1', 'confirming')
      return 'advance'
    })
    expect(out).toBe('advance')
    expect(state().mint).toBeNull()
  })

  it("trackSwipe clears on 'return'", async () => {
    await trackSwipe('M1', async () => {
      setSwipeStep('M1', 'awaiting_signature')
      return 'return'
    })
    expect(state()).toEqual({ mint: null, step: null, toppedUp: false })
  })

  it('trackSwipe clears on throw and rethrows', async () => {
    await expect(
      trackSwipe('M1', async () => {
        setSwipeStep('M1', 'awaiting_signature')
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(state().mint).toBeNull()
  })

  it('a nested trackSwipe on the same mint leaves the store cleared', async () => {
    await trackSwipe('M1', () => trackSwipe('M1', async () => setSwipeStep('M1', 'quote')))
    expect(state().mint).toBeNull()
  })
})

describe('checklist', () => {
  const states = (n: 'devnet' | 'mainnet', step: Parameters<typeof checklist>[1], topped = false) =>
    checklist(n, step, topped).map((i) => i.state)

  it('row 1 reads Checking… (neutral) until a real step arrives', () => {
    expect(checklist('devnet', null, false)).toEqual([
      { label: 'Checking…', state: 'checking' },
      { label: 'Signed in wallet', state: 'todo' },
      { label: 'Saving your date on devnet', state: 'todo' },
    ])
    expect(checklist('mainnet', 'choosing', false)).toEqual([
      { label: 'Checking…', state: 'checking' },
      { label: 'Approved in wallet', state: 'todo' },
      { label: 'Opening your position', state: 'todo' },
    ])
  })

  it('Practice: topped up is done only if the faucet ran, otherwise skipped once the wallet prompt starts', () => {
    expect(checklist('devnet', 'topping_up', true)[0]).toEqual({ label: 'Practice SOL topped up', state: 'active' })
    expect(states('devnet', 'awaiting_signature', true)).toEqual(['done', 'active', 'todo'])
    expect(states('devnet', 'awaiting_signature', false)).toEqual(['skipped', 'active', 'todo'])
    expect(states('devnet', 'confirming', false)).toEqual(['skipped', 'done', 'active'])
    expect(states('devnet', 'confirming', true)).toEqual(['done', 'done', 'active'])
    expect(checklist('devnet', 'confirming', false)[0].label).toBe('Practice SOL topped up')
  })

  it('Real starts with Quote ready', () => {
    expect(checklist('mainnet', 'quote', false)[0].label).toBe('Quote ready')
    expect(states('mainnet', 'quote')).toEqual(['active', 'todo', 'todo'])
    expect(states('mainnet', 'awaiting_signature')).toEqual(['done', 'active', 'todo'])
    expect(states('mainnet', 'confirming')).toEqual(['done', 'done', 'active'])
  })
})

describe('tier', () => {
  it('is kept only for the tracked swipe and cleared with it', () => {
    useSwipeProgress.getState().clear()
    setSwipeTier('M', 'dinner')
    expect(useSwipeProgress.getState().tier).toBeNull()
    useSwipeProgress.getState().start('M')
    setSwipeTier('OTHER', 'coffee')
    setSwipeTier('M', 'dinner')
    expect(useSwipeProgress.getState().tier).toBe('dinner')
    useSwipeProgress.getState().clear('M')
    expect(useSwipeProgress.getState().tier).toBeNull()
  })
})

describe('mode switch lock', () => {
  it('is locked while a swipe commits or a transaction is tracked', () => {
    expect(modeSwitchLocked(false, null)).toBe(false)
    expect(modeSwitchLocked(true, null)).toBe(true)
    expect(modeSwitchLocked(false, 'M1')).toBe(true)
  })
})
