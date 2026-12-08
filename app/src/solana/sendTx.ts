import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getTransactionDecoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'
import type { Network } from '@moonmatch/shared'
import type { SeekerClient } from '../wallet/sign'
import { withWallet } from '../wallet/sign'
import { connectionFor } from './rpc'

/**
 * Builds a v0 transaction with a blockhash from `network`'s RPC and signs/sends it with the wallet client
 * that `withWallet(..., network, ...)` configured for that chain. Independent of the provider's cluster.
 */
export async function sendOnNetwork(
  client: Pick<SeekerClient, 'signAndSendTransactions'>,
  network: Network,
  feePayer: Address,
  instructions: Instruction[],
): Promise<string> {
  const { value: blockhash } = await connectionFor(network).getLatestBlockhash().send()
  const tx = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    compileTransaction,
  )
  const payload = new Uint8Array(getTransactionEncoder().encode(tx))
  const [signature] = await client.signAndSendTransactions([payload])
  return getBase58Decoder().decode(signature)
}

/**
 * Signs and sends a transaction built elsewhere (the Worker's Jupiter swap). The bytes are validated as a
 * transaction but passed to the wallet untouched: Jupiter already set the fee payer and blockhash.
 * Signing is on `network`'s chain explicitly via `withWallet`.
 */
export async function sendPrebuiltOnNetwork(
  wallet: Parameters<typeof withWallet>[0],
  network: Network,
  txBytes: Uint8Array,
): Promise<string> {
  getTransactionDecoder().decode(txBytes) // throws if malformed
  const [signature] = await withWallet(wallet, network, (client) => client.signAndSendTransactions([txBytes]))
  return getBase58Decoder().decode(signature)
}
