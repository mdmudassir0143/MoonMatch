import type { TokenCard } from '@moonmatch/shared'
import { isVerified } from '../deck/cardFacts'
import { copy } from '../copy'

const HOUR_MS = 3_600_000

/** Whole hours until the picks refresh (rounded up, at least 1). */
export function refreshesInHours(refreshesAt: number, now = Date.now()): number {
  return Math.max(1, Math.ceil((refreshesAt - now) / HOUR_MS))
}

/** The one line under a Top Pick: "Verified" when it earns the seal, else its whole GT score ("GT 68"), else "n/a". */
export function pickLine(card: TokenCard): string {
  if (isVerified(card)) return 'Verified'
  return card.gtScore === null ? 'n/a' : `GT ${Math.round(card.gtScore)}`
}

export const admirersToday = copy.picks.admirersToday
