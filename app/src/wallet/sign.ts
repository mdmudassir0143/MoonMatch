import type { Network } from '@moonmatch/shared'
import type { SeekerWalletContextValue } from '../../components/seeker-wallet-provider'
import { mapWalletError } from './auth'
import { getWalletBackend, type WalletSession } from './backend'
import { DEVNET_HINT_MESSAGE, WALLET_UNREACHABLE_MESSAGE, WalletRejectedError, WalletUnavailableError } from './errors'

export { WalletRejectedError, WalletUnavailableError }
/** The session `withWallet` hands its callback (Seeker Connect or MWA, same shape). */
export type SeekerClient = WalletSession

/**
 * Runs `fn` against a wallet session on `solana:devnet` / `solana:mainnet`. The backend reauthorizes with the
 * cached auth_token for that chain (no prompt) and only authorizes afresh when none exists.
 */
export async function withWallet<T>(
  wallet: Pick<SeekerWalletContextValue, 'identity'> & Partial<Pick<SeekerWalletContextValue, 'account'>>,
  network: Network,
  fn: (client: SeekerClient) => Promise<T>,
): Promise<T> {
  try {
    // The signed-in account: MWA refuses to sign with a different wallet (Seeker Connect ignores it).
    const cfg = { chain: `solana:${network}`, identity: wallet.identity, expectedAddress: wallet.account?.address }
    return await (await getWalletBackend(cfg)).session(cfg, fn)
  } catch (err) {
    const mapped = mapWalletError(err)
    // A wallet that only does mainnet refuses the devnet authorization outright; say how to fix it instead of a
    // generic failure. A plain user decline (cancel) is left as is.
    if (network === 'devnet' && isWrongNetwork(mapped)) throw new WalletUnavailableError(DEVNET_HINT_MESSAGE)
    throw mapped
  }
}

/** The wallet turned down the devnet chain itself (Phantom: "Incorrect mode"), not the user cancelling a prompt. */
function isWrongNetwork(err: Error): boolean {
  if (/mode|network|cluster|chain/i.test(err.message)) return true
  return err instanceof WalletUnavailableError && err.message.startsWith(WALLET_UNREACHABLE_MESSAGE)
}
