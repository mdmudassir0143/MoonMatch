import { TASTE, tasteScore, type DeckId, type LeaderRow, type MatchRow, type Network, type SwipeKind } from '@moonmatch/shared';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import { tokenPrices, walletPnl } from '../coingecko/endpoints';
import type { WalletPnlResponse } from '../coingecko/types';
import { getCachedPerks } from '../solana/perks';
import { cacheGet, cachePut } from '../cache';

export interface MatchDeps {
  prices?: (env: Env, mints: string[]) => Promise<Record<string, string>>;
  pnl?: (env: Env, wallet: string) => Promise<WalletPnlResponse>;
}

const NETWORKS = ['devnet', 'mainnet'];
const DECKS = ['fresh', 'ai', 'rwa'];
const MATCH_CHUNK = 30;
const MAX_LEADER_MINTS = 3000;
const LEADER_TTL = 60;
const NOT_SELL = '(usd_amount IS NULL OR usd_amount >= 0)';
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

export function makeMatchRoutes(deps: MatchDeps = {}) {
  const prices = deps.prices ?? tokenPrices;
  const pnl = deps.pnl ?? walletPnl;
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

  r.get('/matches', async (c) => {
    const network = c.req.query('network') ?? '';
    if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM swipes WHERE wallet = ? AND network = ? AND ${VISIBLE} ORDER BY block_time DESC`,
    )
      .bind(c.get('wallet'), network)
      .all<DbRow>();
    const current = await priceMap(c.env, results.map((x) => x.mint), MATCH_CHUNK);
    const matches: MatchRow[] = results.map((x) => {
      const entry = x.entry_price_usd ?? 0;
      const cur = current[x.mint] ?? null;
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
    });
    return c.json({ matches });
  });

  r.get('/leaderboard', async (c) => {
    const network = c.req.query('network') ?? '';
    const deck = c.req.query('deck');
    if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
    if (deck !== undefined && !DECKS.includes(deck)) return c.json({ error: 'invalid deck' }, 400);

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

  return r;
}

export const matchRoutes = makeMatchRoutes();
