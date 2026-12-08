import { createSolanaRpc } from '@solana/kit'
import type { Network } from '@moonmatch/shared'

export const RPC_URLS: Record<Network, string> = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
}

const cache = new Map<Network, ReturnType<typeof createSolanaRpc>>()

/** JSON-RPC client for the given Moonmatch network (the template uses @solana/kit, not web3.js). */
export function connectionFor(network: Network) {
  let rpc = cache.get(network)
  if (!rpc) {
    rpc = createSolanaRpc(RPC_URLS[network])
    cache.set(network, rpc)
  }
  return rpc
}

export type Connection = ReturnType<typeof connectionFor>
