import { describe, expect, it } from 'vitest'
import { changeSinceMatch, formatMatchDate, markerX } from '../src/matches/relationship'

describe('changeSinceMatch', () => {
  it('is the % change from the entry price', () => {
    expect(changeSinceMatch(2, 3)).toBeCloseTo(50)
    expect(changeSinceMatch(2, 1)).toBeCloseTo(-50)
  })
  it('is null when either price is unknown or the entry is not positive', () => {
    expect(changeSinceMatch(null, 1)).toBeNull()
    expect(changeSinceMatch(1, null)).toBeNull()
    expect(changeSinceMatch(0, 1)).toBeNull()
    expect(changeSinceMatch(Number.NaN, 1)).toBeNull()
  })
})

describe('markerX', () => {
  const pts = [
    { t: 100, c: 1 },
    { t: 200, c: 1 },
    { t: 400, c: 1 },
  ]
  it('places the match time by interpolating between candle indexes', () => {
    expect(markerX(pts, 100, 200)).toBe(0)
    expect(markerX(pts, 150, 200)).toBeCloseTo(50)
    expect(markerX(pts, 300, 200)).toBeCloseTo(150)
    expect(markerX(pts, 400, 200)).toBe(200)
  })
  it('is null outside the chart window or without enough points', () => {
    expect(markerX(pts, 99, 200)).toBeNull()
    expect(markerX(pts, 401, 200)).toBeNull()
    expect(markerX([{ t: 1, c: 1 }], 1, 200)).toBeNull()
    expect(markerX(pts, Number.NaN, 200)).toBeNull()
  })
})

describe('formatMatchDate', () => {
  it('formats as "Mon D" and is null-safe', () => {
    expect(formatMatchDate('2026-12-06T12:00:00Z')).toBe('Dec 6')
    expect(formatMatchDate('nope')).toBe('n/a')
  })
})
