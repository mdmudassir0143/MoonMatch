import type { Connection } from './rpc'
import { sleep } from './sleep'

/** The Worker needs a confirmed tx with a blockTime. 'timeout' is not fatal: the record retries/queues. */
export async function waitForConfirmation(
  rpc: Connection,
  signature: string,
): Promise<'confirmed' | 'failed' | 'timeout'> {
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
