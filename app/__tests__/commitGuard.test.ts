import { describe, expect, it } from 'vitest'
import { createCommitGuard } from '../src/deck/commitGuard'

describe('createCommitGuard', () => {
  it('allows one commit per mint until released', () => {
    const g = createCommitGuard()
    expect(g.tryBegin('a')).toBe(true)
    expect(g.tryBegin('a')).toBe(false)
    expect(g.tryBegin('b')).toBe(true)
    g.release('a')
    expect(g.tryBegin('a')).toBe(true)
  })
})
