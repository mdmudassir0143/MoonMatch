import type { Env } from '../env';

/**
 * Right swipes (likes and first-date buys, not sells) recorded since 00:00 UTC; block_time is unix seconds.
 * A Real buy into a position already held ("Another date", another_date = 1) is not a right swipe.
 */
export async function rightSwipesUsedToday(env: Env, wallet: string): Promise<number> {
  const startOfDaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
  const used = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM swipes WHERE wallet = ? AND block_time >= ? AND (usd_amount IS NULL OR usd_amount >= 0) AND another_date = 0',
  )
    .bind(wallet, startOfDaySec)
    .first<{ n: number }>();
  return used?.n ?? 0;
}
