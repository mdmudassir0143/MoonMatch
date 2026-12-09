import type { Me, TokenCard } from '@moonmatch/shared'
import { getBase58Decoder } from '@solana/kit'
import { act, renderHook } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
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
    api: { faucet: vi.fn(), recordSwipe: vi.fn(), me: vi.fn(), matches: vi.fn(), rematch: vi.fn(), bankroll: vi.fn() },
    date: vi.fn(),
    practiceConfirm: vi.fn(),
    toast: vi.fn(),
    sendTransactions: vi.fn(),
    withWalletNetwork: vi.fn(),
    statuses: vi.fn(),
    rpc: { balance: vi.fn(), accounts: vi.fn() },
    mainnetBuy: vi.fn(),
    enqueue: vi.fn(),
  }
})

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: m.ApiError }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/wallet/sign', () => ({
  withWallet: (_w: unknown, n: string, fn: (c: unknown) => unknown) => {
    m.withWalletNetwork(n)
    return fn({
      signAndSendTransactions: async (txs: Uint8Array[]) => {
        const sig = await m.sendTransactions(txs)
        return [sig]
      },
    })
  },
  WalletRejectedError: m.WalletRejectedError,
  WalletUnavailableError: m.WalletUnavailableError,
}))
vi.mock('../components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({
    account: { address: '11111111111111111111111111111112' },
    identity: {},
    sendTransactions: m.sendTransactions,
  }),
}))
vi.mock('../src/solana/rpc', () => ({
  connectionFor: () => ({
    getBalance: () => ({ send: async () => ({ value: m.rpc.balance() }) }),
    getMultipleAccounts: () => ({ send: async () => ({ value: m.rpc.accounts() }) }),
    getSignatureStatuses: () => ({ send: async () => ({ value: m.statuses() }) }),
    getLatestBlockhash: () => ({
      send: async () => ({
        value: { blockhash: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi', lastValidBlockHeight: 1n },
      }),
    }),
  }),
}))
vi.mock('../src/solana/sleep', () => ({ sleep: async () => {} }))
vi.mock('../src/dates/dateSheetStore', () => ({ requestDate: m.date }))
vi.mock('../src/swap/confirmStore', () => ({ requestPracticeConfirm: m.practiceConfirm }))
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: m.mainnetBuy, sell: vi.fn() }) }))
vi.mock('../src/deck/pendingSwipes', async (orig) => ({
  ...(await orig<typeof import('../src/deck/pendingSwipes')>()),
  enqueuePendingSwipe: m.enqueue,
}))

import { useStore } from '../src/state/store'
import { useSwipeActions } from '../src/deck/useSwipeActions'
import { useMatchOverlay } from '../src/deck/matchOverlayStore'
import { useSwipeProgress, type SwipeStep } from '../src/deck/swipeProgress'
import { resetMatches, useMatches } from '../src/matches/matchesStore'
import { resetBankroll } from '../src/dates/bankrollStore'

const card = { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', imageUrl: null } as TokenCard
const matchEntry = {
  mint: 'So11111111111111111111111111111111111111112',
  symbol: 'SOL',
  imageUrl: null,
  network: 'devnet' as const,
  deck: 'fresh' as const,
  kind: 'like' as const,
  signature: 'S0',
  swipedAt: '2026-12-01T00:00:00Z',
  entryPriceUsd: 1,
  currentPriceUsd: 1,
  changePct: 0,
  usdAmount: null,
  isSuper: false,
}
const me = { dailyAllowance: 10, rightSwipesUsedToday: 0 } as Me
const SOL = 1_000_000_000n
const SIG = getBase58Decoder().decode(new Uint8Array(64).fill(1))

// A Like account: 8 disc + 32 user + 32 mint + kind + 8 slot + 8 ts + bump
function likeAccount(kind: number) {
  const b = new Uint8Array(90)
  b[72] = kind
  return { data: [Buffer.from(b).toString('base64'), 'base64'] }
}

async function swipe(dir: 'left' | 'right' | 'up') {
  const { result } = await renderHook(() => useSwipeActions())
  let out: string | undefined
  await act(async () => {
    out = await result.current.onSwipe(card, dir)
  })
  return out
}

describe('useSwipeActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState({ ...useStore.getInitialState(), me, network: 'devnet' }, true)
    m.rpc.balance.mockReturnValue(SOL)
    m.rpc.accounts.mockReturnValue([null, null])
    m.sendTransactions.mockResolvedValue(new Uint8Array(64).fill(1))
    m.statuses.mockReturnValue([{ confirmationStatus: 'confirmed', err: null }])
    m.api.recordSwipe.mockResolvedValue({ recorded: true })
    m.api.me.mockResolvedValue({ ...me, rightSwipesUsedToday: 1 })
    m.mainnetBuy.mockResolvedValue('return')
    m.api.matches.mockResolvedValue({ matches: [] })
    m.api.bankroll.mockResolvedValue({ cashUsd: 1000 })
    m.date.mockResolvedValue({ tier: 'dinner', usd: 50 })
    m.practiceConfirm.mockResolvedValue(true)
    resetBankroll()
    useMatchOverlay.setState({ match: null })
    resetMatches()
  })

  it('left advances without touching the wallet', async () => {
    expect(await swipe('left')).toBe('advance')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('a wallet rejection returns silently and records nothing', async () => {
    m.sendTransactions.mockRejectedValue(new m.WalletRejectedError('no'))
    expect(await swipe('right')).toBe('return')
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
    expect(m.toast).not.toHaveBeenCalled()
  })

  it('wallet unavailable returns with a toast', async () => {
    m.sendTransactions.mockRejectedValue(new m.WalletUnavailableError('down'))
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith(expect.stringMatching(/^Wallet unavailable/), 'error')
  })

  it('an existing like PDA advances with Already matched and signs nothing', async () => {
    // Still matched (visible in /matches): no re-match.
    useMatches.setState({ byMint: { [card.mint]: matchEntry }, network: 'devnet' })
    m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Already matched', 'info')
    expect(m.sendTransactions).not.toHaveBeenCalled()
    expect(m.api.rematch).not.toHaveBeenCalled()
  })

  describe('re-match after a Practice break-up', () => {
    const rematchRow = {
      ...matchEntry,
      kind: 'super' as const,
      signature: 'OLDSIG',
      entryPriceUsd: 2,
    }
    beforeEach(() => {
      useMatches.setState({ byMint: {}, network: 'devnet' })
      m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(1)])
    })

    it('an existing like PDA for an unmatched token re-matches instead of Already matched', async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      m.api.rematch.mockResolvedValue({ ok: true, match: rematchRow })
      expect(await swipe('right')).toBe('advance')
      expect(m.api.rematch).toHaveBeenCalledWith(card.mint, 'devnet', { usdAmount: 50, tier: 'dinner' })
      // Nothing to sign on a re-date: no Practice confirm sheet.
      expect(m.practiceConfirm).not.toHaveBeenCalled()
      expect(m.sendTransactions).not.toHaveBeenCalled()
      expect(m.toast).not.toHaveBeenCalledWith('Already matched', 'info')
      expect(useMatches.getState().byMint[card.mint]).toMatchObject({ signature: 'OLDSIG', entryPriceUsd: 2 })
      expect(useMatchOverlay.getState().match).toMatchObject({ mint: card.mint, signature: 'OLDSIG', priceUsd: 2 })
    })

    it('Crush on an unmatched super like re-matches too', async () => {
      m.api.rematch.mockResolvedValue({ ok: true, match: rematchRow })
      expect(await swipe('up')).toBe('advance')
      expect(m.api.rematch).toHaveBeenCalledTimes(1)
      expect(m.sendTransactions).not.toHaveBeenCalled()
    })

    it('a 404 not_liked falls back to Already matched', async () => {
      m.api.rematch.mockRejectedValue(new m.ApiError(404, 'not_liked'))
      expect(await swipe('right')).toBe('advance')
      expect(m.toast).toHaveBeenCalledWith('Already matched', 'info')
      expect(useMatchOverlay.getState().match).toBeNull()
    })

    it("a 503 toasts Couldn't reach Solana and returns the card", async () => {
      m.api.rematch.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
      expect(await swipe('right')).toBe('return')
      expect(m.toast).toHaveBeenCalledWith("Couldn't reach Solana, try again", 'error')
      expect(useMatches.getState().byMint[card.mint]).toBeUndefined()
      expect(useMatchOverlay.getState().match).toBeNull()
    })

    it('loads devnet matches first when the store is not loaded yet', async () => {
      resetMatches()
      m.api.matches.mockResolvedValue({ matches: [{ ...matchEntry, entryPriceUsd: 1 }] })
      expect(await swipe('right')).toBe('advance')
      expect(m.api.matches).toHaveBeenCalledWith('devnet')
      expect(m.api.rematch).not.toHaveBeenCalled()
      expect(m.toast).toHaveBeenCalledWith('Already matched', 'info')
    })
  })

  it('an "already in use" program error maps to Already matched', async () => {
    m.sendTransactions.mockRejectedValue(new m.WalletUnavailableError('custom program error: account already in use'))
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Already matched', 'info')
  })

  it('up on an existing plain like upgrades with one instruction', async () => {
    m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
    expect(await swipe('up')).toBe('advance')
    expect(m.sendTransactions).toHaveBeenCalledTimes(1)
    expect(m.api.recordSwipe).toHaveBeenCalledWith(expect.objectContaining({ kind: 'super', signature: SIG }))
  })

  it('faucet 503 returns with a toast', async () => {
    m.rpc.balance.mockReturnValue(0n)
    m.api.faucet.mockRejectedValue(new m.ApiError(503, 'faucet_unavailable'))
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("Couldn't top up free SOL, try again shortly", 'error')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('faucet cooldown with no fee balance returns with a toast', async () => {
    m.rpc.balance.mockReturnValue(0n)
    m.api.faucet.mockResolvedValue({ sent: false, reason: 'cooldown' })
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("Couldn't top up free SOL, try again shortly", 'error')
  })

  it('does not call the faucet when balance is sufficient', async () => {
    await swipe('right')
    expect(m.api.faucet).not.toHaveBeenCalled()
  })

  it('tops up from the faucet, waits for the balance, then signs', async () => {
    m.rpc.balance.mockReturnValueOnce(0n).mockReturnValue(SOL)
    m.api.faucet.mockResolvedValue({ sent: true, signature: 'f' })
    expect(await swipe('right')).toBe('advance')
    expect(m.sendTransactions).toHaveBeenCalled()
  })

  it('out of allowance returns with a toast before any chain work', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today", 'error')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('success records the swipe and refreshes me', async () => {
    expect(await swipe('right')).toBe('advance')
    expect(m.api.recordSwipe).toHaveBeenCalledWith({
      signature: SIG,
      network: 'devnet',
      mint: card.mint,
      deck: 'fresh',
      kind: 'like',
      usdAmount: 50,
      tier: 'dinner',
    })
    expect(useStore.getState().me?.rightSwipesUsedToday).toBe(1)
  })

  it('retries transient record failures, then queues and still advances', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
    expect(await swipe('right')).toBe('advance')
    expect(m.api.recordSwipe).toHaveBeenCalledTimes(4)
    expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ signature: SIG, mint: card.mint, kind: 'like' }))
  })

  it('treats 400 already_recorded as success', async () => {
    m.api.recordSwipe.mockRejectedValue(
      Object.assign(new m.ApiError(400, 'verification_failed'), { detail: 'already_recorded' }),
    )
    expect(await swipe('right')).toBe('advance')
    expect(m.enqueue).not.toHaveBeenCalled()
  })

  it('a 429 from record toasts and advances', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(429, 'allowance_exceeded'))
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today", 'error')
  })

  it('signs on the devnet chain explicitly', async () => {
    await swipe('right')
    expect(m.withWalletNetwork).toHaveBeenCalledWith('devnet')
  })

  it('a failed tx toasts, returns, and records nothing', async () => {
    m.statuses.mockReturnValue([{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'x'] } }])
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith('Transaction failed, try again', 'error')
    expect(m.api.recordSwipe).not.toHaveBeenCalled()
  })

  it.each(['tx_not_found', 'like_account_not_found'])('400 %s is retried then queued', async (detail) => {
    m.api.recordSwipe.mockRejectedValue(Object.assign(new m.ApiError(400, 'verification_failed'), { detail }))
    expect(await swipe('right')).toBe('advance')
    expect(m.api.recordSwipe).toHaveBeenCalledTimes(4)
    expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ signature: SIG, wallet: expect.any(String) }))
  })

  it('a final 400 is not queued', async () => {
    m.api.recordSwipe.mockRejectedValue(
      Object.assign(new m.ApiError(400, 'verification_failed'), { detail: 'tx_too_old' }),
    )
    await swipe('right')
    expect(m.api.recordSwipe).toHaveBeenCalledTimes(1)
    expect(m.enqueue).not.toHaveBeenCalled()
  })

  it('a 401 during record is queued', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(401, 'unauthorized'))
    await swipe('right')
    expect(m.enqueue).toHaveBeenCalled()
  })

  it('an invalid mint toasts and returns', async () => {
    const { result } = await renderHook(() => useSwipeActions())
    let out: string | undefined
    await act(async () => {
      out = await result.current.onSwipe({ ...card, mint: 'not-a-mint' }, 'right')
    })
    expect(out).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("This token can't be liked", 'error')
  })

  it('custom program error 0x0 on create maps to Already matched', async () => {
    m.sendTransactions.mockRejectedValue(new m.WalletUnavailableError('Simulation failed: custom program error: 0x0'))
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Already matched', 'info')
  })

  it('needs 0.003 SOL after the faucet', async () => {
    m.rpc.balance.mockReturnValue(2_000_000n)
    m.api.faucet.mockResolvedValue({ sent: false, reason: 'cooldown' })
    expect(await swipe('right')).toBe('return')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('a dropped record toasts not-saved and shows no Match overlay', async () => {
    m.api.recordSwipe.mockRejectedValue(
      Object.assign(new m.ApiError(400, 'verification_failed'), { detail: 'tx_too_old' }),
    )
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith("Liked on-chain, but couldn't save this match", 'error')
    expect(useMatchOverlay.getState().match).toBeNull()
  })

  it('a queued record still shows the Match overlay', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
    expect(await swipe('right')).toBe('advance')
    expect(useMatchOverlay.getState().match).toMatchObject({ signature: SIG, network: 'devnet' })
  })

  it('a recorded like shows the Match overlay', async () => {
    expect(await swipe('right')).toBe('advance')
    expect(useMatchOverlay.getState().match).toMatchObject({ signature: SIG, network: 'devnet' })
  })

  it('an out-of-allowance user can still upgrade an existing like to super', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
    expect(await swipe('up')).toBe('advance')
    expect(m.sendTransactions).toHaveBeenCalledTimes(1)
    expect(m.toast).not.toHaveBeenCalledWith("You're out of right swipes today", 'error')
  })

  it('out of allowance blocks a new like before the faucet runs', async () => {
    useStore.setState({ me: { ...me, rightSwipesUsedToday: 50 } })
    m.rpc.balance.mockReturnValue(0n)
    expect(await swipe('right')).toBe('return')
    expect(m.api.faucet).not.toHaveBeenCalled()
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('mainnet delegates to mainnetBuy', async () => {
    useStore.setState({ network: 'mainnet' })
    expect(await swipe('up')).toBe('return')
    expect(m.mainnetBuy).toHaveBeenCalledWith(card, 'super')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  describe('swipe progress', () => {
    let steps: (SwipeStep | null)[]
    let unsub: () => void
    beforeEach(() => {
      useSwipeProgress.getState().clear()
      useMatches.setState(useMatches.getInitialState(), true)
      steps = []
      unsub = useSwipeProgress.subscribe((s, prev) => {
        // 'choosing' (tier / confirm sheets open) is covered by its own tests.
        if (s.step !== prev.step && s.step !== null && s.step !== 'choosing') steps.push(s.step)
      })
    })
    afterEach(() => unsub())
    const idle = () => expect(useSwipeProgress.getState()).toMatchObject({ mint: null, step: null })

    it('reports awaiting_signature then confirming, and clears after success', async () => {
      expect(await swipe('right')).toBe('advance')
      expect(steps).toEqual(['awaiting_signature', 'confirming'])
      idle()
    })

    it('reports topping_up only when the faucet is actually called', async () => {
      m.rpc.balance.mockReturnValueOnce(0n).mockReturnValue(SOL)
      m.api.faucet.mockResolvedValue({ sent: true, signature: 'f' })
      await swipe('right')
      expect(steps).toEqual(['topping_up', 'awaiting_signature', 'confirming'])
      idle()
    })

    it('clears on a wallet rejection (return)', async () => {
      m.sendTransactions.mockRejectedValue(new m.WalletRejectedError('no'))
      expect(await swipe('right')).toBe('return')
      expect(steps).toEqual(['awaiting_signature'])
      idle()
    })

    it('clears when something throws mid-swipe (handled → return)', async () => {
      m.rpc.accounts.mockImplementation(() => {
        throw new Error('rpc down')
      })
      expect(await swipe('right')).toBe('return')
      idle()
    })

    it('clears even when the error escapes onSwipe', async () => {
      m.rpc.accounts.mockImplementation(() => {
        throw new Error('rpc down')
      })
      m.toast.mockImplementation(() => {
        throw new Error('toast exploded')
      })
      const { result } = await renderHook(() => useSwipeActions())
      await act(async () => {
        await expect(result.current.onSwipe(card, 'right')).rejects.toThrow('toast exploded')
      })
      m.toast.mockReset()
      idle()
    })

    it('clears on unmount while a swipe is still in flight', async () => {
      let release: (v: Uint8Array) => void = () => {}
      m.sendTransactions.mockReturnValue(new Promise<Uint8Array>((r) => (release = r)))
      const { result, unmount } = await renderHook(() => useSwipeActions())
      let p: Promise<unknown> = Promise.resolve()
      await act(async () => {
        p = result.current.onSwipe(card, 'right')
        for (let i = 0; i < 50 && useSwipeProgress.getState().step !== 'awaiting_signature'; i++) {
          await new Promise((r) => setTimeout(r, 0))
        }
      })
      expect(useSwipeProgress.getState().step).toBe('awaiting_signature')
      await unmount()
      idle()
      release(new Uint8Array(64).fill(1))
      await act(async () => {
        await p
      })
      idle()
    })

    it('a recorded match lands in the matches store with the entry price from the record response', async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      m.api.recordSwipe.mockResolvedValue({
        recorded: true,
        match: { mint: card.mint, entryPriceUsd: 0.0412, signature: SIG, network: 'devnet' },
      })
      await swipe('right')
      expect(useMatches.getState().isMatched(card.mint)).toBe(true)
      expect(useMatchOverlay.getState().match).toMatchObject({ mint: card.mint, priceUsd: 0.0412 })
    })

    it('without a match row in the response the card price is used', async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      await swipe('right')
      expect(useMatches.getState().isMatched(card.mint)).toBe(true)
      expect(useMatchOverlay.getState().match).toMatchObject({ mint: card.mint, priceUsd: null })
      // Unknown entry price is null in the store, never 0.
      expect(useMatches.getState().byMint[card.mint].entryPriceUsd).toBeNull()
    })

    it('a recorded match enables Message; a queued one shows it as syncing', async () => {
      await swipe('right')
      expect(useMatchOverlay.getState().match?.syncing).toBe(false)
      useMatches.setState(useMatches.getInitialState(), true)
      m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
      await swipe('right')
      expect(useMatchOverlay.getState().match?.syncing).toBe(true)
    })

    it('a Crush on a matched Practice plain like upgrades it and marks the match super', async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      useMatches.getState().add({
        mint: card.mint,
        symbol: 'SOL',
        imageUrl: null,
        network: 'devnet',
        deck: 'fresh',
        kind: 'like',
        signature: 'old',
        swipedAt: '2026-12-01T00:00:00Z',
        entryPriceUsd: 1,
        currentPriceUsd: null,
        changePct: null,
        usdAmount: null,
      })
      m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
      expect(await swipe('up')).toBe('advance')
      expect(m.sendTransactions).toHaveBeenCalledTimes(1)
      expect(useMatches.getState().byMint[card.mint]).toMatchObject({ isSuper: true, entryPriceUsd: 1 })
    })
  })

  describe('dates (Practice)', () => {
    it('passing on the tier sheet returns the card: nothing signed or recorded', async () => {
      m.date.mockResolvedValue(null)
      expect(await swipe('right')).toBe('return')
      expect(m.sendTransactions).not.toHaveBeenCalled()
      expect(m.api.recordSwipe).not.toHaveBeenCalled()
      expect(m.api.faucet).not.toHaveBeenCalled()
    })

    it('a Crush asks the tier sheet as a Crush', async () => {
      await swipe('up')
      expect(m.date).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'super', network: 'devnet', mint: card.mint }),
      )
    })

    it('Change amount on the confirm sheet goes back to the tiers with the last choice', async () => {
      m.practiceConfirm.mockResolvedValueOnce('change').mockResolvedValueOnce(true)
      m.date.mockResolvedValueOnce({ tier: 'dinner', usd: 50 }).mockResolvedValueOnce({ tier: 'coffee', usd: 10 })
      expect(await swipe('right')).toBe('advance')
      expect(m.date).toHaveBeenCalledTimes(2)
      expect(m.date.mock.calls[1][0].initial).toEqual({ tier: 'dinner', usd: 50 })
      expect(m.api.recordSwipe).toHaveBeenCalledWith(expect.objectContaining({ usdAmount: 10, tier: 'coffee' }))
    })

    it('pre-checks the bankroll before signing: short cash goes back to the tiers', async () => {
      m.api.bankroll.mockResolvedValue({ cashUsd: 20 })
      m.date.mockResolvedValueOnce({ tier: 'dinner', usd: 50 }).mockResolvedValueOnce(null)
      expect(await swipe('right')).toBe('return')
      expect(m.toast).toHaveBeenCalledWith('Not enough in your date fund for this date', 'error')
      expect(m.sendTransactions).not.toHaveBeenCalled()
    })

    it("shows the paper position and bankroll left on the It's a date screen", async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      m.api.recordSwipe.mockResolvedValue({
        recorded: true,
        match: { mint: card.mint, entryPriceUsd: 2, signature: SIG, network: 'devnet' },
        position: { investedUsd: 50, qty: 25, entryPriceUsd: 2, tier: 'dinner' },
        bankrollShort: false,
        cashUsd: 950,
      })
      await swipe('right')
      expect(useMatchOverlay.getState().match).toMatchObject({
        tier: 'dinner',
        bankrollShort: false,
        position: { investedUsd: 50, holding: '25', entryPriceUsd: 2, bankrollLeftUsd: 950 },
      })
    })

    it('bankrollShort: saved as a like, no position, the match still shows', async () => {
      m.api.matches.mockReturnValue(new Promise(() => {}))
      m.api.recordSwipe.mockResolvedValue({
        recorded: true,
        match: { mint: card.mint, entryPriceUsd: 2, signature: SIG, network: 'devnet' },
        position: null,
        bankrollShort: true,
        cashUsd: 5,
      })
      expect(await swipe('right')).toBe('advance')
      expect(useMatchOverlay.getState().match).toMatchObject({ tier: 'dinner', position: null, bankrollShort: true })
      expect(m.toast).toHaveBeenCalledWith('Saved as a like. Not enough in your date fund for this date', 'info')
      expect(useMatches.getState().isMatched(card.mint)).toBe(true)
    })

    it('a queued date keeps its amount for the pending queue', async () => {
      m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
      await swipe('right')
      expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ usdAmount: 50, tier: 'dinner' }))
    })
  })
})
