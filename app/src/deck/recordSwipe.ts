import { api, ApiError, type SwipeBody } from '../api'
import { sleep } from '../solana/sleep'
import { enqueuePendingSwipe, isAlreadyRecorded, isTransient, RETRY_DELAYS_MS } from './pendingSwipes'

export type RecordOutcome = 'recorded' | 'queued' | 'allowance_exceeded' | 'dropped'

/**
 * Records a confirmed swipe with short retries; transient failures are persisted to the pending queue
 * (keyed to `wallet`) so the record survives restarts.
 */
export async function recordSwipeResilient(body: SwipeBody, wallet: string): Promise<RecordOutcome> {
  for (let attempt = 0; ; attempt++) {
    try {
      await api.recordSwipe(body)
      return 'recorded'
    } catch (e) {
      if (isAlreadyRecorded(e)) return 'recorded'
      if (e instanceof ApiError && e.status === 429) return 'allowance_exceeded'
      if (!isTransient(e)) return 'dropped'
      if (attempt >= RETRY_DELAYS_MS.length) {
        await enqueuePendingSwipe({ ...body, createdAt: Date.now(), wallet })
        return 'queued'
      }
      await sleep(RETRY_DELAYS_MS[attempt])
    }
  }
}
