import { DEFAULT_DEALBREAKERS, type Dealbreakers, type DeckId, type DeckPage } from '@moonmatch/shared';
import { Hono } from 'hono';
import { CoinGeckoError } from '../coingecko/client';
import type { AppEnv } from '../env';
import { buildDeckWithMeta } from './build';
import { kvPut } from '../kv';

const DECKS: DeckId[] = ['fresh', 'ai', 'rwa'];
const PAGE_TTL = 60;

export function decodeFilters(raw: string | undefined): Dealbreakers | null {
  if (!raw) return { ...DEFAULT_DEALBREAKERS };
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as Partial<Dealbreakers>;
    if (typeof o !== 'object' || o === null) return null;
    const d: Dealbreakers = { ...DEFAULT_DEALBREAKERS };
    for (const k of Object.keys(DEFAULT_DEALBREAKERS) as (keyof Dealbreakers)[]) {
      if (k in o) (d as unknown as Record<string, unknown>)[k] = o[k];
    }
    const ok =
      typeof d.minLiquidityUsd === 'number' &&
      Number.isFinite(d.minLiquidityUsd) &&
      (d.maxTop10Pct === null || (typeof d.maxTop10Pct === 'number' && Number.isFinite(d.maxTop10Pct))) &&
      typeof d.hideMintAuthority === 'boolean' &&
      typeof d.hideFreezeAuthority === 'boolean' &&
      typeof d.hideHoneypots === 'boolean' &&
      typeof d.minPoolAgeHours === 'number' &&
      Number.isFinite(d.minPoolAgeHours);
    return ok ? d : null;
  } catch {
    return null;
  }
}

async function pageKey(deck: string, cursor: string, filters: Dealbreakers): Promise<string> {
  const canonical = JSON.stringify(Object.keys(filters).sort().map((k) => [k, filters[k as keyof Dealbreakers]]));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `deck:${deck}:${cursor}:${hex}`;
}

export const deckRoutes = new Hono<AppEnv>();

deckRoutes.get('/', async (c) => {
  const deck = c.req.query('deck') as DeckId;
  if (!DECKS.includes(deck)) return c.json({ error: 'invalid deck' }, 400);
  const cursor = c.req.query('cursor') ?? '';
  if (cursor && !/^\d{1,3}(\.\d{1,3})?$/.test(cursor)) return c.json({ error: 'invalid cursor' }, 400);
  const filters = decodeFilters(c.req.query('filters'));
  if (!filters) return c.json({ error: 'invalid filters' }, 400);

  const key = await pageKey(deck, cursor, filters);
  const hit = await c.env.CACHE.get(key);
  if (hit) {
    try {
      return c.json(JSON.parse(hit) as DeckPage);
    } catch {
      // fall through and rebuild
    }
  }
  try {
    const { page, degraded } = await buildDeckWithMeta(c.env, deck, cursor || null, filters);
    if (!degraded) await kvPut(c.env.CACHE, key, JSON.stringify(page), { expirationTtl: PAGE_TTL });
    return c.json(page);
  } catch (err) {
    if (err instanceof CoinGeckoError) return c.json({ error: 'upstream unavailable' }, 502);
    throw err;
  }
});
