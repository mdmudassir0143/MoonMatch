import type { TokenCard } from '@moonmatch/shared'
import { act, renderHook } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Listener = (d: { x: number; y: number; z: number }) => void
const h = vi.hoisted(() => ({
  listener: null as null | ((d: { x: number; y: number; z: number }) => void),
  removed: 0,
}))
vi.mock('expo-sensors', () => ({
  Accelerometer: {
    setUpdateInterval: vi.fn(),
    addListener: (l: Listener) => {
      h.listener = l
      return { remove: () => void h.removed++ }
    },
  },
}))

import { useShakeUndo } from '../src/deck/useShakeUndo'
import { useUndoStack } from '../src/deck/useUndoStack'

const card = (mint: string) => ({ mint }) as TokenCard

describe('useUndoStack', () => {
  it('pops left-swiped cards LIFO and returns null when empty', async () => {
    const { result } = await renderHook(() => useUndoStack())
    expect(result.current.popLeft()).toBeNull()
    await act(async () => {
      result.current.pushLeft(card('a'))
      result.current.pushLeft(card('b'))
    })
    expect(result.current.popLeft()?.mint).toBe('b')
    expect(result.current.popLeft()?.mint).toBe('a')
    expect(result.current.popLeft()).toBeNull()
  })
})

describe('useUndoStack reset', () => {
  it('clears when the reset key (deck/filters) changes', async () => {
    const { result, rerender } = await renderHook(({ k }: { k: string }) => useUndoStack(k), {
      initialProps: { k: 'fresh' },
    })
    await act(async () => result.current.pushLeft(card('a')))
    await rerender({ k: 'ai' })
    expect(result.current.popLeft()).toBeNull()
  })
})

describe('useShakeUndo', () => {
  let t = 10_000
  const now = () => t
  beforeEach(() => {
    t = 10_000
    h.listener = null
    h.removed = 0
  })

  it('fires once per cooldown for a magnitude spike and ignores gentle motion', async () => {
    const onUndo = vi.fn()
    await renderHook(() => (useShakeUndo(onUndo, { now }), 1))
    h.listener!({ x: 0, y: 0, z: 1 })
    expect(onUndo).not.toHaveBeenCalled()
    h.listener!({ x: 2, y: 1.5, z: 1 })
    h.listener!({ x: 2, y: 1.5, z: 1 })
    expect(onUndo).toHaveBeenCalledTimes(1)
    t = 10_000 + 1600
    h.listener!({ x: 2, y: 1.5, z: 1 })
    expect(onUndo).toHaveBeenCalledTimes(2)
  })

  it('removes the listener on unmount', async () => {
    const { unmount } = await renderHook(() => (useShakeUndo(() => {}), 1))
    await unmount()
    expect(h.removed).toBe(1)
  })

  it('does not listen while disabled', async () => {
    const onUndo = vi.fn()
    await renderHook(() => (useShakeUndo(onUndo, { now, enabled: false }), 1))
    expect(h.listener).toBeNull()
  })
})
