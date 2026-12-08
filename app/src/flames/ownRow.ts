import type { LeaderRow } from '@moonmatch/shared'

export type OwnRowPin = { kind: 'ranked'; index: number } | { kind: 'local' }

/** Rows assumed on screen before the list reports what is actually visible. */
export const INITIAL_VISIBLE_ROWS = 8

/**
 * Whether to pin the user's own row under the Hall of Flames list:
 * - their ranked row when it sits below the last visible row,
 * - a local row (stats from their own matches) when they are not on the board at all,
 *   (including an empty board, so their "join" hint still shows),
 * - nothing when they are signed out or their row is on screen.
 */
export function ownRowPin(rows: LeaderRow[], wallet: string | null, lastVisibleIndex: number): OwnRowPin | null {
  if (!wallet) return null
  const index = rows.findIndex((r) => r.wallet === wallet)
  if (index < 0) return { kind: 'local' }
  return index > lastVisibleIndex ? { kind: 'ranked', index } : null
}
