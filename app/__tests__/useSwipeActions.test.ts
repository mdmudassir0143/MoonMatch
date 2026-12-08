import type { Me, TokenCard } from '@moonmatch/shared'
import { act, renderHook } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
    api: { faucet: vi.fn(), recordSwipe: vi.fn(), me: vi.fn() },
    toast: vi.fn(),
    sendTransactions: vi.fn(),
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
  withWallet: (_w: unknown, _n: string, fn: (c: unknown) => unknown) => fn({}),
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
    getSignatureStatuses: () => ({ send: async () => ({ value: [{ confirmationStatus: 'confirmed', err: null }] }) }),
  }),
}))
vi.mock('../src/solana/sleep', () => ({ sleep: async () => {} }))
vi.mock('../src/swap/mainnetBuy', () => ({ mainnetBuy: m.mainnetBuy }))
vi.mock('../src/deck/pendingSwipes', async (orig) => ({
  ...(await orig<typeof import('../src/deck/pendingSwipes')>()),
  enqueuePendingSwipe: m.enqueue,
}))

import { useStore } from '../src/state/store'
import { useSwipeActions } from '../src/deck/useSwipeActions'

const card = { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', imageUrl: null } as TokenCard
const me = { dailyAllowance: 50, rightSwipesUsedToday: 0 } as Me
const SOL = 1_000_000_000n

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
    m.sendTransactions.mockResolvedValue('sig1')
    m.api.recordSwipe.mockResolvedValue({ recorded: true })
    m.api.me.mockResolvedValue({ ...me, rightSwipesUsedToday: 1 })
    m.mainnetBuy.mockResolvedValue('return')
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
    expect(m.toast).toHaveBeenCalledWith('Wallet unavailable', 'error')
  })

  it('an existing like PDA advances with Already matched and signs nothing', async () => {
    m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Already matched 💘', 'info')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('an "already in use" program error maps to Already matched', async () => {
    m.sendTransactions.mockRejectedValue(new m.WalletUnavailableError('custom program error: account already in use'))
    expect(await swipe('right')).toBe('advance')
    expect(m.toast).toHaveBeenCalledWith('Already matched 💘', 'info')
  })

  it('up on an existing plain like upgrades with one instruction', async () => {
    m.rpc.accounts.mockReturnValue([{ data: ['', 'base64'] }, likeAccount(0)])
    expect(await swipe('up')).toBe('advance')
    expect(m.sendTransactions.mock.calls[0][0]).toHaveLength(1)
    expect(m.api.recordSwipe).toHaveBeenCalledWith(expect.objectContaining({ kind: 'super', signature: 'sig1' }))
  })

  it('faucet 503 returns with a toast', async () => {
    m.rpc.balance.mockReturnValue(0n)
    m.api.faucet.mockRejectedValue(new m.ApiError(503, 'faucet_unavailable'))
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("Couldn't top up practice SOL, try again shortly", 'error')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('faucet cooldown with no fee balance returns with a toast', async () => {
    m.rpc.balance.mockReturnValue(0n)
    m.api.faucet.mockResolvedValue({ sent: false, reason: 'cooldown' })
    expect(await swipe('right')).toBe('return')
    expect(m.toast).toHaveBeenCalledWith("Couldn't top up practice SOL, try again shortly", 'error')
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
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today 💔", 'error')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })

  it('success records the swipe and refreshes me', async () => {
    expect(await swipe('right')).toBe('advance')
    expect(m.api.recordSwipe).toHaveBeenCalledWith({
      signature: 'sig1',
      network: 'devnet',
      mint: card.mint,
      deck: 'fresh',
      kind: 'like',
    })
    expect(useStore.getState().me?.rightSwipesUsedToday).toBe(1)
  })

  it('retries transient record failures, then queues and still advances', async () => {
    m.api.recordSwipe.mockRejectedValue(new m.ApiError(503, 'verification_unavailable'))
    expect(await swipe('right')).toBe('advance')
    expect(m.api.recordSwipe).toHaveBeenCalledTimes(4)
    expect(m.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ signature: 'sig1', mint: card.mint, kind: 'like' }),
    )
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
    expect(m.toast).toHaveBeenCalledWith("You're out of right swipes today 💔", 'error')
  })

  it('mainnet delegates to mainnetBuy', async () => {
    useStore.setState({ network: 'mainnet' })
    expect(await swipe('up')).toBe('return')
    expect(m.mainnetBuy).toHaveBeenCalledWith(card, 'super')
    expect(m.sendTransactions).not.toHaveBeenCalled()
  })
})
