import { Accelerometer } from 'expo-sensors'
import { useEffect, useRef } from 'react'

export interface ShakeOptions {
  /** Acceleration magnitude in g that counts as a shake (resting is ~1g). */
  threshold?: number
  cooldownMs?: number
  /** Clock, injectable for tests. */
  now?: () => number
}

export function useShakeUndo(onUndo: () => void, opts: ShakeOptions = {}) {
  const { threshold = 1.8, cooldownMs = 1500, now: clock = Date.now } = opts
  const cb = useRef(onUndo)
  cb.current = onUndo
  useEffect(() => {
    let last = 0
    Accelerometer.setUpdateInterval(100)
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      if (Math.sqrt(x * x + y * y + z * z) < threshold) return
      const t = clock()
      if (t - last < cooldownMs) return
      last = t
      cb.current()
    })
    return () => sub.remove()
  }, [threshold, cooldownMs])
}
