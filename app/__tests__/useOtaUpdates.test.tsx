import { act, render } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  enabled: true,
  check: vi.fn(),
  fetch: vi.fn(),
  reload: vi.fn(),
  confirm: vi.fn(),
  listener: null as null | ((s: string) => void),
}))

vi.mock('expo-updates', () => ({
  get isEnabled() {
    return m.enabled
  },
  checkForUpdateAsync: m.check,
  fetchUpdateAsync: m.fetch,
  reloadAsync: m.reload,
}))
vi.mock('../src/deck/matchOverlayStore', async () => {
  const { create } = await import('zustand')
  return {
    useMatchOverlay: create<{ match: object | null; show: (m: object) => void; hide: () => void }>((set) => ({
      match: null,
      show: (match) => set({ match }),
      hide: () => set({ match: null }),
    })),
  }
})
vi.mock('../src/components/Dialog', () => ({ confirm: m.confirm }))
vi.mock('react-native', async (orig) => {
  const rn = await orig<typeof import('react-native')>()
  return {
    ...rn,
    AppState: {
      addEventListener: (_: string, cb: (s: string) => void) => {
        m.listener = cb
        return { remove: vi.fn() }
      },
    },
  }
})

import { useMatchOverlay } from '../src/deck/matchOverlayStore'
import { useSwipeProgress } from '../src/deck/swipeProgress'
import { RETRY_INTERVAL_MS, CHECK_INTERVAL_MS, useOtaUpdates } from '../src/updates/useOtaUpdates'

function Host() {
  useOtaUpdates()
  return null
}
const flush = () => act(async () => {})
const setDev = (v: boolean) => ((globalThis as { __DEV__?: boolean }).__DEV__ = v)

describe('useOtaUpdates', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setDev(false)
    m.enabled = true
    m.listener = null
    m.check.mockReset().mockResolvedValue({ isAvailable: true })
    m.fetch.mockReset().mockResolvedValue({ isNew: true })
    m.reload.mockReset().mockResolvedValue(undefined)
    m.confirm.mockReset().mockResolvedValue(true)
    useSwipeProgress.getState().clear()
    useMatchOverlay.getState().hide()
  })
  afterEach(() => {
    vi.useRealTimers()
    setDev(true)
  })

  it('does not fetch when no update is available', async () => {
    m.check.mockResolvedValue({ isAvailable: false })
    await render(<Host />)
    await flush()
    expect(m.fetch).not.toHaveBeenCalled()
    expect(m.confirm).not.toHaveBeenCalled()
  })

  it('prompts for a new update and reloads on Restart', async () => {
    await render(<Host />)
    await flush()
    expect(m.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Update ready',
        message: 'A new version of Moonmatch is ready. Restart now to get it.',
        confirmLabel: 'Restart',
        cancelLabel: 'Later',
      }),
    )
    expect(m.reload).toHaveBeenCalledTimes(1)
  })

  it('does nothing on Later', async () => {
    m.confirm.mockResolvedValue(false)
    await render(<Host />)
    await flush()
    expect(m.confirm).toHaveBeenCalled()
    expect(m.reload).not.toHaveBeenCalled()
  })

  it('does not prompt when the fetched update is not new', async () => {
    m.fetch.mockResolvedValue({ isNew: false })
    await render(<Host />)
    await flush()
    expect(m.confirm).not.toHaveBeenCalled()
  })

  it('does nothing in dev or when updates are disabled', async () => {
    setDev(true)
    await render(<Host />)
    await flush()
    m.enabled = false
    setDev(false)
    await render(<Host />)
    await flush()
    expect(m.check).not.toHaveBeenCalled()
  })

  it('throttles foreground checks to once per 10 minutes', async () => {
    m.check.mockResolvedValue({ isAvailable: false })
    await render(<Host />)
    await flush()
    m.listener?.('active')
    await flush()
    expect(m.check).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS + 1)
    m.listener?.('active')
    await flush()
    expect(m.check).toHaveBeenCalledTimes(2)
  })

  it('swallows errors', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    m.check.mockRejectedValue(new Error('offline'))
    await render(<Host />)
    await flush()
    expect(warn).toHaveBeenCalled()
    expect(m.confirm).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('defers while a swipe is in flight, then prompts once clear', async () => {
    useSwipeProgress.getState().start('MINT')
    await render(<Host />)
    await flush()
    expect(m.fetch).toHaveBeenCalled()
    expect(m.confirm).not.toHaveBeenCalled()
    useSwipeProgress.getState().clear()
    await act(async () => {
      vi.advanceTimersByTime(RETRY_INTERVAL_MS)
    })
    await flush()
    expect(m.confirm).toHaveBeenCalledTimes(1)
  })

  it('defers while the Match screen is open', async () => {
    useMatchOverlay.getState().show({
      mint: 'M',
      symbol: 'M',
      imageUrl: null,
      signature: 's',
      network: 'devnet',
      priceUsd: null,
    })
    await render(<Host />)
    await flush()
    expect(m.confirm).not.toHaveBeenCalled()
    useMatchOverlay.getState().hide()
    m.listener?.('active')
    await flush()
    expect(m.confirm).toHaveBeenCalledTimes(1)
  })
})
