import { FAUCET, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { address } from '@solana/kit'
import { useCallback, useEffect, useRef } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError, type PositionSummary } from '../api'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { refreshBankroll, useBankroll } from '../dates/bankrollStore'
import { requestDate } from '../dates/dateSheetStore'
import { formatQty } from '../dates/money'
import { practiceDateError } from '../dates/practice'
import type { DateChoice } from '../dates/tiers'
import { requestPracticeConfirm } from '../swap/confirmStore'
import { useMatches } from '../matches/matchesStore'
import { buildLikeTx, fetchLikeState } from '../solana/likeTx'
import { connectionFor, type Connection } from '../solana/rpc'
import { waitForConfirmation } from '../solana/confirmTx'
import { sendOnNetwork } from '../solana/sendTx'
import { sleep } from '../solana/sleep'
import { useStore } from '../state/store'
import { useSwap } from '../swap/useSwap'
import { celebrateMatch, useMatchOverlay, type DatePosition } from './matchOverlayStore'
import { checkAllowance } from './allowance'
import { refreshMe } from './pendingSwipes'
import { recordSwipeDetailed } from './recordSwipe'
import { setSwipeStep, setSwipeTier, trackSwipe, useSwipeProgress } from './swipeProgress'
import { WalletRejectedError, withWallet } from '../wallet/sign'

const LAMPORTS_PER_SOL = 1_000_000_000
const FAUCET_MIN = BigInt(Math.round(FAUCET.minBalanceSol * LAMPORTS_PER_SOL))
/** Below this the user cannot even pay fees / rent for the like. */
const FEE_MIN = BigInt(0.003 * LAMPORTS_PER_SOL)

const MSG = {
  outOfSwipes: copy.toasts.outOfSwipes,
  alreadyMatched: copy.toasts.alreadyMatched,
  faucet: "Couldn't top up free SOL, try again shortly",
  wallet: 'Wallet unavailable',
  txFailed: 'Transaction failed, try again',
  badMint: "This token can't be liked",
  notSaved: "Liked on-chain, but couldn't save this match",
  rematchUnavailable: copy.rematchUnavailable,
} as const

async function waitForBalanceIncrease(rpc: Connection, owner: ReturnType<typeof address>, before: bigint) {
  let last = before
  for (let i = 0; i < 10; i++) {
    last = (await rpc.getBalance(owner).send()).value
    if (last > before) return last
    await sleep(1000)
  }
  return last
}

const ALREADY_MATCHED = /already in use|custom program error: 0x0\b/i

/** The It's a date position block from a Worker position (Practice). */
export function toDatePosition(p: PositionSummary | null | undefined, cashUsd?: number): DatePosition | null {
  if (!p) return null
  return {
    investedUsd: p.investedUsd,
    holding: formatQty(p.qty),
    entryPriceUsd: p.entryPriceUsd,
    bankrollLeftUsd: typeof cashUsd === 'number' ? cashUsd : null,
  }
}

/**
 * Practice "How serious are you?" loop. With `confirm`, the Practice confirm sheet follows (Change amount / back
 * returns to the tiers). Before anything is signed the free cash is re-checked with GET /me/bankroll.
 */
async function choosePracticeDate(card: TokenCard, kind: SwipeKind, confirm: boolean): Promise<DateChoice | null> {
  let initial: DateChoice | null = null
  for (;;) {
    setSwipeStep(card.mint, 'choosing')
    const choice = await requestDate({
      mint: card.mint,
      symbol: card.symbol,
      imageUrl: card.imageUrl,
      network: 'devnet',
      kind,
      initial,
    })
    if (!choice) return null
    initial = choice
    setSwipeTier(card.mint, choice.tier)
    if (confirm) {
      const ok = await requestPracticeConfirm({
        symbol: card.symbol,
        imageUrl: card.imageUrl,
        tier: choice.tier,
        usd: choice.usd,
        priceUsd: card.priceUsd ?? null,
      })
      if (ok !== true) continue
    }
    const bankroll = await useBankroll.getState().load()
    if (bankroll && bankroll.cashUsd < choice.usd) {
      toast(copy.dating.notEnough, 'error')
      continue
    }
    return choice
  }
}

/**
 * The on-chain like already exists. If the token is still in this wallet's Practice matches it is
 * simply "Already matched"; if the user broke up with it, the Worker un-hides the match (re-match)
 * and the Match screen shows again, without signing anything.
 */
async function alreadyLiked(card: TokenCard): Promise<'advance' | 'return'> {
  const matches = useMatches.getState()
  await matches.ensureLoaded('devnet')
  const loaded = useMatches.getState()
  if (loaded.network === 'devnet' && loaded.isMatched(card.mint)) {
    toast(MSG.alreadyMatched, 'info')
    return 'advance'
  }
  // Re-dating a broken-up match: pick the date (nothing to sign, the on-chain like is the proof).
  const choice = await choosePracticeDate(card, 'like', false)
  if (!choice) return 'return'
  try {
    const { match, position, cashUsd } = await api.rematch(card.mint, 'devnet', {
      usdAmount: choice.usd,
      tier: choice.tier,
    })
    celebrateMatch(card, {
      signature: match.signature,
      network: 'devnet',
      kind: match.kind,
      deck: match.deck,
      row: match,
      date: { tier: choice.tier, position: toDatePosition(position, cashUsd) },
    })
    void useMatches.getState().load('devnet')
    refreshBankroll()
    return 'advance'
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      toast(MSG.alreadyMatched, 'info')
      return 'advance'
    }
    if (e instanceof ApiError && (e.code === 'insufficient_bankroll' || e.code === 'price_unavailable')) {
      toast(practiceDateError(e), 'error')
      return 'return'
    }
    toast(MSG.rematchUnavailable, 'error')
    return 'return'
  }
}

/** "Wallet unavailable" plus the wallet's own short reason, so a failed date can be diagnosed from a screenshot. */
function walletToast(reason: string): string {
  const r = reason.replace(/\s+/g, ' ').trim().slice(0, 140)
  return r && r !== MSG.wallet ? `${MSG.wallet}: ${r}` : MSG.wallet
}

/** Right swipe / Crush: Practice like on devnet, or a Real buy on mainnet. */
async function like(
  wallet: ReturnType<typeof useSeekerWallet>,
  swap: ReturnType<typeof useSwap>,
  card: TokenCard,
  kind: SwipeKind,
): Promise<'advance' | 'return'> {
  const { network, activeDeck } = useStore.getState()
  if (network === 'mainnet') return swap.buy(card, kind)

  const account = wallet.account?.address
  if (!account) {
    toast(MSG.wallet, 'error')
    return 'return'
  }
  const rpc = connectionFor('devnet')

  try {
    let mint: ReturnType<typeof address>
    try {
      mint = address(card.mint)
    } catch {
      toast(MSG.badMint, 'error')
      return 'return'
    }
    // 1. already matched? (an upgrade of an existing like to super is not a new right swipe)
    const state = await fetchLikeState(rpc, account, mint)
    const upgrade = state.like !== null && state.like.kind === 0 && kind === 'super'
    if (state.like && !upgrade) return await alreadyLiked(card)

    // 2. allowance, only for new likes
    if (!upgrade && !(await checkAllowance())) return 'return'

    // 3. how serious: tier, Practice confirm sheet, bankroll pre-check (nothing signed before this)
    const choice = await choosePracticeDate(card, kind, true)
    if (!choice) return 'return'

    // 4. practice SOL
    let balance = BigInt((await rpc.getBalance(account).send()).value)
    if (balance < FAUCET_MIN) {
      let sent = false
      try {
        setSwipeStep(card.mint, 'topping_up')
        const res = await api.faucet()
        sent = res.sent
      } catch (e) {
        if (e instanceof ApiError && e.status === 503) {
          toast(MSG.faucet, 'error')
          return 'return'
        }
      }
      if (sent) balance = await waitForBalanceIncrease(rpc, account, balance)
      if (balance < FEE_MIN) {
        toast(MSG.faucet, 'error')
        return 'return'
      }
    }

    // 5. sign + send
    const instructions = await buildLikeTx({
      wallet: account,
      mint,
      kind,
      profileExists: state.profileExists,
      upgrade,
    })
    let signature: string
    try {
      setSwipeStep(card.mint, 'awaiting_signature')
      signature = await withWallet(wallet, 'devnet', (client) => sendOnNetwork(client, 'devnet', account, instructions))
    } catch (e) {
      if (e instanceof WalletRejectedError) return 'return'
      if (!upgrade && ALREADY_MATCHED.test(e instanceof Error ? e.message : String(e))) {
        toast(MSG.alreadyMatched, 'info')
        return 'advance'
      }
      toast(walletToast(e instanceof Error ? e.message : String(e)), 'error')
      return 'return'
    }

    // 6. record, resiliently
    setSwipeStep(card.mint, 'confirming')
    if ((await waitForConfirmation(rpc, signature)) === 'failed') {
      toast(MSG.txFailed, 'error')
      return 'return'
    }
    const body = {
      signature,
      network: 'devnet' as const,
      mint: card.mint,
      deck: card.deck ?? activeDeck,
      kind,
      usdAmount: choice.usd,
      tier: choice.tier,
    }
    const { outcome, match, result } = await recordSwipeDetailed(body, account)
    if (outcome === 'allowance_exceeded') {
      toast(MSG.outOfSwipes, 'error')
      await refreshMe()
      return 'advance'
    }
    await refreshMe()
    if (outcome === 'dropped') {
      // Like is on-chain but the backend rejected it for good: no Match celebration (mirrors mainnet).
      toast(MSG.notSaved, 'error')
      return 'advance'
    }
    // 'recorded' or 'queued' (the pending queue will record it later). A short bankroll still matches (a like).
    celebrateMatch(card, {
      signature,
      network: 'devnet',
      kind,
      deck: body.deck,
      row: match,
      queued: outcome === 'queued',
      date: {
        tier: choice.tier,
        position: toDatePosition(result?.position, result?.cashUsd),
        bankrollShort: result?.bankrollShort === true,
      },
    })
    if (result?.bankrollShort) toast(copy.dating.bankrollShort, 'info')
    if (outcome === 'recorded') {
      const reload = useMatches.getState().load('devnet')
      if (!result) {
        // A retry answered already_recorded (no position in the answer): show the recorded position once loaded.
        void reload.then(() => {
          const e = useMatches.getState().byMint[card.mint]
          const shown = useMatchOverlay.getState().match
          if (!e || shown?.mint !== card.mint || !e.qty || !e.investedUsd) return
          useMatchOverlay.setState({
            match: {
              ...shown,
              position: {
                investedUsd: e.investedUsd,
                holding: formatQty(e.qty),
                entryPriceUsd: e.entryPriceUsd,
              },
            },
          })
        })
      }
    }
    refreshBankroll()
    return 'advance'
  } catch (e) {
    // RPC / unexpected failure before anything was signed.
    if (ALREADY_MATCHED.test(e instanceof Error ? e.message : String(e))) {
      toast(MSG.alreadyMatched, 'info')
      return 'advance'
    }
    toast(MSG.wallet, 'error')
    return 'return'
  }
}

export function useSwipeActions() {
  const wallet = useSeekerWallet()
  const swap = useSwap()
  /** Mint of this instance's in-flight swipe, so unmounting clears only our own progress overlay. */
  const tracked = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (tracked.current) useSwipeProgress.getState().clear(tracked.current)
    },
    [],
  )

  const onSwipe = useCallback(
    async (card: TokenCard, dir: 'left' | 'right' | 'up'): Promise<'advance' | 'return'> => {
      if (dir === 'left') return 'advance'
      tracked.current = card.mint
      try {
        return await trackSwipe(card.mint, () => like(wallet, swap, card, dir === 'up' ? 'super' : 'like'))
      } finally {
        if (tracked.current === card.mint) tracked.current = null
      }
    },
    [wallet, swap],
  )

  return { onSwipe }
}
