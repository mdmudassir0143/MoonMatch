import type { DeckId, DeckPage, Dealbreakers, TokenCard } from '@moonmatch/shared';
import { tokenInfo, topHolders } from '../coingecko/endpoints';
import type { TokenInfoResponse, TopHoldersResponse } from '../coingecko/types';
import type { Env } from '../env';
import { passesDealbreakers } from './filters';
import { computeFlags, toFlagInput, type FlagInput } from './flags';
import { premiumPct } from './rwa';
import { aiSource, freshSource, rwaSource, type PoolWithBaseToken, type SourcePage } from './sources';

export const PAGE_SIZE = 20;
export const MAX_SOURCE_PAGES = 3;

const SOURCES: Record<DeckId, (env: Env, page: number) => Promise<SourcePage>> = {
  fresh: freshSource,
  ai: aiSource,
  rwa: rwaSource,
};

function num(v: string | number | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export async function enrich(env: Env, deck: DeckId, p: PoolWithBaseToken): Promise<TokenCard> {
  const [info, holders]: [TokenInfoResponse | null, TopHoldersResponse | null] = await Promise.all([
    settle(tokenInfo(env, p.mint)),
    settle(topHolders(env, p.mint, 11)),
  ]);
  const isRwa = !!p.rwa;
  const liquidityUsd = num(p.pool.reserve_in_usd);
  const input: FlagInput = info
    ? toFlagInput(info, holders, p.pool, isRwa)
    : {
        mintAuthority: null,
        freezeAuthority: null,
        isHoneypot: null,
        top10PctExLp: null,
        devHoldingPct: null,
        liquidityUsd,
        gtScore: null,
        onBondingCurve: false,
        isRwa,
      };
  const a = info?.data.attributes;
  const priceUsd = num(p.pool.base_token_price_usd);
  return {
    mint: p.mint,
    poolAddress: p.pool.address,
    deck,
    symbol: p.symbol,
    name: p.name,
    imageUrl: a?.image_url ?? p.imageUrl,
    priceUsd,
    change24hPct: num(p.pool.price_change_percentage?.h24),
    liquidityUsd,
    holders: a?.holders?.count ?? null,
    top10Pct: input.top10PctExLp,
    poolCreatedAt: p.pool.pool_created_at,
    gtScore: input.gtScore,
    flags: computeFlags(input),
    rwa:
      p.rwa && priceUsd != null
        ? {
            issuer: p.rwa.issuer,
            referencePriceUsd: p.rwa.referencePriceUsd,
            premiumPct: premiumPct(priceUsd, p.rwa.referencePriceUsd),
          }
        : null,
  };
}

export async function buildDeck(
  env: Env,
  deck: DeckId,
  cursor: string | null,
  filters: Dealbreakers,
): Promise<DeckPage> {
  const source = SOURCES[deck];
  const now = new Date();
  const cards: TokenCard[] = [];
  const seen = new Set<string>();
  let page = cursor && /^\d+$/.test(cursor) && Number(cursor) >= 1 ? Number(cursor) : 1;
  let next: number | null = page;

  for (let pulled = 0; pulled < MAX_SOURCE_PAGES && next != null && cards.length < PAGE_SIZE; pulled++) {
    page = next;
    const res = await source(env, page);
    next = res.nextPage;
    const fresh = res.pools.filter((p) => !seen.has(p.mint));
    fresh.forEach((p) => seen.add(p.mint));
    const enriched = await Promise.all(fresh.map((p) => enrich(env, deck, p)));
    for (const c of enriched) if (passesDealbreakers(c, filters, now)) cards.push(c);
  }
  return { cards: cards.slice(0, PAGE_SIZE), nextCursor: next == null ? null : String(next) };
}
