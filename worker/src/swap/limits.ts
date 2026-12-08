import { DEFAULT_SPEND, SPEND_LIMITS, type SpendSettings } from '@moonmatch/shared';
import type { Env } from '../env';

export function checkBuyAllowed(
  s: SpendSettings,
  spentTodayUsd: number,
  usd: number,
): { ok: true } | { ok: false; error: 'over_per_buy' | 'over_daily_cap' } {
  if (usd > SPEND_LIMITS.maxPerBuyUsd) return { ok: false, error: 'over_per_buy' };
  if (spentTodayUsd + usd > s.dailyCapUsd) return { ok: false, error: 'over_daily_cap' };
  return { ok: true };
}

/** The user's stored spend settings; defaults when absent or corrupt. */
export async function loadSpend(env: Env, wallet: string): Promise<SpendSettings> {
  const row = await env.DB.prepare('SELECT spend_json FROM users WHERE wallet = ?')
    .bind(wallet)
    .first<{ spend_json: string | null }>();
  return parseSpend(row?.spend_json);
}

export function parseSpend(json: string | null | undefined): SpendSettings {
  if (!json) return DEFAULT_SPEND;
  try {
    const v = JSON.parse(json) as SpendSettings;
    return v && typeof v === 'object' ? v : DEFAULT_SPEND;
  } catch {
    return DEFAULT_SPEND;
  }
}

/** Sum of today's (since 00:00 UTC) mainnet buys; sells are stored negative and ignored. */
export async function spentTodayUsd(env: Env, wallet: string): Promise<number> {
  const startOfDaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(usd_amount), 0) AS s FROM swipes WHERE wallet = ? AND network = 'mainnet' AND block_time >= ? AND usd_amount > 0",
  )
    .bind(wallet, startOfDaySec)
    .first<{ s: number }>();
  return row?.s ?? 0;
}
