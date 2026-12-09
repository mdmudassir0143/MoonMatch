import { api, ApiError } from '../api'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { RETRY_DELAYS_MS } from '../deck/pendingSwipes'
import { useMatches } from '../matches/matchesStore'
import { sleep } from '../solana/sleep'
import { refreshBankroll } from './bankrollStore'
import { requestDate } from './dateSheetStore'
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

/**
 * Profile "Another date" (Practice): tier sheet, then POST add with a fresh request id for this tap. Matches and the
 * bankroll are refreshed afterwards either way. Resolves true when the date was added.
 */
export async function anotherPracticeDate(target: { mint: string; symbol: string; imageUrl: string | null }) {
  const choice = await requestDate({ ...target, network: 'devnet', kind: 'like' })
  if (!choice) return false
  try {
    await addPracticeDate(target.mint, choice, newRequestId())
    toast(copy.dating.anotherDateDone(target.symbol), 'success')
    return true
  } catch (e) {
    toast(practiceDateError(e), 'error')
    return false
  } finally {
    await useMatches.getState().load('devnet')
    refreshBankroll()
  }
}

/** Practice break up: closes the paper position at the live price; returns the credited dollars. Throws on failure. */
export async function practiceBreakUp(mint: string, symbol: string): Promise<number> {
  const res = await api.unmatch(mint, 'devnet')
  const credited = typeof res.creditedUsd === 'number' ? res.creditedUsd : 0
  useMatches.getState().remove(mint)
  // Reload the matches so the new ex shows under Exes at once (the store keeps them).
  void useMatches.getState().load('devnet')
  refreshBankroll()
  toast(credited > 0 ? copy.dating.brokeUpCredited(symbol, credited) : copy.brokeUp(symbol), 'success')
  return credited
}
