import { DEFAULT_DEALBREAKERS, type DeckId, type PicksResponse, type TokenCard, type TrendingRow } from '@moonmatch/shared';
import { Hono } from 'hono';
import { cacheGetJson, cachePutJson } from '../cache';
import { buildDeck } from '../deck/build';
import type { AppEnv } from '../env';
import { selectTopPicks } from './select';

// Picks stay on the three classic decks: PQ is a niche list and would add upstream calls to a cold /picks.
const DECKS: DeckId[] = ['fresh', 'ai', 'rwa'];
const TRENDING_TTL = 300;
const NETWORKS = ['devnet', 'mainnet'];
const DAY_MS = 86_400_000;

export const picksRoutes = new Hono<AppEnv>();

picksRoutes.get('/picks', async (c) => {
  const now = Date.now();
  const refreshesAt = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  const key = `picks:${new Date(now).toISOString().slice(0, 10)}`;
  const hit = await cacheGetJson<PicksResponse>(c.env, key);
  if (hit) return c.json(hit);

  const settled = await Promise.allSettled(DECKS.map((d) => buildDeck(c.env, d, null, DEFAULT_DEALBREAKERS)));
  if (settled.every((s) => s.status === 'rejected')) return c.json({ error: 'upstream' }, 502);
  const cards: TokenCard[] = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value.cards : []));
  const body: PicksResponse = { picks: selectTopPicks(cards), refreshesAt };
  await cachePutJson(c.env, key, body, Math.max(1, Math.ceil((refreshesAt - now) / 1000)));
  return c.json(body);
});

picksRoutes.get('/trending', async (c) => {
  const network = c.req.query('network') ?? '';
  if (!NETWORKS.includes(network)) return c.json({ error: 'invalid network' }, 400);
  const key = `trending:${network}`;
  const hit = await cacheGetJson<{ rows: TrendingRow[] }>(c.env, key);
  if (hit) return c.json(hit);

  const since = Math.floor(Date.now() / 1000) - 86_400;
  const { results } = await c.env.DB.prepare(
    `SELECT mint, MAX(symbol) AS symbol, MAX(image_url) AS image_url, COUNT(DISTINCT wallet) AS likes24h
     FROM swipes
     WHERE network = ? AND block_time >= ? AND hidden = 0 AND (usd_amount IS NULL OR usd_amount >= 0)
     GROUP BY mint ORDER BY likes24h DESC, MAX(block_time) DESC LIMIT 10`,
  )
    .bind(network, since)
    .all<{ mint: string; symbol: string | null; image_url: string | null; likes24h: number }>();
  const body = {
    rows: results.map((r): TrendingRow => ({
      mint: r.mint,
      symbol: r.symbol ?? r.mint.slice(0, 4),
      imageUrl: r.image_url,
      likes24h: r.likes24h,
    })),
  };
  await cachePutJson(c.env, key, body, TRENDING_TTL);
  return c.json(body);
});
