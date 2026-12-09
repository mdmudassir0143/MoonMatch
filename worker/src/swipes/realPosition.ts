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

/** Real positions of a wallet by mint (every mainnet row, oldest first). */
export async function realPositions(env: Env, wallet: string): Promise<Map<string, { investedUsd: number | null; qty: number | null }>> {
  const { results } = await env.DB.prepare(
    `SELECT mint, usd_amount, date_usd, qty, sell_percent FROM swipes
     WHERE wallet = ? AND network = 'mainnet' ORDER BY COALESCE(block_time, 0), rowid`,
  )
    .bind(wallet)
    .all<RealRow & { mint: string }>();
  const byMint = new Map<string, RealRow[]>();
  for (const r of results) byMint.set(r.mint, [...(byMint.get(r.mint) ?? []), r]);
  const out = new Map<string, { investedUsd: number | null; qty: number | null }>();
  for (const [mint, rows] of byMint) out.set(mint, realPositionOf(rows));
  return out;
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
