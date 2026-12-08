import type { Env } from '../env';

/** Right swipes (likes/buys, not sells) recorded since 00:00 UTC; block_time is unix seconds. */
export async function rightSwipesUsedToday(env: Env, wallet: string): Promise<number> {
  const startOfDaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
  const used = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM swipes WHERE wallet = ? AND block_time >= ? AND (usd_amount IS NULL OR usd_amount >= 0)',
  )
    .bind(wallet, startOfDaySec)
    .first<{ n: number }>();
  return used?.n ?? 0;
}
