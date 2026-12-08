import { DEFAULT_SPEND, SPEND_LIMITS, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { getBase64Encoder } from '@solana/kit'
import { useCallback } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError, type SwapBuild } from '../api'
import { toast } from '../components/Toast'
import { useMatchOverlay } from '../deck/matchOverlayStore'
import { refreshMe } from '../deck/pendingSwipes'
import { recordSwipeResilient } from '../deck/recordSwipe'
import { waitForConfirmation } from '../solana/confirmTx'
import { connectionFor } from '../solana/rpc'
import { sendPrebuiltOnNetwork } from '../solana/sendTx'
import { useStore } from '../state/store'
import { WalletRejectedError } from '../wallet/sign'
import { formatUnits, getMintDecimals, isTradable } from './caches'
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
  sold: 'Sold ✅',
  outOfSwipes: "You're out of right swipes today 💔",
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

const withinTolerance = (a: number, b: number) => a > 0 && Math.abs(b - a) / a <= REQUOTE_TOLERANCE

export function useSwap() {
  const wallet = useSeekerWallet()

  /** Build -> confirm -> sign (one rebuild on an expired blockhash) -> verify. Returns the signature or null. */
  const execute = useCallback(
    async (req: Request, symbol: string): Promise<string | null> => {
      const side = req.side
      const percent = req.side === 'sell' ? req.percent : undefined
      const slippageBps = useStore.getState().me?.spend.slippageBps ?? DEFAULT_SPEND.slippageBps

      const build = async (): Promise<SwapBuild> => {
        try {
          return await api.swapBuild(req)
        } catch (e) {
          toast(buildErrorMessage(e, side), 'error')
          throw new Stop()
        }
      }
      const confirm = async (b: SwapBuild): Promise<boolean> => {
        const decimals = side === 'buy' ? await getMintDecimals(req.mint) : null
        const outAmount = decimals === null ? null : formatUnits(b.outAmount, decimals)
        return requestConfirm({
          side,
          percent,
          quote: { usd: b.usd, outAmount, symbol, priceImpactPct: b.priceImpactPct, slippageBps },
        })
      }
      const send = (b: SwapBuild) =>
        sendPrebuiltOnNetwork(wallet, 'mainnet', new Uint8Array(getBase64Encoder().encode(b.swapTransaction)))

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
          if (!withinTolerance(quote.usd, next.usd) && !(await confirm(next))) return null
          quote = next
          try {
            signature = await send(quote)
          } catch (e2) {
            if (e2 instanceof WalletRejectedError) return null
            toast(MSG.priceMoved, 'error')
            return null
          }
        }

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

  const buy = useCallback(
    async (card: TokenCard, kind: SwipeKind): Promise<'advance' | 'return'> => {
      const account = wallet.account?.address ?? useStore.getState().wallet
      if (!account) {
        toast(MSG.wallet, 'error')
        return 'return'
      }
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

      const outcome = await recordSwipeResilient(
        { signature, network: 'mainnet', mint: card.mint, deck: card.deck ?? activeDeck, kind, side: 'buy' },
        account,
      )
      if (outcome === 'allowance_exceeded') toast(MSG.outOfSwipes, 'error')
      await refreshMe()
      useMatchOverlay.getState().show({ symbol: card.symbol, imageUrl: card.imageUrl, signature, network: 'mainnet' })
      return 'advance'
    },
    [wallet, execute],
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
        { signature, network: 'mainnet', mint, deck: useStore.getState().activeDeck, kind: 'like', side: 'sell' },
        account,
      )
      await refreshMe()
      toast(MSG.sold, 'success')
      return true
    },
    [wallet, execute],
  )

  return { buy, sell }
}
