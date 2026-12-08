import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: { tradable: vi.fn() } }))
vi.mock('../src/solana/rpc', () => ({ connectionFor: () => ({}) }))

import { formatUnits } from '../src/swap/caches'

describe('formatUnits', () => {
  it.each([
    ['1234567', 6, '1.234567'],
    ['1000000', 6, '1'],
    ['50', 6, '0.00005'],
    ['5', 0, '5'],
    ['123456789012345678901', 9, '123456789012.345678901'],
  ])('%s @ %i -> %s', (raw, d, out) => {
    expect(formatUnits(raw, d)).toBe(out)
  })
  it('rejects non-integer raw values', () => {
    expect(formatUnits('1.5', 6)).toBeNull()
  })
})
