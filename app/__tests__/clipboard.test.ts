import { afterEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => vi.fn())
vi.mock('../src/components/Toast', () => ({ toast }))

import { copyAddress, setClipboardForTests } from '../src/components/clipboard'

afterEach(() => {
  setClipboardForTests(null)
  toast.mockClear()
})

describe('copyAddress', () => {
  it('writes the full address and toasts "Address copied"', () => {
    const set = vi.fn()
    setClipboardForTests(set)
    expect(copyAddress('GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1')).toBe(true)
    expect(set).toHaveBeenCalledWith('GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1')
    expect(toast).toHaveBeenCalledWith('Address copied', 'success')
  })

  it('reports a failure instead of throwing', () => {
    setClipboardForTests(() => {
      throw new Error('no native module')
    })
    expect(copyAddress('x')).toBe(false)
    expect(toast).toHaveBeenCalledWith("Couldn't copy the address", 'error')
  })
})
