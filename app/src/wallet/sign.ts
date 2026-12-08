import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native'
import type { Network } from '@moonmatch/shared'
import type { SeekerWalletContextValue } from '../../components/seeker-wallet-provider'
import { mapWalletError } from './auth'
import { WalletRejectedError, WalletUnavailableError } from './errors'

export { WalletRejectedError, WalletUnavailableError }
export type SeekerClient = typeof SeekerConnect

/**
 * Runs `fn` against a wallet session on `solana:devnet` / `solana:mainnet`. `connect()` reauthorizes with the
 * cached auth_token (no prompt) and only authorizes afresh when none exists for that chain.
 */
export async function withWallet<T>(
  wallet: Pick<SeekerWalletContextValue, 'identity'>,
  network: Network,
  fn: (client: SeekerClient) => Promise<T>,
): Promise<T> {
  try {
    await SeekerConnect.configure({ chain: `solana:${network}`, identity: wallet.identity })
    await SeekerConnect.connect()
    return await fn(SeekerConnect)
  } catch (err) {
    throw mapWalletError(err)
  }
}
