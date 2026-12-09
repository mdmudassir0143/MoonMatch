import { DEFAULT_SPEND, SPEND_LIMITS, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { getBase64Encoder } from '@solana/kit'
import { useCallback, useEffect, useRef } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError, type SwapBuild } from '../api'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { checkAllowance } from '../deck/allowance'
import { requestDate } from '../dates/dateSheetStore'
import type { DateChoice } from '../dates/tiers'
import { celebrateMatch } from '../deck/matchOverlayStore'
import { useMatches } from '../matches/matchesStore'
import { refreshMe } from '../deck/pendingSwipes'
import { recordSwipeDetailed, recordSwipeResilient } from '../deck/recordSwipe'
import { setSwipeStep, setSwipeTier, trackSwipe, useSwipeProgress } from '../deck/swipeProgress'
import { waitForConfirmation } from '../solana/confirmTx'
import { connectionFor } from '../solana/rpc'
import { sendPrebuiltOnNetwork } from '../solana/sendTx'
import { useStore } from '../state/store'
import { WalletRejectedError } from '../wallet/sign'
import { displayAmount, formatUnits, getMintDecimals, isTradable } from './caches'
import { requestConfirm, type ConfirmDate } from './confirmStore'

const MSG = {
  overPerBuy: `Over your $${SPEND_LIMITS.maxPerBuyUsd} per-buy limit`,
  overDaily: 'Daily limit reached, change it in Settings',
  notTradable: 'Not tradable yet',
  noBalance: 'Not enough SOL for this buy',
  nothingToSell: 'Nothing to sell',
  unavailable: 'Swaps are unavailable right now, try again shortly',
  invalid: "Couldn't build this swap",
  wallet: 'Wallet unavailable',
  txFailed: 'Transaction failed, try again',
  priceMoved: 'Price moved, try again',
  sold: copy.toasts.sold,
  notSaved: "Bought, but couldn't save this match",
  outOfSwipes: copy.toasts.outOfSwipes,
} as const

const BLOCKHASH_EXPIRED = /blockhash not found|block height exceeded|expired/i
/** "Wallet unavailable" plus the wallet's or network's own reason, trimmed, so a failed buy can be diagnosed. */
function walletToast(reason: string): string {
  const r = reason.replace(/\s+/g, ' ').trim().slice(0, 140)
  return r && r !== MSG.wallet ? `${MSG.wallet}: ${r}` : MSG.wallet
}

/** A rebuilt quote within this fraction of the confirmed USD amount goes straight back to the wallet. */
const REQUOTE_TOLERANCE = 0.02

type Side = 'buy' | 'sell'
type Request = { mint: string; side: 'buy'; usd: number } | { mint: string; side: 'sell'; percent: number }

/** A confirmed swap: its signature, the quote that was signed and the UI amount bought (buys). */
interface Executed {
  signature: string
  build: SwapBuild
  outAmount: string | null
  outExact: string | null
}
/** null = stopped (cancelled, rejected, failed, already toasted); 'change' = back to the tier sheet. */
type ExecResult = Executed | 'change' | null

/** Something to date on the profile ("Another date") or the deck. */
export interface DateTarget {
  mint: string
  symbol: string
  imageUrl: string | null
  priceUsd?: number | null
  deck?: TokenCard['deck']
}

class Stop extends Error {}
class Change extends Error {}

function buildErrorMessage(e: unknown, side: Side): string {
  if (e instanceof ApiError) {
    switch (e.code) {
      case 'over_per_buy':
        return MSG.overPerBuy
      case 'over_daily_cap':
        return MSG.overDaily
      case 'no_route':
        return MSG.notTradable
      case 'no_balance':
        return side === 'sell' ? MSG.nothingToSell : MSG.noBalance
      case 'invalid_request':
        return MSG.invalid
      default:
        return MSG.unavailable
    }
  }
  return MSG.unavailable
}

/** Sells: the Worker's usd is the quoted proceeds, so compare it. */
const usdWithinTolerance = (a: number, b: number) => a > 0 && Math.abs(b - a) / a <= REQUOTE_TOLERANCE

/** Buys: the Worker echoes the requested usd, so compare what you get: tokens out and price impact. */
function buyQuoteStillGood(prev: SwapBuild, next: SwapBuild): boolean {
  try {
    const p = BigInt(prev.outAmount)
    const n = BigInt(next.outAmount)
    return p > 0n && n * 100n >= p * 98n && next.priceImpactPct <= prev.priceImpactPct + 1
  } catch {
    return false
  }
}

export function useSwap() {
  const wallet = useSeekerWallet()

  /** Build -> confirm -> sign (one rebuild on an expired blockhash) -> verify. Returns the signature or null. */
  const execute = useCallback(
    async (req: Request, symbol: string, date?: ConfirmDate): Promise<ExecResult> => {
      const side = req.side
      const percent = req.side === 'sell' ? req.percent : undefined
      const slippageBps = useStore.getState().me?.spend.slippageBps ?? DEFAULT_SPEND.slippageBps

      const build = async (): Promise<SwapBuild> => {
        // Only shows when this mint is the deck's tracked swipe (never for a profile sell).
        setSwipeStep(req.mint, 'quote')
        try {
          return await api.swapBuild(req)
        } catch (e) {
          toast(buildErrorMessage(e, side), 'error')
          // A date over a cap: back to the tiers (with fresh limits) to pick a smaller one.
          if (date && e instanceof ApiError && (e.code === 'over_daily_cap' || e.code === 'over_per_buy')) {
            await refreshMe()
            throw new Change()
          }
          throw new Stop()
        }
      }
      let outAmount: string | null = null
      let outExact: string | null = null
      const confirm = async (b: SwapBuild): Promise<boolean> => {
        const decimals = side === 'buy' ? await getMintDecimals(req.mint) : null
        outExact = decimals === null ? null : formatUnits(b.outAmount, decimals)
        outAmount = outExact === null ? null : displayAmount(outExact)
        // The confirm sheet covers the held card: hide the checklist until the wallet prompt.
        if (date) setSwipeStep(req.mint, 'choosing')
        const r = await requestConfirm({
          side,
          percent,
          date,
          quote: {
            usd: b.usd,
            outAmount,
            symbol,
            priceImpactPct: Math.round(b.priceImpactPct * 100) / 100,
            slippageBps,
          },
        })
        if (r === 'change') throw new Change()
        return r === true
      }
      const send = (b: SwapBuild) => {
        setSwipeStep(req.mint, 'awaiting_signature')
        return sendPrebuiltOnNetwork(wallet, 'mainnet', new Uint8Array(getBase64Encoder().encode(b.swapTransaction)))
      }

      try {
        let quote = await build()
        if (!(await confirm(quote))) return null

        let signature: string
        try {
          signature = await send(quote)
        } catch (e) {
          if (e instanceof WalletRejectedError) return null
          const message = e instanceof Error ? e.message : String(e)
          if (!BLOCKHASH_EXPIRED.test(message)) {
            toast(walletToast(message), 'error')
            return null
          }
          // Expired blockhash: rebuild exactly once.
          const next = await build()
          const unchanged = side === 'buy' ? buyQuoteStillGood(quote, next) : usdWithinTolerance(quote.usd, next.usd)
          if (!unchanged && !(await confirm(next))) return null
          quote = next
          try {
            signature = await send(quote)
          } catch (e2) {
            if (e2 instanceof WalletRejectedError) return null
            toast(MSG.priceMoved, 'error')
            return null
          }
        }

        setSwipeStep(req.mint, 'confirming')
        if ((await waitForConfirmation(connectionFor('mainnet'), signature)) === 'failed') {
          toast(MSG.txFailed, 'error')
          return null
        }
        return { signature, build: quote, outAmount, outExact }
      } catch (e) {
        if (e instanceof Change) return 'change'
        if (e instanceof Stop) return null
        toast(walletToast(e instanceof Error ? e.message : String(e)), 'error')
        return null
      }
    },
    [wallet],
  )

  /** Mint of this instance's in-flight buy, so unmounting clears only our own progress overlay. */
  const tracked = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (tracked.current) useSwipeProgress.getState().clear(tracked.current)
    },
    [],
  )

  /**
   * The Real date loop: "How serious are you?" -> confirm sheet (Change amount goes back) -> wallet -> record with
   * the tier. Returns the confirmed date, or null when the user passed / it stopped.
   */
  const dateLoop = useCallback(
    async (target: DateTarget, kind: SwipeKind): Promise<{ executed: Executed; choice: DateChoice } | null> => {
      let initial: DateChoice | null = null
      for (;;) {
        setSwipeStep(target.mint, 'choosing')
        const choice = await requestDate({
          mint: target.mint,
          symbol: target.symbol,
          imageUrl: target.imageUrl,
          network: 'mainnet',
          kind,
          initial,
        })
        if (!choice) return null
        setSwipeTier(target.mint, choice.tier)
        if (!(choice.usd > 0) || choice.usd > SPEND_LIMITS.maxPerBuyUsd) {
          toast(MSG.overPerBuy, 'error')
          initial = choice
          continue
        }
        const r = await execute({ mint: target.mint, side: 'buy', usd: choice.usd }, target.symbol, {
          tier: choice.tier,
          imageUrl: target.imageUrl,
        })
        if (r === 'change') {
          initial = choice
          continue
        }
        return r ? { executed: r, choice } : null
      }
    },
    [execute],
  )

  /** Records a confirmed Real date and refreshes what depends on it. */
  const recordDate = useCallback(
    async (account: string, target: DateTarget, kind: SwipeKind, choice: DateChoice, executed: Executed) => {
      const deck = target.deck ?? useStore.getState().activeDeck
      useStore.getState().addSpentToday(account, executed.build.usd)
      const res = await recordSwipeDetailed(
        {
          signature: executed.signature,
          network: 'mainnet',
          mint: target.mint,
          deck,
          kind,
          side: 'buy',
          tier: choice.tier,
          // The chosen date amount: the profile's cost basis (the SOL spent, rent included, stays the cap's measure).
          usdAmount: choice.usd,
        },
        account,
      )
      if (res.outcome === 'allowance_exceeded') toast(MSG.outOfSwipes, 'error')
      else if (res.outcome === 'dropped') toast(MSG.notSaved, 'error')
      await refreshMe()
      return { ...res, deck }
    },
    [],
  )

  const buyOnce = useCallback(
    async (card: TokenCard, kind: SwipeKind): Promise<'advance' | 'return'> => {
      const account = wallet.account?.address ?? useStore.getState().wallet
      if (!account) {
        toast(MSG.wallet, 'error')
        return 'return'
      }
      if (!(await checkAllowance())) return 'return'
      if (!(await isTradable(card.mint))) {
        toast(MSG.notTradable, 'info')
        return 'return'
      }
      const dated = await dateLoop(card, kind)
      if (!dated) return 'return'
      const { executed, choice } = dated
      const { outcome, match, deck } = await recordDate(account, card, kind, choice, executed)
      if (outcome !== 'dropped' && outcome !== 'allowance_exceeded') {
        const qty = executed.outExact === null ? null : Number(executed.outExact)
        const rowEntry = match && match.entryPriceUsd > 0 ? match.entryPriceUsd : null
        const entry = rowEntry ?? (qty !== null && qty > 0 ? executed.build.usd / qty : (card.priceUsd ?? null))
        celebrateMatch(card, {
          signature: executed.signature,
          network: 'mainnet',
          kind,
          deck,
          row: match,
          queued: outcome === 'queued',
          date: {
            tier: choice.tier,
            position: { investedUsd: executed.build.usd, holding: executed.outAmount, entryPriceUsd: entry },
          },
        })
        if (outcome === 'recorded') void useMatches.getState().load('mainnet')
      }
      return 'advance'
    },
    [wallet, dateLoop, recordDate],
  )

  /** Profile "Another date" (Real): tier sheet, confirm, wallet, recorded as another buy with its tier. */
  const anotherDate = useCallback(
    async (target: DateTarget): Promise<boolean> => {
      const account = wallet.account?.address ?? useStore.getState().wallet
      if (!account) {
        toast(MSG.wallet, 'error')
        return false
      }
      const dated = await dateLoop(target, 'like')
      if (!dated) return false
      const { outcome } = await recordDate(account, target, 'like', dated.choice, dated.executed)
      await useMatches.getState().load('mainnet')
      if (outcome !== 'dropped' && outcome !== 'allowance_exceeded')
        toast(copy.dating.anotherDateDone(target.symbol), 'success')
      return true
    },
    [wallet, dateLoop, recordDate],
  )

  const buy = useCallback(
    async (card: TokenCard, kind: SwipeKind): Promise<'advance' | 'return'> => {
      tracked.current = card.mint
      try {
        return await trackSwipe(card.mint, () => buyOnce(card, kind))
      } finally {
        if (tracked.current === card.mint) tracked.current = null
      }
    },
    [buyOnce],
  )

  const sell = useCallback(
    async (mint: string, percent: number, symbol?: string): Promise<boolean> => {
      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return false
      const account = wallet.account?.address ?? useStore.getState().wallet
      if (!account) {
        toast(MSG.wallet, 'error')
        return false
      }
      const r = await execute({ mint, side: 'sell', percent }, symbol ?? `${mint.slice(0, 4)}…`)
      if (!r || r === 'change') return false
      const signature = r.signature

      await recordSwipeResilient(
        {
          signature,
          network: 'mainnet',
          mint,
          deck: useStore.getState().activeDeck,
          kind: 'like',
          side: 'sell',
          percent,
        },
        account,
      )
      await refreshMe()
      // A full sell ends the Real match everywhere (profile, Matches tab, deck marks).
      if (percent === 100 && useMatches.getState().network !== 'devnet') useMatches.getState().remove(mint)
      toast(MSG.sold, 'success')
      // Keep the position numbers fresh after a partial sell too.
      if (useMatches.getState().network === 'mainnet') void useMatches.getState().load('mainnet')
      return true
    },
    [wallet, execute],
  )

  return { buy, sell, anotherDate }
}
