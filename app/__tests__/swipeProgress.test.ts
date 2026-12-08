import { beforeEach, describe, expect, it } from 'vitest'
import { checklist, setSwipeStep, trackSwipe, useSwipeProgress } from '../src/deck/swipeProgress'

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

  it('Practice labels and the top-up step shown done when it ran, skipped when not needed', () => {
    expect(checklist('devnet', null, false).map((i) => i.label)).toEqual([
      'Practice SOL topped up',
      'Confirm in your wallet',
      'Making it official on-chain',
    ])
    expect(states('devnet', null)).toEqual(['active', 'todo', 'todo'])
    expect(states('devnet', 'topping_up', true)).toEqual(['active', 'todo', 'todo'])
    expect(states('devnet', 'awaiting_signature', true)).toEqual(['done', 'active', 'todo'])
    expect(states('devnet', 'awaiting_signature', false)).toEqual(['skipped', 'active', 'todo'])
    expect(states('devnet', 'confirming', false)).toEqual(['skipped', 'done', 'active'])
  })

  it('Real starts with Quote ready', () => {
    expect(checklist('mainnet', 'quote', false)[0].label).toBe('Quote ready')
    expect(states('mainnet', 'quote')).toEqual(['active', 'todo', 'todo'])
    expect(states('mainnet', 'awaiting_signature')).toEqual(['done', 'active', 'todo'])
    expect(states('mainnet', 'confirming')).toEqual(['done', 'done', 'active'])
  })
})
