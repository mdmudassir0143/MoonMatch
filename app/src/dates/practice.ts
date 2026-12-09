import { api, ApiError } from '../api'
import { copy } from '../copy'
import { RETRY_DELAYS_MS } from '../deck/pendingSwipes'
import { sleep } from '../solana/sleep'
import type { DateChoice } from './tiers'

/** 32 hex characters (the Worker accepts 8-64 of [A-Za-z0-9_-]). */
export function newRequestId(): string {
  const bytes = new Uint8Array(16)
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto
  if (c?.getRandomValues) c.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Nothing was applied: safe to send the same request again. */
export const isRetryable = (e: unknown) => !(e instanceof ApiError) || e.status >= 500 || e.status === 409

/**
 * Practice "Another date": POST /practice/positions/:mint/add. One `requestId` per attempt (per tap), reused on
 * each automatic retry, so a request that landed but whose answer was lost is never applied twice.
 */
export async function addPracticeDate(
  mint: string,
  choice: DateChoice,
  requestId: string = newRequestId(),
  delays: readonly number[] = RETRY_DELAYS_MS,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api.addPracticeDate(mint, { usdAmount: choice.usd, tier: choice.tier, requestId })
    } catch (e) {
      if (!isRetryable(e) || attempt >= delays.length) throw e
      await sleep(delays[attempt])
    }
  }
}

/** Toast for a failed Practice date (another date, re-date). */
export function practiceDateError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'insufficient_bankroll') return copy.dating.notEnough
    if (e.code === 'price_unavailable') return copy.dating.priceUnavailable
    if (e.code === 'not_matched') return copy.dating.notMatched
  }
  return copy.dating.anotherDateFailed
}
