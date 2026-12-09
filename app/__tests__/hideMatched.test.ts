import type { TokenCard } from '@moonmatch/shared'
import { describe, expect, it } from 'vitest'
import { hideMatched } from '../src/deck/mergeCards'

const card = (mint: string) => ({ mint, poolAddress: 'p' }) as TokenCard

describe('hideMatched', () => {
  it('drops matched mints and keeps order', () => {
    expect(hideMatched([card('a'), card('b'), card('c')], { b: {} }).map((c) => c.mint)).toEqual(['a', 'c'])
  })
  it('keeps the card whose swipe is in flight', () => {
    expect(hideMatched([card('a'), card('b')], { a: {}, b: {} }, 'a').map((c) => c.mint)).toEqual(['a'])
  })
  it('a broken-up token (no longer in matches) shows again', () => {
    expect(hideMatched([card('a')], {}).map((c) => c.mint)).toEqual(['a'])
  })
})
