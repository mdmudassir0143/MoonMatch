import { PRACTICE, TASTE, isDeckId, isTier, tasteScore, type DeckId, type ExRow, type LeaderRow, type MatchRow, type MatchesResponse, type Network, type SwipeKind, type Tier, type WalletDate, type WalletDatesResponse } from '@moonmatch/shared';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import { tokenPrices, walletPnl } from '../coingecko/endpoints';
import type { WalletPnlResponse } from '../coingecko/types';
import { getCachedPerks } from '../solana/perks';
import { cacheGet, cachePrefetch, cachePut } from '../cache';
import { defaultSwipeChain, type SwipeChain } from '../solana/verifySwipe';
import { NOT_SELL, notSoldOut, soldOutCte } from '../swipes/soldOut';
import { realHistory } from '../swipes/realPosition';
import { cashOf, closePosition, isOpen, parseUsd, positionFields, positionOf, practiceTier, reopenPosition, type PositionRow } from '../practice/positions';

export interface MatchDeps {
  prices?: (env: Env, mints: string[]) => Promise<Record<string, string>>;
  pnl?: (env: Env, wallet: string) => Promise<WalletPnlResponse>;
  chain?: (env: Env) => SwipeChain;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const NETWORKS = ['devnet', 'mainnet'];
const MATCH_CHUNK = 30;
const MAX_LEADER_MINTS = 3000;
const LEADER_TTL = 60;
const DATES_TTL = 60;
const MAX_DATES = 50;
/** Exes (closed dates) returned with /matches, newest first. */
const MAX_EXES = 30;
const VISIBLE = `${NOT_SELL} AND hidden = 0`;

interface DbRow {
  wallet: string;
  mint: string;
  symbol: string | null;
  image_url: string | null;
  network: Network;
  deck: DeckId;
  kind: SwipeKind;
  signature: string;
  block_time: number | null;
  entry_price_usd: number | null;
  usd_amount: number | null;
  tier?: Tier | null;
}

const num = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function toMatchRow(x: DbRow, cur: number | null): MatchRow {
  const entry = x.entry_price_usd ?? 0;
  return {
    mint: x.mint,
    symbol: x.symbol ?? x.mint.slice(0, 4),
    imageUrl: x.image_url,
    network: x.network,
    deck: x.deck,
    kind: x.kind,
    signature: x.signature,
    swipedAt: new Date((x.block_time ?? 0) * 1000).toISOString(),
    entryPriceUsd: entry,
    currentPriceUsd: cur,
    changePct: cur !== null && entry > 0 ? Math.round((cur / entry - 1) * 10000) / 100 : null,
    // Practice: usdAmount is the open position's cost basis (null without an open position).
    usdAmount: x.network === 'devnet' && !isOpen(x as PositionRow) ? null : x.usd_amount,
    ...(x.network === 'devnet' ? positionFields(x as PositionRow) : { tier: x.tier ?? null }),
  };
}

/**
 * Flirt exes: devnet paper positions that closed, newest first. One row per wallet + mint, so a re-dated token
 * (open again) has no closed period left to show, and each closed one shows once. A break up closes at the live
 * price (realized = qty x exit - cost, credited); a reset closes without an exit price and without credit
 * (realized null, reason `reset`). A reset-closed row that is still visible is still a match (no date yet), so it
 * only becomes a `reset` ex once it is broken up. Likes that never held a position are not exes.
 */
async function practiceExes(db: D1Database, wallet: string): Promise<ExRow[]> {
  const { results } = await db
    .prepare(
      `SELECT mint, symbol, image_url, tier, qty, usd_amount, exit_price_usd, closed_at FROM swipes
       WHERE wallet = ? AND network = 'devnet' AND closed_at IS NOT NULL AND qty > 0 AND usd_amount > 0
         AND NOT (hidden = 0 AND exit_price_usd IS NULL)
       ORDER BY closed_at DESC, rowid DESC LIMIT ?`,
    )
    .bind(wallet, MAX_EXES)
    .all<{
      mint: string;
      symbol: string | null;
      image_url: string | null;
      tier: Tier | null;
      qty: number;
      usd_amount: number;
      exit_price_usd: number | null;
      closed_at: number;
    }>();
  const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
  return results.map((x) => {
    const pnl = x.exit_price_usd === null ? null : r2(x.qty * x.exit_price_usd - x.usd_amount);
    return {
      mint: x.mint,
      symbol: x.symbol ?? x.mint.slice(0, 4),
      imageUrl: x.image_url,
      tier: x.tier ?? null,
      investedUsd: r2(x.usd_amount),
      realizedPnlUsd: pnl,
      realizedPnlPct: pnl === null ? null : r2((pnl / x.usd_amount) * 100),
      closedAt: new Date(x.closed_at * 1000).toISOString(),
      reason: x.exit_price_usd === null ? 'reset' : 'breakup',
    };
  });
}

export function makeMatchRoutes(deps: MatchDeps = {}) {
  const prices = deps.prices ?? tokenPrices;
  const pnl = deps.pnl ?? walletPnl;
  const chainOf = deps.chain ?? defaultSwipeChain;
  const r = new Hono<AppEnv>();

  async function priceMap(env: Env, mints: string[], chunk: number): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    const unique = [...new Set(mints)];
    for (let i = 0; i < unique.length; i += chunk) {
      try {
        const res = await prices(env, unique.slice(i, i + chunk));
        for (const [m, p] of Object.entries(res)) {
          const v = num(p);
          if (v !== null && v > 0) out[m] = v;
        }
      } catch {
        // leave this chunk's prices unavailable
      }
    }
    return out;
  }

  /**
   * Hall of Flames, Practice: each wallet's dates of the current run (paper positions opened since its last
   * reset; positions closed by a reset never count). score = bankroll % vs $1,000 (cash + open positions at
   * live prices, unpriced at cost); picks = dates in the run; hitRate = % of them up (open: live > entry,
   * broken up: exit > entry). With a deck, only that deck's dates count and score = their return on cost.
   * One query plus one batched price lookup.
   */
  async function practiceBoard(env: Env, deck: DeckId | undefined): Promise<Omit<LeaderRow, 'verifiedSeeker' | 'skrHolder'>[]> {
    const { results } = await env.DB.prepare(
      `SELECT s.wallet, s.mint, s.qty, s.usd_amount, s.entry_price_usd, s.closed_at, s.exit_price_usd, s.hidden,
              u.practice_cash
       FROM swipes s LEFT JOIN users u ON u.wallet = s.wallet
       WHERE s.network = 'devnet' AND s.qty > 0 AND s.usd_amount > 0 ${deck ? 'AND s.deck = ?' : ''}
         AND COALESCE(s.opened_at, s.block_time, 0) >= COALESCE(u.practice_run_at, 0)
         AND NOT (s.closed_at IS NOT NULL AND s.exit_price_usd IS NULL)`,
    )
      .bind(...(deck ? [deck] : []))
      .all<{
        wallet: string;
        mint: string;
        qty: number;
        usd_amount: number;
        entry_price_usd: number | null;
        closed_at: number | null;
        exit_price_usd: number | null;
        hidden: number;
        practice_cash: number | null;
      }>();
    const isLive = (x: (typeof results)[number]) => x.closed_at === null && x.hidden === 0;
    const mints = [...new Set(results.filter(isLive).map((x) => x.mint))].slice(0, MAX_LEADER_MINTS);
    const current = await priceMap(env, mints, MAX_LEADER_MINTS);

    const byWallet = new Map<string, typeof results>();
    for (const x of results) {
      const list = byWallet.get(x.wallet);
      if (list) list.push(x);
      else byWallet.set(x.wallet, [x]);
    }
    const out: Omit<LeaderRow, 'verifiedSeeker' | 'skrHolder'>[] = [];
    for (const [wallet, rows] of byWallet) {
      if (rows.length < TASTE.minPicks) continue;
      let openValue = 0;
      let datesValue = 0;
      let invested = 0;
      let up = 0;
      for (const x of rows) {
        const entry = x.entry_price_usd ?? x.usd_amount / x.qty;
        const price = isLive(x) ? (current[x.mint] ?? null) : x.exit_price_usd;
        const value = price !== null ? x.qty * price : x.usd_amount;
        if (isLive(x)) openValue += value;
        datesValue += value;
        invested += x.usd_amount;
        if (price !== null && price > entry) up++;
      }
      const start = PRACTICE.bankrollUsd;
      const score = deck
        ? (datesValue / invested - 1) * 100
        : (((rows[0].practice_cash ?? start) + openValue) / start - 1) * 100;
      out.push({ wallet, score: Math.round(score * 100) / 100 + 0, hitRate: Math.round((up / rows.length) * 100), picks: rows.length });
    }
    return out;
  }

  r.get('/matches/wallet-pnl', async (c) => {
    try {
      const res = await pnl(c.env, c.get('wallet'));
      const stats = res.data?.attributes?.token_stats ?? [];
      return c.json(
        stats.map((s) => ({
          mint: s.address,
          symbol: s.symbol,
          // CoinGecko's wallet PnL has no current-holding value field.
          valueUsd: null as number | null,
          unrealizedPnlUsd: num(s.unrealized_pnl_usd),
          realizedPnlUsd: num(s.realized_pnl_usd),
        })),
      );
    } catch {
      return c.json({ error: 'upstream' }, 502);
    }
  });

  // Practice break up: hides the match and closes its paper position at the live price, crediting qty x exit
  // to the bankroll. Without a live price it refuses (price_unavailable) rather than crediting 0.
  r.post('/matches/:mint/unmatch', async (c) => {
    const mint = c.req.param('mint');
    let body: { network?: unknown } | null = null;
    try {
      body = await c.req.json();
    } catch {
      // fall through to validation
    }
    if (body?.network !== 'devnet') return c.json({ error: 'invalid network' }, 400);
    const wallet = c.get('wallet');
    const db = c.env.DB;
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await db
        .prepare(`SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet' AND ${NOT_SELL}`)
        .bind(wallet, mint)
        .first<PositionRow>();
      if (!row || row.hidden === 1) return c.json({ ok: true, creditedUsd: 0, cashUsd: await cashOf(db, wallet) });
      let exit: number | null = null;
      if (isOpen(row)) {
        exit = (await priceMap(c.env, [mint], 1))[mint] ?? null;
        if (exit === null) return c.json({ error: 'price_unavailable' }, 502);
      }
      const credited = await closePosition(db, row, exit);
      if (credited !== null) {
        return c.json({ ok: true, creditedUsd: Math.round(credited * 100) / 100, cashUsd: await cashOf(db, wallet) });
      }
      // the position changed under us (e.g. another date landed): re-read and close what is there now
    }
    return c.json({ error: 'conflict' }, 409);
  });

  // Practice re-date after a break up (the on-chain like stays the proof, nothing to sign): reopens the row as
  // a NEW paper position of `usdAmount` at the live price and debits the bankroll. An open match is returned as is.
  r.post('/matches/:mint/rematch', async (c) => {
    const mint = c.req.param('mint');
    const body = (await c.req.json().catch(() => null)) as { network?: unknown; usdAmount?: unknown; tier?: unknown } | null;
    if (body?.network !== 'devnet' || !BASE58.test(mint)) return c.json({ error: 'invalid_request' }, 400);
    let tier: Tier | null = null;
    if (body.tier !== undefined && body.tier !== null) {
      if (!isTier(body.tier)) return c.json({ error: 'invalid_request' }, 400);
      tier = body.tier;
    }
    const usd = parseUsd(body.usdAmount);
    if (usd === null) return c.json({ error: 'invalid_amount' }, 400);
    tier = practiceTier(tier, usd);
    const wallet = c.get('wallet');
    const db = c.env.DB;
    try {
      if (!(await chainOf(c.env).getLikeAccount(wallet, mint))) return c.json({ error: 'not_liked' }, 404);
    } catch {
      return c.json({ error: 'verification_unavailable' }, 503);
    }
    const select = () =>
      db
        .prepare(`SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet' AND ${NOT_SELL}`)
        .bind(wallet, mint)
        .first<PositionRow>();
    const row = await select();
    if (!row) return c.json({ error: 'not_liked' }, 404);
    const cur = (await priceMap(c.env, [mint], 1))[mint] ?? null;
    if (!isOpen(row)) {
      if (cur === null) return c.json({ error: 'price_unavailable' }, 502);
      const res = await reopenPosition(db, row, { usd, price: cur, tier });
      if (!res.ok) {
        return res.error === 'insufficient_bankroll'
          ? c.json({ error: 'insufficient_bankroll' }, 400)
          : c.json({ error: 'conflict' }, 409);
      }
    }
    const fresh = await select();
    if (!fresh) return c.json({ error: 'conflict' }, 409);
    return c.json({ ok: true, match: toMatchRow(fresh as DbRow, cur), position: positionOf(fresh), cashUsd: await cashOf(db, wallet) });
  });

  r.get('/matches', async (c) => {
    const network = c.req.query('network') ?? '';
    if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
    // A fully sold Real position is no longer a match (a later re-buy brings it back). Taste history keeps it.
    const { results } = await c.env.DB.prepare(
      `WITH ${soldOutCte({ byWallet: true })}
       SELECT * FROM swipes s WHERE s.wallet = ? AND s.network = ? AND ${VISIBLE} AND ${notSoldOut('s')}
       ORDER BY s.block_time DESC`,
    )
      .bind(c.get('wallet'), c.get('wallet'), network)
      .all<DbRow>();
    const current = await priceMap(c.env, results.map((x) => x.mint), MATCH_CHUNK);
    let matches: MatchRow[] = results.map((x) => toMatchRow(x, current[x.mint] ?? null));
    let exes: ExRow[];
    if (network === 'mainnet') {
      // Real position per mint: buys since the last full sell, scaled down by partial sells (see realPositionOf).
      // The same rows give the exes: one per fully sold period (see realExesOf).
      const history = await realHistory(c.env, c.get('wallet'), MAX_EXES);
      matches = matches.map((mr) => ({ ...mr, ...(history.positions.get(mr.mint) ?? { investedUsd: null, qty: null }) }));
      exes = history.exes;
    } else {
      exes = await practiceExes(c.env.DB, c.get('wallet'));
    }
    const body: MatchesResponse = { matches, exes };
    return c.json(body);
  });

  r.get('/leaderboard', async (c) => {
    const network = c.req.query('network') ?? '';
    const deck = c.req.query('deck');
    if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
    if (deck !== undefined && !isDeckId(deck)) return c.json({ error: 'invalid deck' }, 400);

    const key = `leaderboard:${network}:${deck ?? 'all'}`;
    const cached = await cacheGet(c.env, key);
    if (cached) return c.json(JSON.parse(cached));

    const withPerks = async (scored: Omit<LeaderRow, 'verifiedSeeker' | 'skrHolder'>[]) => {
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, TASTE.leaderboardSize);
      // One D1 read for every top wallet's cached perks instead of one each (50-query cap per invocation).
      await cachePrefetch(c.env, top.map((s) => `perks:${s.wallet}`));
      const rows: LeaderRow[] = await Promise.all(
        top.map(async (s) => {
          const p = await getCachedPerks(c.env, s.wallet);
          return { ...s, verifiedSeeker: p?.verifiedSeeker ?? false, skrHolder: p?.skrHolder ?? false };
        }),
      );
      const body = { rows };
      await cachePut(c.env, key, JSON.stringify(body), LEADER_TTL);
      return c.json(body);
    };

    if (network === 'devnet') return withPerks(await practiceBoard(c.env, deck));

    const { results } = await c.env.DB.prepare(
      `SELECT wallet, mint, kind, entry_price_usd, block_time FROM swipes
       WHERE network = ? AND ${VISIBLE} AND entry_price_usd > 0 ${deck ? 'AND deck = ?' : ''}
       ORDER BY block_time DESC`,
    )
      .bind(...(deck ? [network, deck] : [network]))
      .all<DbRow>();

    const mints: string[] = [];
    const seen = new Set<string>();
    for (const x of results) {
      if (seen.has(x.mint)) continue;
      seen.add(x.mint);
      if (mints.length < MAX_LEADER_MINTS) mints.push(x.mint);
    }
    const current = await priceMap(c.env, mints, 100);

    const byWallet = new Map<string, DbRow[]>();
    for (const x of results) {
      const list = byWallet.get(x.wallet);
      if (list) list.push(x);
      else byWallet.set(x.wallet, [x]);
    }

    const scored: Omit<LeaderRow, 'verifiedSeeker' | 'skrHolder'>[] = [];
    for (const [wallet, rows] of byWallet) {
      const t = tasteScore(
        rows.map((x) => ({
          entryPriceUsd: x.entry_price_usd as number,
          currentPriceUsd: current[x.mint] ?? null,
          kind: x.kind,
        })),
      );
      if (t.picks >= TASTE.minPicks) scored.push({ wallet, ...t });
    }
    return withPerks(scored);
  });

  // Public picks of any wallet (Hall of Flames). Same visibility rules as the leaderboard: hidden rows and
  // sells are excluded, fully sold-out mainnet positions are still listed.
  r.get('/wallets/:wallet/dates', async (c) => {
    const wallet = c.req.param('wallet');
    const network = c.req.query('network') ?? '';
    if (!BASE58.test(wallet) || !NETWORKS.includes(network)) return c.json({ error: 'invalid_request' }, 400);

    const key = `walletdates:${network}:${wallet}`;
    const cached = await cacheGet(c.env, key);
    if (cached) return c.json(JSON.parse(cached));

    const { results } = await c.env.DB.prepare(
      `SELECT mint, symbol, image_url, kind, block_time, entry_price_usd, tier FROM swipes
       WHERE wallet = ? AND network = ? AND ${VISIBLE} AND entry_price_usd > 0
       ORDER BY block_time ASC, rowid ASC`,
    )
      .bind(wallet, network)
      .all<DbRow>();

    // One row per mint: the earliest entry, promoted to super if any pick of it was a super.
    const byMint = new Map<string, DbRow>();
    for (const x of results) {
      const first = byMint.get(x.mint);
      if (!first) byMint.set(x.mint, { ...x });
      else if (x.kind === 'super') first.kind = 'super';
    }
    const rows = [...byMint.values()]
      .sort((a, b) => (b.block_time ?? 0) - (a.block_time ?? 0))
      .slice(0, MAX_DATES);
    const current = await priceMap(c.env, rows.map((x) => x.mint), 100);
    const dates: WalletDate[] = rows.map((x) => {
      const m = toMatchRow(x, current[x.mint] ?? null);
      return {
        mint: m.mint,
        symbol: m.symbol,
        imageUrl: m.imageUrl,
        kind: m.kind,
        swipedAt: m.swipedAt,
        entryPriceUsd: m.entryPriceUsd,
        currentPriceUsd: m.currentPriceUsd,
        changePct: m.changePct,
        tier: x.tier ?? null,
      };
    });
    const body: WalletDatesResponse = { wallet, dates };
    await cachePut(c.env, key, JSON.stringify(body), DATES_TTL);
    return c.json(body);
  });

  return r;
}

export const matchRoutes = makeMatchRoutes();
