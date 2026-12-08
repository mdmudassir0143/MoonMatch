import type { Connection } from '@solana/web3.js';
import type { Network } from '@moonmatch/shared';
import type { Env } from '../env';

/**
 * web3.js is imported lazily: it is CJS-heavy, so loading it only when real RPC is needed
 * keeps cold start light and lets tests run against injected fakes without loading it.
 */
export async function rpc(env: Env, network: Network): Promise<Connection> {
  const { Connection } = await import('@solana/web3.js');
  return new Connection(network === 'devnet' ? env.DEVNET_RPC_URL : env.MAINNET_RPC_URL, 'confirmed');
}
