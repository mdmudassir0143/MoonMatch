import type { ExRow } from '@moonmatch/shared'
import { realPosition } from '../dates/position'
import type { MatchEntry } from './matchesStore'

/**
 * Commit P&L from Moonmatch's own dates only (not the whole wallet): unrealized = open dates' value minus what was
 * put on them, realized = what exes made or lost. Dates with unknown numbers are left out, never guessed; a side
 * with nothing known is null.
 */
export function moonmatchPnl(
  items: MatchEntry[],
  exes: ExRow[],
): { unrealized: number | null; realized: number | null } {
  const open = items.map((i) => realPosition(i, null)?.pnlUsd).filter((n): n is number => typeof n === 'number')
  const closed = exes.map((x) => x.realizedPnlUsd).filter((n): n is number => typeof n === 'number')
  const total = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) : null)
  return { unrealized: total(open), realized: total(closed) }
}
