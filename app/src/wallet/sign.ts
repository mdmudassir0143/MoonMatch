import type { Network } from '@moonmatch/shared'
import type { SeekerWalletContextValue } from '../../components/seeker-wallet-provider'
import { mapWalletError } from './auth'
import { getWalletBackend, type WalletSession } from './backend'
import { WalletRejectedError, WalletUnavailableError } from './errors'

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
    throw mapWalletError(err)
  }
}
