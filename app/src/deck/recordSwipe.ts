import type { MatchRow } from '@moonmatch/shared'
import { api, ApiError, type SwipeBody, type SwipeResult } from '../api'
import { sleep } from '../solana/sleep'
import { enqueuePendingSwipe, isAlreadyRecorded, isTransient, RETRY_DELAYS_MS } from './pendingSwipes'

export type RecordOutcome = 'recorded' | 'queued' | 'allowance_exceeded' | 'dropped'

/** Like `recordSwipeResilient`, plus the Worker's match row (and, on devnet, the date's position) when it answered. */
export async function recordSwipeDetailed(
  body: SwipeBody,
  wallet: string,
): Promise<{ outcome: RecordOutcome; match: MatchRow | null; result?: SwipeResult }> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await api.recordSwipe(body)
      return { outcome: 'recorded', match: res?.match ?? null, result: res ?? undefined }
    } catch (e) {
      if (isAlreadyRecorded(e)) return { outcome: 'recorded', match: null }
      if (e instanceof ApiError && e.status === 429) return { outcome: 'allowance_exceeded', match: null }
      if (!isTransient(e)) return { outcome: 'dropped', match: null }
      if (attempt >= RETRY_DELAYS_MS.length) {
        await enqueuePendingSwipe({ ...body, createdAt: Date.now(), wallet })
        return { outcome: 'queued', match: null }
      }
      await sleep(RETRY_DELAYS_MS[attempt])
    }
  }
}

/**
 * Records a confirmed swipe with short retries; transient failures are persisted to the pending queue
 * (keyed to `wallet`) so the record survives restarts.
 */
export async function recordSwipeResilient(body: SwipeBody, wallet: string): Promise<RecordOutcome> {
  return (await recordSwipeDetailed(body, wallet)).outcome
}
