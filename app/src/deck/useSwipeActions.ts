import { FAUCET, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { address } from '@solana/kit'
import { useCallback } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError } from '../api'
import { toast } from '../components/Toast'
import { buildLikeTx, fetchLikeState } from '../solana/likeTx'
import { connectionFor, type Connection } from '../solana/rpc'
import { sendOnNetwork } from '../solana/sendTx'
import { sleep } from '../solana/sleep'
import { useStore } from '../state/store'
import { mainnetBuy } from '../swap/mainnetBuy'
import { useMatchOverlay } from './matchOverlayStore'
import { enqueuePendingSwipe, isAlreadyRecorded, isTransient, refreshMe, RETRY_DELAYS_MS } from './pendingSwipes'
import { WalletRejectedError, withWallet } from '../wallet/sign'

const LAMPORTS_PER_SOL = 1_000_000_000
const FAUCET_MIN = BigInt(Math.round(FAUCET.minBalanceSol * LAMPORTS_PER_SOL))
/** Below this the user cannot even pay fees / rent for the like. */
const FEE_MIN = BigInt(0.003 * LAMPORTS_PER_SOL)

const MSG = {
  outOfSwipes: "You're out of right swipes today 💔",
  alreadyMatched: 'Already matched 💘',
  faucet: "Couldn't top up practice SOL, try again shortly",
  wallet: 'Wallet unavailable',
  txFailed: 'Transaction failed, try again',
  badMint: "This token can't be liked",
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

/** The Worker needs a confirmed tx with a blockTime. 'timeout' is not fatal: the record retries/queues. */
async function waitForConfirmation(rpc: Connection, signature: string): Promise<'confirmed' | 'failed' | 'timeout'> {
  for (let i = 0; i < 15; i++) {
    try {
      const { value } = await rpc.getSignatureStatuses([signature as never]).send()
      const s = value[0]
      if (s?.err) return 'failed'
      if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return 'confirmed'
    } catch {
      // keep polling
    }
    await sleep(1000)
  }
  return 'timeout'
}

const ALREADY_MATCHED = /already in use|custom program error: 0x0\b/i

export function useSwipeActions() {
  const wallet = useSeekerWallet()

  const onSwipe = useCallback(
    async (card: TokenCard, dir: 'left' | 'right' | 'up'): Promise<'advance' | 'return'> => {
      if (dir === 'left') return 'advance'
      const kind: SwipeKind = dir === 'up' ? 'super' : 'like'
      const { network, activeDeck } = useStore.getState()
      if (network === 'mainnet') return mainnetBuy(card, kind)

      // 1. allowance
      let me = useStore.getState().me
      if (!me) {
        try {
          me = await api.me()
          useStore.getState().setMe(me)
        } catch {
          toast("Couldn't reach Moonmatch. Check your connection.", 'error')
          return 'return'
        }
      }
      if (me.dailyAllowance - me.rightSwipesUsedToday <= 0) {
        toast(MSG.outOfSwipes, 'error')
        return 'return'
      }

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
        // 2. practice SOL
        let balance = BigInt((await rpc.getBalance(account).send()).value)
        if (balance < FAUCET_MIN) {
          let sent = false
          try {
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

        // 3. already matched?
        const state = await fetchLikeState(rpc, account, mint)
        const upgrade = state.like !== null && state.like.kind === 0 && kind === 'super'
        if (state.like && !upgrade) {
          toast(MSG.alreadyMatched, 'info')
          return 'advance'
        }

        // 4. sign + send
        const instructions = await buildLikeTx({
          wallet: account,
          mint,
          kind,
          profileExists: state.profileExists,
          upgrade,
        })
        let signature: string
        try {
          signature = await withWallet(wallet, 'devnet', (client) =>
            sendOnNetwork(client, 'devnet', account, instructions),
          )
        } catch (e) {
          if (e instanceof WalletRejectedError) return 'return'
          if (!upgrade && ALREADY_MATCHED.test(e instanceof Error ? e.message : String(e))) {
            toast(MSG.alreadyMatched, 'info')
            return 'advance'
          }
          toast(MSG.wallet, 'error')
          return 'return'
        }

        // 5. record, resiliently
        if ((await waitForConfirmation(rpc, signature)) === 'failed') {
          toast(MSG.txFailed, 'error')
          return 'return'
        }
        const body = { signature, network: 'devnet' as const, mint: card.mint, deck: card.deck ?? activeDeck, kind }
        for (let attempt = 0; ; attempt++) {
          try {
            await api.recordSwipe(body)
            break
          } catch (e) {
            if (isAlreadyRecorded(e)) break
            if (e instanceof ApiError && e.status === 429) {
              toast(MSG.outOfSwipes, 'error')
              await refreshMe()
              return 'advance'
            }
            if (!isTransient(e)) break
            if (attempt >= RETRY_DELAYS_MS.length) {
              await enqueuePendingSwipe({ ...body, createdAt: Date.now(), wallet: account })
              break
            }
            await sleep(RETRY_DELAYS_MS[attempt])
          }
        }
        await refreshMe()
        useMatchOverlay.getState().show({ symbol: card.symbol, imageUrl: card.imageUrl, signature, network: 'devnet' })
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
    },
    [wallet],
  )

  return { onSwipe }
}
