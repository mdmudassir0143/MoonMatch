import { PRACTICE, type Bankroll, type DeckId, type Network, type PracticePosition, type SwipeKind, type Tier } from '@moonmatch/shared';
import type { Env } from '../env';

/**
 * Practice (devnet) paper positions live on the wallet's devnet like row (one per wallet + mint):
 * usd_amount = dollars on the date (cost basis), qty = tokens held, entry_price_usd = average entry,
 * closed_at / exit_price_usd once it closes. The bankroll's free cash is users.practice_cash (NULL = $1,000).
 *
 * Every write that moves cash is one D1 batch (a transaction): the position statement sets a fresh
 * `pos_rev` and is guarded by "enough cash" and by the revision the caller read; the cash statement only
 * applies when that new revision is on the row. So both land or neither does, a concurrent second spend
 * fails, and cash never goes below zero.
 */

export interface PositionRow {
  id: string;
  wallet: string;
  network: Network;
  mint: string;
  deck: DeckId;
  kind: SwipeKind;
  signature: string;
  block_time: number | null;
  entry_price_usd: number | null;
  usd_amount: number | null;
  symbol: string | null;
  image_url: string | null;
  hidden: number;
  tier: Tier | null;
  qty: number | null;
  closed_at: number | null;
  exit_price_usd: number | null;
  opened_at: number | null;
  pos_rev: string | null;
  upgrade_signature?: string | null;
}

export type PriceFetcher = (env: Env, mints: string[]) => Promise<Record<string, string>>;

const START = PRACTICE.bankrollUsd;
/** Free cash of the wallet in SQL (the bound parameter is the wallet). */
const CASH = `COALESCE((SELECT practice_cash FROM users WHERE wallet = ?), ${START})`;

export const nowSec = () => Math.floor(Date.now() / 1000);
const newRev = () => crypto.randomUUID();
const r2 = (n: number) => Math.round(n * 100) / 100;

/** A visible devnet row holding a live paper position. */
export const isOpen = (r: Pick<PositionRow, 'hidden' | 'closed_at' | 'qty'>) =>
  r.hidden === 0 && r.closed_at === null && r.qty !== null && r.qty > 0;

/** MatchRow position fields for a row: Practice only reports an open position. */
export function positionFields(r: PositionRow): { tier: Tier | null; qty?: number | null; investedUsd?: number | null } {
  if (r.network !== 'devnet') return { tier: r.tier ?? null };
  const open = isOpen(r);
  return { tier: r.tier ?? null, qty: open ? r.qty : null, investedUsd: open ? r.usd_amount : null };
}

/** A positive, finite dollar amount (validation of client input). */
export function parseUsd(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** Live price of one mint, or null when unavailable / not positive. */
export async function livePrice(env: Env, prices: PriceFetcher, mint: string): Promise<number | null> {
  try {
    const p = Number((await prices(env, [mint]))[mint]);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/** Live prices of many mints in one call (the price helper chunks internally); missing = unavailable. */
export async function livePrices(env: Env, prices: PriceFetcher, mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const unique = [...new Set(mints)];
  if (unique.length === 0) return out;
  try {
    for (const [m, v] of Object.entries(await prices(env, unique))) {
      const p = Number(v);
      if (v !== null && v !== undefined && Number.isFinite(p) && p > 0) out[m] = p;
    }
  } catch {
    // prices unavailable
  }
  return out;
}

const ensureUser = (db: D1Database, wallet: string) =>
  db.prepare('INSERT INTO users (wallet, created_at) VALUES (?, ?) ON CONFLICT(wallet) DO NOTHING').bind(wallet, Date.now());

export async function cashOf(db: D1Database, wallet: string): Promise<number> {
  const row = await db.prepare('SELECT practice_cash FROM users WHERE wallet = ?').bind(wallet).first<{ practice_cash: number | null }>();
  return row?.practice_cash ?? START;
}

export type SpendResult = { ok: true } | { ok: false; error: 'insufficient_bankroll' | 'conflict' | 'not_applied' };

/**
 * Runs `mutation` (which must set pos_rev = `rev` on row `id` and be guarded by CASH >= usd) and the debit as
 * one batch. `not_applied` = the mutation matched nothing for a reason other than cash (caller decides).
 */
async function spend(db: D1Database, wallet: string, usd: number, id: string, rev: string, mutation: D1PreparedStatement): Promise<SpendResult> {
  const res = await db.batch([
    ensureUser(db, wallet),
    mutation,
    db
      .prepare(
        `UPDATE users SET practice_cash = COALESCE(practice_cash, ${START}) - ?
         WHERE wallet = ? AND COALESCE(practice_cash, ${START}) >= ?
           AND EXISTS (SELECT 1 FROM swipes WHERE id = ? AND pos_rev = ?)`,
      )
      .bind(usd, wallet, usd, id, rev),
  ]);
  const moved = res[1].meta.changes ?? 0;
  const debited = res[2].meta.changes ?? 0;
  if (moved > 0 && debited > 0) return { ok: true };
  if (moved > 0) throw new Error('practice: position written without debit'); // unreachable inside one transaction
  if ((await cashOf(db, wallet)) < usd) return { ok: false, error: 'insufficient_bankroll' };
  return { ok: false, error: 'not_applied' };
}

export interface FirstDate {
  wallet: string;
  mint: string;
  deck: DeckId;
  kind: SwipeKind;
  signature: string;
  blockTime: number;
  usd: number;
  price: number;
  tier: Tier | null;
  symbol: string | null;
  imageUrl: string | null;
}

/** Records a new devnet like with its paper position and debits the bankroll. `not_applied` = the row already exists. */
export async function insertFirstDate(db: D1Database, d: FirstDate): Promise<SpendResult> {
  const id = crypto.randomUUID();
  const rev = newRev();
  const stmt = db
    .prepare(
      `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, symbol, image_url, tier, qty, opened_at, pos_rev)
       SELECT ?, ?, 'devnet', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${CASH} >= ?
       ON CONFLICT DO NOTHING`,
    )
    .bind(id, d.wallet, d.mint, d.deck, d.kind, d.signature, d.blockTime, d.price, d.usd, d.symbol, d.imageUrl, d.tier, d.usd / d.price, d.blockTime, rev, d.wallet, d.usd);
  return spend(db, d.wallet, d.usd, id, rev, stmt);
}

/**
 * Re-date: reopens a row without an open position (broken up, reset, hidden, or an older like) as a NEW
 * position at the current price, un-hides it and debits the bankroll. `upgradeSignature` also makes it a Crush.
 */
export async function reopenPosition(
  db: D1Database,
  row: PositionRow,
  o: { usd: number; price: number; tier: Tier | null; upgradeSignature?: string },
): Promise<SpendResult> {
  const rev = newRev();
  const crush = o.upgradeSignature !== undefined;
  const stmt = db
    .prepare(
      `UPDATE swipes SET usd_amount = ?, qty = ?, entry_price_usd = ?, tier = ?, opened_at = ?, closed_at = NULL,
         exit_price_usd = NULL, hidden = 0, pos_rev = ?${crush ? ", kind = 'super', upgrade_signature = ?" : ''}
       WHERE id = ? AND wallet = ? AND pos_rev IS ? AND ${CASH} >= ?`,
    )
    .bind(
      o.usd,
      o.usd / o.price,
      o.price,
      o.tier,
      nowSec(),
      rev,
      ...(crush ? [o.upgradeSignature] : []),
      row.id,
      row.wallet,
      row.pos_rev,
      row.wallet,
      o.usd,
    );
  const r = await spend(db, row.wallet, o.usd, row.id, rev, stmt);
  return r.ok || r.error !== 'not_applied' ? r : { ok: false, error: 'conflict' };
}

/** Another date: adds to an open position at the current price; entry becomes the weighted average. */
export async function addToPosition(
  db: D1Database,
  row: PositionRow,
  o: { usd: number; price: number; tier: Tier | null; upgradeSignature?: string },
): Promise<SpendResult> {
  const rev = newRev();
  const addQty = o.usd / o.price;
  const crush = o.upgradeSignature !== undefined;
  // SET expressions read the pre-update values, so the average uses the old usd_amount and qty.
  const stmt = db
    .prepare(
      `UPDATE swipes SET entry_price_usd = (usd_amount + ?) / (qty + ?), usd_amount = usd_amount + ?, qty = qty + ?,
         tier = COALESCE(tier, ?), pos_rev = ?${crush ? ", kind = 'super', upgrade_signature = ?" : ''}
       WHERE id = ? AND wallet = ? AND pos_rev IS ? AND hidden = 0 AND closed_at IS NULL AND qty > 0 AND ${CASH} >= ?`,
    )
    .bind(o.usd, addQty, o.usd, addQty, o.tier, rev, ...(crush ? [o.upgradeSignature] : []), row.id, row.wallet, row.pos_rev, row.wallet, o.usd);
  const r = await spend(db, row.wallet, o.usd, row.id, rev, stmt);
  return r.ok || r.error !== 'not_applied' ? r : { ok: false, error: 'conflict' };
}

/**
 * Break up: hides the match and, for an open position, closes it at `exitPrice` and credits qty * exit to
 * the bankroll in the same batch. Returns the credited dollars, or null on a concurrent change (retry).
 */
export async function closePosition(db: D1Database, row: PositionRow, exitPrice: number | null): Promise<number | null> {
  const rev = newRev();
  const open = isOpen(row);
  const credit = open && exitPrice !== null ? (row.qty as number) * exitPrice : 0;
  const res = await db.batch([
    ensureUser(db, row.wallet),
    db
      .prepare(
        `UPDATE swipes SET hidden = 1, closed_at = COALESCE(closed_at, ?), exit_price_usd = ?, pos_rev = ?
         WHERE id = ? AND wallet = ? AND pos_rev IS ?`,
      )
      .bind(nowSec(), open ? exitPrice : row.exit_price_usd, rev, row.id, row.wallet, row.pos_rev),
    db
      .prepare(
        `UPDATE users SET practice_cash = COALESCE(practice_cash, ${START}) + ?
         WHERE wallet = ? AND EXISTS (SELECT 1 FROM swipes WHERE id = ? AND pos_rev = ?)`,
      )
      .bind(credit, row.wallet, row.id, rev),
  ]);
  return (res[1].meta.changes ?? 0) > 0 ? credit : null;
}

/** Reset: closes every open paper position without credit, cash back to $1,000, a new run starts now. */
export async function resetBankroll(db: D1Database, wallet: string): Promise<void> {
  const now = nowSec();
  await db.batch([
    ensureUser(db, wallet),
    db
      .prepare(
        `UPDATE swipes SET closed_at = ?, exit_price_usd = NULL, pos_rev = lower(hex(randomblob(16)))
         WHERE wallet = ? AND network = 'devnet' AND closed_at IS NULL AND qty IS NOT NULL`,
      )
      .bind(now, wallet),
    db.prepare(`UPDATE users SET practice_cash = ${START}, practice_run_at = ? WHERE wallet = ?`).bind(now, wallet),
  ]);
}

const POSITION_COLS =
  'mint, symbol, image_url, tier, qty, usd_amount, entry_price_usd, block_time, opened_at, hidden, closed_at, network';

/** The wallet's bankroll: cash plus open positions at live prices (one price call). */
export async function loadBankroll(env: Env, wallet: string, prices: PriceFetcher): Promise<Bankroll> {
  const user = await env.DB.prepare('SELECT practice_cash, practice_run_at FROM users WHERE wallet = ?')
    .bind(wallet)
    .first<{ practice_cash: number | null; practice_run_at: number | null }>();
  const { results } = await env.DB.prepare(
    `SELECT ${POSITION_COLS} FROM swipes
     WHERE wallet = ? AND network = 'devnet' AND hidden = 0 AND closed_at IS NULL AND qty > 0
     ORDER BY COALESCE(opened_at, block_time) DESC`,
  )
    .bind(wallet)
    .all<PositionRow>();
  const live = await livePrices(env, prices, results.map((x) => x.mint));
  const cash = user?.practice_cash ?? START;
  let onDates = 0;
  const open: PracticePosition[] = results.map((x) => {
    const qty = x.qty as number;
    const invested = x.usd_amount ?? 0;
    const cur = live[x.mint] ?? null;
    const value = cur !== null ? qty * cur : null;
    onDates += value ?? invested;
    return {
      mint: x.mint,
      symbol: x.symbol ?? x.mint.slice(0, 4),
      imageUrl: x.image_url,
      tier: x.tier ?? null,
      investedUsd: r2(invested),
      qty,
      entryPriceUsd: x.entry_price_usd ?? (qty > 0 ? invested / qty : 0),
      currentPriceUsd: cur,
      valueUsd: value === null ? null : r2(value),
      pnlUsd: value === null ? null : r2(value - invested),
      pnlPct: value === null || !(invested > 0) ? null : r2((value / invested - 1) * 100),
      openedAt: new Date((x.opened_at ?? x.block_time ?? 0) * 1000).toISOString(),
    };
  });
  const value = cash + onDates;
  return {
    cashUsd: r2(cash),
    valueUsd: r2(value),
    startUsd: START as 1000,
    changePct: r2((value / START - 1) * 100),
    onDatesUsd: r2(onDates),
    runStartedAt: user?.practice_run_at ? new Date(user.practice_run_at * 1000).toISOString() : null,
    open,
  };
}
