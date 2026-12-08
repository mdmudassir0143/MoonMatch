/** A sell row: Real sells store negative proceeds in usd_amount. */
export const IS_SELL = "usd_amount < 0";
/** Anything that is not a sell (likes, Crushes, buys). */
export const NOT_SELL = "(usd_amount IS NULL OR usd_amount >= 0)";

/**
 * CTE `sold_out(wallet, mint)`: mainnet positions the user fully exited. The latest sell row has
 * sell_percent = 100 and is no older than the latest non-sell row, so a later re-buy brings the
 * position back. Sell rows recorded before sell_percent existed (NULL) never count as sold out.
 * With `byWallet`, the CTE takes one bound parameter (the wallet) so it only scans that wallet's rows.
 */
export function soldOutCte(opts: { byWallet?: boolean } = {}): string {
  const scope = opts.byWallet ? "AND wallet = ?" : "";
  return `
  sold_out AS (
    SELECT ls.wallet, ls.mint
    FROM (
      SELECT wallet, mint, sell_percent, COALESCE(block_time, 0) AS t,
        ROW_NUMBER() OVER (PARTITION BY wallet, mint ORDER BY COALESCE(block_time, 0) DESC, rowid DESC) AS rn
      FROM swipes
      WHERE network = 'mainnet' AND ${IS_SELL} ${scope}
    ) ls
    WHERE ls.rn = 1
      AND ls.sell_percent = 100
      AND ls.t >= COALESCE(
        (SELECT MAX(COALESCE(b.block_time, 0)) FROM swipes b
         WHERE b.wallet = ls.wallet AND b.mint = ls.mint AND b.network = 'mainnet'
           AND (b.usd_amount IS NULL OR b.usd_amount >= 0)),
        0)
  )`;
}

/** Row filter (on `swipes` aliased as `alias`) excluding sold-out mainnet positions; needs `soldOutCte` in the WITH. */
export const notSoldOut = (alias: string) =>
  `NOT (${alias}.network = 'mainnet' AND EXISTS (SELECT 1 FROM sold_out o WHERE o.wallet = ${alias}.wallet AND o.mint = ${alias}.mint))`;
