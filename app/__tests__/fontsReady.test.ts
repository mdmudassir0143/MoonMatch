import { describe, expect, it } from 'vitest'
import { FONT_TIMEOUT_MS, fontsSettled } from '../src/fontsReady'

describe('splash font gate', () => {
  it('waits for fonts, but never longer than 4s', () => {
    expect(FONT_TIMEOUT_MS).toBe(4000)
    expect(fontsSettled(false, null, false)).toBe(false)
    expect(fontsSettled(true, null, false)).toBe(true)
    expect(fontsSettled(false, new Error('x'), false)).toBe(true)
    expect(fontsSettled(false, null, true)).toBe(true)
  })
})
