import { DEFAULT_SPEND, SPEND_LIMITS, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { getBase64Encoder } from '@solana/kit'
import { useCallback, useEffect, useRef } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError, type SwapBuild } from '../api'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { checkAllowance } from '../deck/allowance'
import { celebrateMatch } from '../deck/matchOverlayStore'
import { useMatches } from '../matches/matchesStore'
import { refreshMe } from '../deck/pendingSwipes'
import { recordSwipeDetailed, recordSwipeResilient } from '../deck/recordSwipe'
import { setSwipeStep, trackSwipe, useSwipeProgress } from '../deck/swipeProgress'
import { waitForConfirmation } from '../solana/confirmTx'
import { connectionFor } from '../solana/rpc'
import { sendPrebuiltOnNetwork } from '../solana/sendTx'
import { useStore } from '../state/store'
import { WalletRejectedError } from '../wallet/sign'
import { displayAmount, formatUnits, getMintDecimals, isTradable } from './caches'
import { requestConfirm } from './confirmStore'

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
/** A rebuilt quote within this fraction of the confirmed USD amount goes straight back to the wallet. */
const REQUOTE_TOLERANCE = 0.02

type Side = 'buy' | 'sell'
type Request = { mint: string; side: 'buy'; usd: number } | { mint: string; side: 'sell'; percent: number }

class Stop extends Error {}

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
    async (req: Request, symbol: string): Promise<string | null> => {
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
          throw new Stop()
        }
      }
      const confirm = async (b: SwapBuild): Promise<boolean> => {
        const decimals = side === 'buy' ? await getMintDecimals(req.mint) : null
        const exact = decimals === null ? null : formatUnits(b.outAmount, decimals)
        const outAmount = exact === null ? null : displayAmount(exact)
        return requestConfirm({
          side,
          percent,
          quote: {
            usd: b.usd,
            outAmount,
            symbol,
            priceImpactPct: Math.round(b.priceImpactPct * 100) / 100,
            slippageBps,
          },
        })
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
            toast(MSG.wallet, 'error')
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
        return signature
      } catch (e) {
        if (e instanceof Stop) return null
        toast(MSG.wallet, 'error')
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
      const { presetUsd, me, activeDeck } = useStore.getState()
      const mult = kind === 'super' ? (me?.spend.superMultiplier ?? DEFAULT_SPEND.superMultiplier) : 1
      const usd = Math.round(presetUsd * mult * 100) / 100
      if (!(usd > 0) || usd > SPEND_LIMITS.maxPerBuyUsd) {
        toast(MSG.overPerBuy, 'error')
        return 'return'
      }

      const signature = await execute({ mint: card.mint, side: 'buy', usd }, card.symbol)
      if (!signature) return 'return'

      const deck = card.deck ?? activeDeck
      const { outcome, match } = await recordSwipeDetailed(
        { signature, network: 'mainnet', mint: card.mint, deck, kind, side: 'buy' },
        account,
      )
      if (outcome === 'allowance_exceeded') toast(MSG.outOfSwipes, 'error')
      else if (outcome === 'dropped') toast(MSG.notSaved, 'error')
      await refreshMe()
      if (outcome !== 'dropped' && outcome !== 'allowance_exceeded') {
        celebrateMatch(card, { signature, network: 'mainnet', kind, deck, row: match, queued: outcome === 'queued' })
      }
      return 'advance'
    },
    [wallet, execute],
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
      const signature = await execute({ mint, side: 'sell', percent }, symbol ?? `${mint.slice(0, 4)}…`)
      if (!signature) return false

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
      return true
    },
    [wallet, execute],
  )

  return { buy, sell }
}
