import type { ExRow, Tier } from '@moonmatch/shared';
import type { Env } from '../env';
import { NOT_SELL, notSoldOut, soldOutCte } from './soldOut';

/** One mainnet swipe row of a (wallet, mint), as the Real position needs it. */
export interface RealRow {
  /** Verified SOL spent in USD (buys, rent and fees included) or negative proceeds (sells). */
  usd_amount: number | null;
  /** The dollars the user chose for the date (buys recorded with an amount). */
  date_usd: number | null;
  /** Tokens received by the buy (UI units); null when it was not recorded. */
  qty: number | null;
  sell_percent: number | null;
}

/**
 * The open Real position from a mint's rows in chronological order:
 * - a 100% sell resets it (only buys since the last full sell count);
 * - a partial sell scales invested and holding down by its percent;
 * - a buy adds the chosen amount (older rows without one: the SOL spent) and the tokens it received.
 * Holding is null (unknown, never guessed) when any counted buy did not record its tokens. Sells recorded before
 * sell_percent existed are skipped (unknown size).
 */
export function realPositionOf(rows: RealRow[]): { investedUsd: number | null; qty: number | null } {
  let invested = 0;
  let qty = 0;
  let qtyKnown = true;
  let any = false;
  for (const r of rows) {
    if (r.usd_amount !== null && r.usd_amount < 0) {
      const p = r.sell_percent;
      if (p === null || !(p > 0)) continue;
      if (p >= 100) {
        invested = 0;
        qty = 0;
        qtyKnown = true;
        any = false;
      } else {
        invested *= 1 - p / 100;
        qty *= 1 - p / 100;
      }
      continue;
    }
    const usd = r.date_usd ?? r.usd_amount ?? 0;
    if (!(usd > 0)) continue;
    any = true;
    invested += usd;
    if (r.qty !== null && r.qty > 0) qty += r.qty;
    else qtyKnown = false;
  }
  if (!any || !(invested > 0)) return { investedUsd: null, qty: null };
  return { investedUsd: Math.round(invested * 100) / 100, qty: qtyKnown ? qty : null };
}

/** A mainnet row with what the exes need besides the position fields. */
export interface RealHistoryRow extends RealRow {
  mint: string;
  block_time: number | null;
  symbol: string | null;
  image_url: string | null;
  tier: Tier | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The closed (fully sold) periods of one mint's rows in chronological order, newest first. A period is every row
 * after the previous 100% sell up to and including the next one (the same rule as `soldOutCte`). Realized P&L =
 * the proceeds of every sell in the period minus the dollars chosen for its buys (older buys: the SOL spent).
 * It is null when a counted buy recorded no amount. A period without any buy row is skipped.
 */
export function realExesOf(rows: RealHistoryRow[]): ExRow[] {
  const out: ExRow[] = [];
  let invested = 0;
  let investedKnown = true;
  let proceeds = 0;
  let buys = 0;
  let tier: Tier | null = null;
  let symbol: string | null = null;
  let image: string | null = null;
  for (const r of rows) {
    if (r.symbol) symbol = r.symbol;
    if (r.image_url) image = r.image_url;
    if (r.usd_amount !== null && r.usd_amount < 0) {
      proceeds += -r.usd_amount;
      if (r.sell_percent === null || r.sell_percent < 100) continue;
      if (buys > 0) {
        const inv = investedKnown && invested > 0 ? r2(invested) : null;
        const pnl = inv === null ? null : r2(proceeds - inv);
        out.push({
          mint: r.mint,
          symbol: symbol ?? r.mint.slice(0, 4),
          imageUrl: image,
          tier,
          investedUsd: inv,
          realizedPnlUsd: pnl,
          realizedPnlPct: inv === null || pnl === null ? null : r2((pnl / inv) * 100),
          closedAt: new Date((r.block_time ?? 0) * 1000).toISOString(),
          reason: 'sold',
        });
      }
      invested = 0;
      investedKnown = true;
      proceeds = 0;
      buys = 0;
      tier = null;
      continue;
    }
    buys++;
    if (r.tier) tier = r.tier;
    const usd = r.date_usd ?? r.usd_amount;
    if (usd !== null && usd > 0) invested += usd;
    else investedKnown = false;
  }
  return out.reverse();
}

/** Every mainnet row of a wallet by mint, oldest first (one query). */
async function realRowsByMint(env: Env, wallet: string): Promise<Map<string, RealHistoryRow[]>> {
  const { results } = await env.DB.prepare(
    `SELECT mint, usd_amount, date_usd, qty, sell_percent, block_time, symbol, image_url, tier FROM swipes
     WHERE wallet = ? AND network = 'mainnet' ORDER BY COALESCE(block_time, 0), rowid`,
  )
    .bind(wallet)
    .all<RealHistoryRow>();
  const byMint = new Map<string, RealHistoryRow[]>();
  for (const r of results) {
    const list = byMint.get(r.mint);
    if (list) list.push(r);
    else byMint.set(r.mint, [r]);
  }
  return byMint;
}

/** Real positions of a wallet by mint (every mainnet row, oldest first). */
export async function realPositions(env: Env, wallet: string): Promise<Map<string, { investedUsd: number | null; qty: number | null }>> {
  return (await realHistory(env, wallet)).positions;
}

/** Real positions by mint and the closed periods (exes, newest first, at most `maxExes`) from one query. */
export async function realHistory(
  env: Env,
  wallet: string,
  maxExes = 30,
): Promise<{ positions: Map<string, { investedUsd: number | null; qty: number | null }>; exes: ExRow[] }> {
  const positions = new Map<string, { investedUsd: number | null; qty: number | null }>();
  const exes: ExRow[] = [];
  for (const [mint, rows] of await realRowsByMint(env, wallet)) {
    positions.set(mint, realPositionOf(rows));
    exes.push(...realExesOf(rows));
  }
  exes.sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt));
  return { positions, exes: exes.slice(0, maxExes) };
}

/** The wallet already holds a visible, not sold-out Real position in this mint (a buy now is "Another date"). */
export async function holdsRealPosition(env: Env, wallet: string, mint: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `WITH ${soldOutCte({ byWallet: true })}
     SELECT 1 AS x FROM swipes s
     WHERE s.wallet = ? AND s.mint = ? AND s.network = 'mainnet' AND s.hidden = 0 AND ${NOT_SELL} AND ${notSoldOut('s')}
     LIMIT 1`,
  )
    .bind(wallet, wallet, mint)
    .first<{ x: number }>();
  return !!row;
}
