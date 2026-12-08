import { TASTE, isDeckId, tasteScore, type DeckId, type LeaderRow, type MatchRow, type Network, type SwipeKind, type WalletDate, type WalletDatesResponse } from '@moonmatch/shared';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import { tokenPrices, walletPnl } from '../coingecko/endpoints';
import type { WalletPnlResponse } from '../coingecko/types';
import { getCachedPerks } from '../solana/perks';
import { cacheGet, cachePut } from '../cache';
import { defaultSwipeChain, type SwipeChain } from '../solana/verifySwipe';
import { NOT_SELL, notSoldOut, soldOutCte } from '../swipes/soldOut';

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
    usdAmount: x.usd_amount,
  };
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

  r.post('/matches/:mint/unmatch', async (c) => {
    const mint = c.req.param('mint');
    let body: { network?: unknown } | null = null;
    try {
      body = await c.req.json();
    } catch {
      // fall through to validation
    }
    if (body?.network !== 'devnet') return c.json({ error: 'invalid network' }, 400);
    await c.env.DB.prepare("UPDATE swipes SET hidden = 1 WHERE wallet = ? AND mint = ? AND network = 'devnet'")
      .bind(c.get('wallet'), mint)
      .run();
    return c.json({ ok: true });
  });

  r.post('/matches/:mint/rematch', async (c) => {
    const mint = c.req.param('mint');
    const body = (await c.req.json().catch(() => null)) as { network?: unknown } | null;
    if (body?.network !== 'devnet' || !BASE58.test(mint)) return c.json({ error: 'invalid_request' }, 400);
    const wallet = c.get('wallet');
    try {
      if (!(await chainOf(c.env).getLikeAccount(wallet, mint))) return c.json({ error: 'not_liked' }, 404);
    } catch {
      return c.json({ error: 'verification_unavailable' }, 503);
    }
    const row = await c.env.DB.prepare(
      `SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet' AND ${NOT_SELL}`,
    )
      .bind(wallet, mint)
      .first<DbRow>();
    if (!row) return c.json({ error: 'not_liked' }, 404);
    await c.env.DB.prepare("UPDATE swipes SET hidden = 0 WHERE wallet = ? AND mint = ? AND network = 'devnet'")
      .bind(wallet, mint)
      .run();
    const cur = (await priceMap(c.env, [mint], 1))[mint] ?? null;
    return c.json({ ok: true, match: toMatchRow(row, cur) });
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
    const matches: MatchRow[] = results.map((x) => toMatchRow(x, current[x.mint] ?? null));
    return c.json({ matches });
  });

  r.get('/leaderboard', async (c) => {
    const network = c.req.query('network') ?? '';
    const deck = c.req.query('deck');
    if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
    if (deck !== undefined && !isDeckId(deck)) return c.json({ error: 'invalid deck' }, 400);

    const key = `leaderboard:${network}:${deck ?? 'all'}`;
    const cached = await cacheGet(c.env, key);
    if (cached) return c.json(JSON.parse(cached));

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
    for (const x of results) byWallet.set(x.wallet, [...(byWallet.get(x.wallet) ?? []), x]);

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
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, TASTE.leaderboardSize);
    const rows: LeaderRow[] = await Promise.all(
      top.map(async (s) => {
        const p = await getCachedPerks(c.env, s.wallet);
        return { ...s, verifiedSeeker: p?.verifiedSeeker ?? false, skrHolder: p?.skrHolder ?? false };
      }),
    );
    const body = { rows };
    await cachePut(c.env, key, JSON.stringify(body), LEADER_TTL);
    return c.json(body);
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
      `SELECT mint, symbol, image_url, kind, block_time, entry_price_usd FROM swipes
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
      };
    });
    const body: WalletDatesResponse = { wallet, dates };
    await cachePut(c.env, key, JSON.stringify(body), DATES_TTL);
    return c.json(body);
  });

  return r;
}

export const matchRoutes = makeMatchRoutes();
