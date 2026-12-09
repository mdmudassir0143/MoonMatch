import type { Me } from '@moonmatch/shared'

/**
 * Real buys confirmed today (UTC), tracked on this install so the tier sheet can grey out tiers over the
 * remaining daily cap. The Worker stays authoritative (`over_daily_cap`); this is only the hint.
 */
export interface SpentToday {
  wallet: string
  /** UTC day, YYYY-MM-DD. */
  day: string
  usd: number
}

export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

export function spentTodayUsd(spent: SpentToday | null, wallet: string | null, now = Date.now()): number {
  if (!spent || !wallet || spent.wallet !== wallet || spent.day !== utcDay(now)) return 0
  return spent.usd
}

export function addSpent(spent: SpentToday | null, wallet: string, usd: number, now = Date.now()): SpentToday {
  const base = spentTodayUsd(spent, wallet, now)
  const add = Number.isFinite(usd) && usd > 0 ? usd : 0
  return { wallet, day: utcDay(now), usd: Math.round((base + add) * 100) / 100 }
}

/** What is left of today's cap; null until `me` (the cap) is known. */
export function dailyRemainingUsd(
  me: Pick<Me, 'spend' | 'spentTodayUsd'> | null,
  spent: SpentToday | null,
  wallet: string | null,
  now = Date.now(),
): number | null {
  if (!me) return null
  // The Worker's count (rent and fees included, all devices) wins over this install's when it is higher.
  const used = Math.max(me.spentTodayUsd ?? 0, spentTodayUsd(spent, wallet, now))
  return Math.round((me.spend.dailyCapUsd - used) * 100) / 100
}
