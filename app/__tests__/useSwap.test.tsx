import type { Me, TokenCard } from '@moonmatch/shared'
import { act, renderHook } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      public detail?: string,
    ) {
      super(`${status} ${code}`)
    }
  }
  class WalletRejectedError extends Error {}
  class WalletUnavailableError extends Error {}
  return {
    ApiError,
    WalletRejectedError,
    WalletUnavailableError,
    api: { swapBuild: vi.fn(), tradable: vi.fn(), recordSwipe: vi.fn(), me: vi.fn() },
    toast: vi.fn(),
    send: vi.fn(),
    confirm: vi.fn(),
    statuses: vi.fn(),
    mintInfo: vi.fn(),
    enqueue: vi.fn(),
    date: vi.fn(),
  }
})

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: m.ApiError }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/wallet/sign', () => ({ WalletRejectedError: m.WalletRejectedError }))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: { address: '11111111111111111111111111111112' }, identity: {} }),
}))
vi.mock('../src/solana/sendTx', () => ({ sendPrebuiltOnNetwork: m.send }))
vi.mock('../src/solana/rpc', () => ({
  connectionFor: () => ({
    getSignatureStatuses: () => ({ send: async () => ({ value: m.statuses() }) }),
    getAccountInfo: () => ({ send: async () => m.mintInfo() }),
  }),
}))
vi.mock('../src/solana/sleep', () => ({ sleep: async () => {} }))
vi.mock('../src/swap/confirmStore', () => ({ requestConfirm: m.confirm }))
vi.mock('../src/dates/dateSheetStore', () => ({ requestDate: m.date }))
vi.mock('../src/deck/pendingSwipes', async (orig) => ({
  ...(await orig<typeof import('../src/deck/pendingSwipes')>()),
  enqueuePendingSwipe: m.enqueue,
}))

import { useMatchOverlay } from '../src/deck/matchOverlayStore'
import { useSwipeProgress, type SwipeStep } from '../src/deck/swipeProgress'
import { resetMatches, useMatches } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'
import { useSwap } from '../src/swap/useSwap'
import { __resetSwapCaches } from '../src/swap/caches'

const card = {
  mint: 'So11111111111111111111111111111111111111112',
  symbol: 'WIF',
  imageUrl: null,
  deck: 'fresh',
} as TokenCard
const me = {
  dailyAllowance: 10,
  rightSwipesUsedToday: 0,
  spend: { presetsUsd: [1, 5, 10], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 },
} as Me
const build = (usd = 1, extra = {}) => ({
  swapTransaction: 'AQID',
  outAmount: '1234567',
  priceImpactPct: 0.4,
  lastValidBlockHeight: 10,
  usd,
  ...extra,
})

async function hook() {
  const { result } = await renderHook(() => useSwap())
  return result
}

describe('useSwap', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __resetSwapCaches()
    useMatchOverlay.getState().hide()
    useStore.setState({ ...useStore.getInitialState(), me, network: 'mainnet', presetUsd: 5, wallet: '1111' }, true)
    m.api.tradable.mockResolvedValue({ tradable: true })
    m.api.swapBuild.mockResolvedValue(build(5))
    m.api.recordSwipe.mockResolvedValue({ recorded: true })
    m.api.me.mockResolvedValue(me)
    m.confirm.mockResolvedValue(true)
    m.date.mockResolvedValue({ tier: 'dinner', usd: 5 })
    m.send.mockResolvedValue('SIG1')
    m.statuses.mockReturnValue([{ confirmationStatus: 'confirmed', err: null }])
    m.mintInfo.mockResolvedValue({ value: { data: { parsed: { info: { decimals: 6 } } } } })
  })

  it.each([
    ['over_per_buy', 400, 'Over your $50 per-buy limit'],
    ['over_daily_cap', 400, 'Daily limit reached, change it in Settings'],
    ['no_route', 422, 'Not tradable yet'],
  ])('maps %s to its toast and returns', async (code, status, text) => {
    m.api.swapBuild.mockRejectedValue(new m.ApiError(status, code))
    // Cap errors re-open the tier sheet; the user then passes.
    if (code !== 'no_route') m.date.mockResolvedValueOnce({ tier: 'dinner', usd: 5 }).mockResolvedValueOnce(null)
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.toast).toHaveBeenCalledWith(text, 'error')
    expect(m.confirm).not.toHaveBeenCalled()
    expect(m.send).not.toHaveBeenCalled()
  })

  it('buys the amount chosen on the tier sheet (no Crush multiplier)', async () => {
    m.date.mockResolvedValue({ tier: 'weekend', usd: 25 })
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'super')
    })
    expect(m.date).toHaveBeenCalledWith(expect.objectContaining({ kind: 'super', network: 'mainnet' }))
    expect(m.api.swapBuild).toHaveBeenCalledWith({
      mint: 'So11111111111111111111111111111111111111112',
      side: 'buy',
      usd: 25,
    })
    expect(m.confirm).toHaveBeenCalledWith(expect.objectContaining({ date: { tier: 'weekend', imageUrl: null } }))
  })

  it('over the daily cap goes back to the tier sheet (with the last choice) instead of dropping the date', async () => {
    m.api.swapBuild.mockRejectedValueOnce(new m.ApiError(400, 'over_daily_cap')).mockResolvedValueOnce(build(1))
    m.date.mockResolvedValueOnce({ tier: 'weekend', usd: 25 }).mockResolvedValueOnce({ tier: 'coffee', usd: 1 })
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Daily limit reached, change it in Settings', 'error')
    expect(m.date.mock.calls[1][0].initial).toEqual({ tier: 'weekend', usd: 25 })
    expect(m.send).toHaveBeenCalledTimes(1)
  })

  it('first date: the like allowance is checked before anything is signed', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    const r = await hook()
    await act(async () => {
      expect(await r.current.buy(card, 'like')).toBe('return')
    })
    expect(m.date).not.toHaveBeenCalled()
    expect(m.send).not.toHaveBeenCalled()
  })

  it('Another date is not a first date: no allowance check, recorded with its amount and tier', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    const r = await hook()
    await act(async () => {
      expect(await r.current.anotherDate({ mint: card.mint, symbol: 'WIF', imageUrl: null })).toBe(true)
    })
    expect(m.send).toHaveBeenCalledTimes(1)
    expect(m.api.recordSwipe).toHaveBeenCalledWith(
      expect.objectContaining({ side: 'buy', kind: 'like', tier: 'dinner', usdAmount: 5 }),
    )
    expect(m.toast).not.toHaveBeenCalledWith("You're out of right swipes today", 'error')
  })

  it('Not now, just pass returns the card without building or signing', async () => {
    m.date.mockResolvedValue(null)
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.api.swapBuild).not.toHaveBeenCalled()
    expect(m.send).not.toHaveBeenCalled()
  })

  it('Change amount goes back to the tier sheet with the last choice, then buys the new amount', async () => {
    m.confirm.mockResolvedValueOnce('change').mockResolvedValueOnce(true)
    m.date.mockResolvedValueOnce({ tier: 'dinner', usd: 5 }).mockResolvedValueOnce({ tier: 'custom', usd: 12 })
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.date.mock.calls[1][0].initial).toEqual({ tier: 'dinner', usd: 5 })
    expect(m.api.swapBuild).toHaveBeenLastCalledWith(expect.objectContaining({ usd: 12 }))
    expect(m.send).toHaveBeenCalledTimes(1)
  })

  it("a confirmed date shows the position and counts toward today's spend", async () => {
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(useMatchOverlay.getState().match).toMatchObject({
      tier: 'dinner',
      position: { investedUsd: 5, holding: '1.234567', entryPriceUsd: 5 / 1.234567 },
    })
    expect(useStore.getState().spentToday).toMatchObject({ wallet: '11111111111111111111111111111112', usd: 5 })
  })

  it('not tradable returns with a toast and builds nothing', async () => {
    m.api.tradable.mockResolvedValue({ tradable: false })
    const r = await hook()
    await act(async () => {
      expect(await r.current.buy(card, 'like')).toBe('return')
      expect(await r.current.buy(card, 'like')).toBe('return')
    })
    expect(m.toast).toHaveBeenCalledWith('Not tradable yet', 'info')
    expect(m.api.swapBuild).not.toHaveBeenCalled()
    expect(m.api.tradable).toHaveBeenCalledTimes(2)
  })

  it('re-shows the sheet when price impact rises by more than 1 point', async () => {
    m.send.mockRejectedValueOnce(new Error('block height exceeded')).mockResolvedValueOnce('SIG2')
    m.api.swapBuild
      .mockResolvedValueOnce(build(5, { outAmount: '1000', priceImpactPct: 0.5 }))
      .mockResolvedValueOnce(build(5, { outAmount: '1000', priceImpactPct: 2.5 }))
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.confirm).toHaveBeenCalledTimes(2)
  })

  it('out of right swipes: toasts and returns before building', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today", 'error')
    expect(m.api.swapBuild).not.toHaveBeenCalled()
  })

  it('sells are exempt from the swipe allowance', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.sell('So11111111111111111111111111111111111111112', 100, 'WIF')
    })
    expect(out).toBe(true)
  })

  it('a not-tradable answer is not cached (may be a transient upstream failure)', async () => {
    m.api.tradable.mockResolvedValueOnce({ tradable: false }).mockResolvedValueOnce({ tradable: true })
    const r = await hook()
    await act(async () => {
      expect(await r.current.buy(card, 'like')).toBe('return')
      expect(await r.current.buy(card, 'like')).toBe('advance')
    })
    expect(m.api.tradable).toHaveBeenCalledTimes(2)
  })

  it('a dropped record toasts that the match was not saved', async () => {
    m.api.recordSwipe.mockRejectedValue(
      Object.assign(new m.ApiError(400, 'verification_failed'), { detail: 'tx_too_old' }),
    )
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith("Bought, but couldn't save this match", 'error')
    expect(useMatchOverlay.getState().match).toBeNull()
  })

  it('a 429 on record toasts and shows no overlay', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(429, 'allowance_exceeded'))
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today", 'error')
    expect(useMatchOverlay.getState().match).toBeNull()
  })

  it('displays at most 6 decimals', async () => {
    m.api.swapBuild.mockResolvedValue(build(5, { outAmount: '1234567891', priceImpactPct: 1.23456 }))
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ quote: expect.objectContaining({ outAmount: '1234.567891', priceImpactPct: 1.23 }) }),
    )
  })

  it('cancelling the confirm sheet returns without signing', async () => {
    m.confirm.mockResolvedValue(false)
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.send).not.toHaveBeenCalled()
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
  })

  it('confirm sheet gets UI-unit outAmount from mint decimals', async () => {
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        side: 'buy',
        quote: expect.objectContaining({ usd: 5, outAmount: '1.234567', symbol: 'WIF', slippageBps: 500 }),
      }),
    )
  })

  it('omits the amount when decimals cannot be read', async () => {
    m.mintInfo.mockRejectedValue(new Error('rpc down'))
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ quote: expect.objectContaining({ outAmount: null }) }),
    )
  })

  it('success signs on mainnet, records buy and shows the mainnet match', async () => {
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.send).toHaveBeenCalledWith(expect.anything(), 'mainnet', expect.any(Uint8Array))
    expect(m.api.recordSwipe).toHaveBeenCalledWith({
      signature: 'SIG1',
      network: 'mainnet',
      mint: 'So11111111111111111111111111111111111111112',
      deck: 'fresh',
      kind: 'like',
      side: 'buy',
      tier: 'dinner',
      usdAmount: 5,
    })
    expect(useMatchOverlay.getState().match).toMatchObject({ signature: 'SIG1', network: 'mainnet', symbol: 'WIF' })
  })

  it('wallet rejection returns silently', async () => {
    m.send.mockRejectedValue(new m.WalletRejectedError('no'))
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.toast).not.toHaveBeenCalled()
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
  })

  it('a first-attempt blockhash-expired error rebuilds once and re-prompts the wallet (tokens out within 2%)', async () => {
    m.send.mockRejectedValueOnce(new Error('Blockhash not found')).mockResolvedValueOnce('SIG2')
    m.api.swapBuild
      .mockResolvedValueOnce(build(5, { outAmount: '1000' }))
      .mockResolvedValueOnce(build(5, { outAmount: '990', priceImpactPct: 1.2 }))
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.api.swapBuild).toHaveBeenCalledTimes(2)
    expect(m.send).toHaveBeenCalledTimes(2)
    expect(m.confirm).toHaveBeenCalledTimes(1)
    expect(m.api.recordSwipe).toHaveBeenCalledWith(expect.objectContaining({ signature: 'SIG2' }))
  })

  it('re-shows the confirm sheet when the rebuilt buy gives >2% fewer tokens (usd is echoed by the Worker)', async () => {
    m.send.mockRejectedValueOnce(new Error('block height exceeded')).mockResolvedValueOnce('SIG2')
    m.api.swapBuild
      .mockResolvedValueOnce(build(5, { outAmount: '1000' }))
      .mockResolvedValueOnce(build(5, { outAmount: '900' }))
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.confirm).toHaveBeenCalledTimes(2)
    expect(m.send).toHaveBeenCalledTimes(2)
  })

  it('declining the re-shown sheet returns without a second send', async () => {
    m.send.mockRejectedValueOnce(new Error('block height exceeded'))
    m.api.swapBuild
      .mockResolvedValueOnce(build(5, { outAmount: '1000' }))
      .mockResolvedValueOnce(build(5, { outAmount: '500' }))
    m.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.send).toHaveBeenCalledTimes(1)
  })

  it('a second blockhash failure toasts Price moved and does not rebuild again', async () => {
    m.send.mockRejectedValue(new Error('Transaction expired'))
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.api.swapBuild).toHaveBeenCalledTimes(2)
    expect(m.send).toHaveBeenCalledTimes(2)
    expect(m.toast).toHaveBeenCalledWith('Price moved, try again', 'error')
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
  })

  it('a non-blockhash wallet error does not rebuild', async () => {
    m.send.mockRejectedValue(new m.WalletUnavailableError('down'))
    const r = await hook()
    await act(async () => {
      await r.current.buy(card, 'like')
    })
    expect(m.api.swapBuild).toHaveBeenCalledTimes(1)
    expect(m.toast).toHaveBeenCalledWith(expect.stringMatching(/^Wallet unavailable/), 'error')
  })

  it('a failed tx toasts and records nothing', async () => {
    m.statuses.mockReturnValue([{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'x'] } }])
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('return')
    expect(m.toast).toHaveBeenCalledWith('Transaction failed, try again', 'error')
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
  })

  it('transient record failures are queued with the wallet and still advance', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
    const r = await hook()
    let out
    await act(async () => {
      out = await r.current.buy(card, 'like')
    })
    expect(out).toBe('advance')
    expect(m.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ signature: 'SIG1', network: 'mainnet', side: 'buy', wallet: expect.any(String) }),
    )
  })

  describe('swipe progress', () => {
    let steps: (SwipeStep | null)[]
    let unsub: () => void
    beforeEach(() => {
      useSwipeProgress.getState().clear()
      steps = []
      unsub = useSwipeProgress.subscribe((s, prev) => {
        if (s.step !== prev.step && s.step !== null && s.step !== 'choosing') steps.push(s.step)
      })
    })
    afterEach(() => unsub())
    const idle = () => expect(useSwipeProgress.getState()).toMatchObject({ mint: null, step: null })
    const buy = async () => {
      const r = await hook()
      let out
      await act(async () => {
        out = await r.current.buy(card, 'like')
      })
      return out
    }

    it('buy reports quote → awaiting_signature → confirming and clears after success', async () => {
      expect(await buy()).toBe('advance')
      expect(steps).toEqual(['quote', 'awaiting_signature', 'confirming'])
      idle()
    })

    it('clears when the confirm sheet is cancelled', async () => {
      m.confirm.mockResolvedValue(false)
      expect(await buy()).toBe('return')
      expect(steps).toEqual(['quote'])
      idle()
    })

    it('clears on a wallet rejection and on a failed tx', async () => {
      m.send.mockRejectedValueOnce(new m.WalletRejectedError('no'))
      expect(await buy()).toBe('return')
      idle()
      m.statuses.mockReturnValue([{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'x'] } }])
      expect(await buy()).toBe('return')
      idle()
    })

    it('clears when an error escapes buy', async () => {
      m.api.swapBuild.mockRejectedValue(new m.ApiError(400, 'no_route'))
      m.toast.mockImplementation(() => {
        throw new Error('toast exploded')
      })
      const r = await hook()
      await act(async () => {
        await expect(r.current.buy(card, 'like')).rejects.toThrow('toast exploded')
      })
      m.toast.mockReset()
      idle()
    })

    it('the match screen gets the entry price from the record response', async () => {
      m.api.recordSwipe.mockResolvedValue({ recorded: true, match: { mint: card.mint, entryPriceUsd: 2.5 } })
      await buy()
      expect(useMatchOverlay.getState().match).toMatchObject({ mint: card.mint, priceUsd: 2.5 })
    })

    it('a queued mainnet record shows the Match screen as syncing', async () => {
      m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
      await buy()
      expect(useMatchOverlay.getState().match).toMatchObject({ mint: card.mint, syncing: true })
    })

    it('a sell from the profile never shows deck progress', async () => {
      const r = await hook()
      await act(async () => {
        await r.current.sell(card.mint, 50, 'WIF')
      })
      expect(steps).toEqual([])
    })
  })

  describe('sell', () => {
    it('builds with percent, confirms as a sell, records side sell and toasts Sold', async () => {
      m.api.swapBuild.mockResolvedValue(build(12.34))
      const r = await hook()
      let out
      await act(async () => {
        out = await r.current.sell('So11111111111111111111111111111111111111112', 50, 'WIF')
      })
      expect(out).toBe(true)
      expect(m.api.tradable).not.toHaveBeenCalled()
      expect(m.api.swapBuild).toHaveBeenCalledWith({
        mint: 'So11111111111111111111111111111111111111112',
        side: 'sell',
        percent: 50,
      })
      expect(m.confirm).toHaveBeenCalledWith(expect.objectContaining({ side: 'sell', percent: 50 }))
      expect(m.api.recordSwipe).toHaveBeenCalledWith(
        expect.objectContaining({ side: 'sell', network: 'mainnet', percent: 50 }),
      )
      expect(m.toast).toHaveBeenCalledWith('Sold', 'success')
    })

    it('no_balance toasts Nothing to sell', async () => {
      m.api.swapBuild.mockRejectedValue(new m.ApiError(400, 'no_balance'))
      const r = await hook()
      let out
      await act(async () => {
        out = await r.current.sell('So11111111111111111111111111111111111111112', 100, 'WIF')
      })
      expect(out).toBe(false)
      expect(m.toast).toHaveBeenCalledWith('Nothing to sell', 'error')
    })

    it.each([0, -5, 101, NaN])('rejects percent %s without calling the API', async (p) => {
      const r = await hook()
      let out
      await act(async () => {
        out = await r.current.sell('So11111111111111111111111111111111111111112', p, 'WIF')
      })
      expect(out).toBe(false)
      expect(m.api.swapBuild).not.toHaveBeenCalled()
    })

    const MINT = 'So11111111111111111111111111111111111111112'
    const seedMatch = () => {
      resetMatches()
      useMatches.setState({
        network: 'mainnet',
        byMint: { [MINT]: { mint: MINT, network: 'mainnet', symbol: 'WIF' } as never },
      })
    }

    it('a 100% sell removes the match from the matches store (every caller, incl. the Matches tab)', async () => {
      seedMatch()
      const r = await hook()
      await act(async () => {
        await r.current.sell(MINT, 100, 'WIF')
      })
      expect(useMatches.getState().isMatched(MINT)).toBe(false)
    })

    it('a partial sell keeps the match', async () => {
      seedMatch()
      const r = await hook()
      await act(async () => {
        await r.current.sell(MINT, 50, 'WIF')
      })
      expect(useMatches.getState().isMatched(MINT)).toBe(true)
    })

    it('a cancelled 100% sell keeps the match', async () => {
      seedMatch()
      m.confirm.mockResolvedValue(false)
      const r = await hook()
      await act(async () => {
        await r.current.sell(MINT, 100, 'WIF')
      })
      expect(useMatches.getState().isMatched(MINT)).toBe(true)
    })

    it('cancel returns false', async () => {
      m.confirm.mockResolvedValue(false)
      const r = await hook()
      let out
      await act(async () => {
        out = await r.current.sell('So11111111111111111111111111111111111111112', 100, 'WIF')
      })
      expect(out).toBe(false)
      expect(m.send).not.toHaveBeenCalled()
    })
  })
})
