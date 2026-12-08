import { FAUCET, type SwipeKind, type TokenCard } from '@moonmatch/shared'
import { address } from '@solana/kit'
import { useCallback } from 'react'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api, ApiError } from '../api'
import { toast } from '../components/Toast'
import { buildLikeTx, fetchLikeState } from '../solana/likeTx'
import { connectionFor, type Connection } from '../solana/rpc'
import { waitForConfirmation } from '../solana/confirmTx'
import { sendOnNetwork } from '../solana/sendTx'
import { sleep } from '../solana/sleep'
import { useStore } from '../state/store'
import { useSwap } from '../swap/useSwap'
import { useMatchOverlay } from './matchOverlayStore'
import { checkAllowance } from './allowance'
import { refreshMe } from './pendingSwipes'
import { recordSwipeResilient } from './recordSwipe'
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
  notSaved: "Liked on-chain, but couldn't save this match",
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

export function useSwipeActions() {
  const wallet = useSeekerWallet()
  const swap = useSwap()

  const onSwipe = useCallback(
    async (card: TokenCard, dir: 'left' | 'right' | 'up'): Promise<'advance' | 'return'> => {
      if (dir === 'left') return 'advance'
      const kind: SwipeKind = dir === 'up' ? 'super' : 'like'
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
        if (state.like && !upgrade) {
          toast(MSG.alreadyMatched, 'info')
          return 'advance'
        }

        // 2. allowance, only for new likes
        if (!upgrade && !(await checkAllowance())) return 'return'

        // 3. practice SOL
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
        const outcome = await recordSwipeResilient(body, account)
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
        // 'recorded' or 'queued' (the pending queue will record it later).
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
    [wallet, swap],
  )

  return { onSwipe }
}
