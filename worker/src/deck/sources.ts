import { WSOL_MINT, categories, categoryPools, newPools, rwaById, rwaMarkets, tokenPools, trendingPools } from '../coingecko/endpoints';
import type { PoolAttributes, PoolsResponse, RwaMarket, TokenAttributes } from '../coingecko/types';
import type { Env } from '../env';
import { kvPut } from '../kv';

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const EXCLUDED = new Set([WSOL_MINT, USDC_MINT, USDT_MINT]);

const MAX_PAGE = 10; // CoinGecko onchain list endpoints cap at page 10
const RWA_PER_PAGE = 5;
const AI_CATEGORY_KEY = 'deck:ai-category';
const AI_CATEGORY_TTL = 24 * 3600;

export interface PoolWithBaseToken {
  pool: PoolAttributes;
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  rwa?: { issuer: string; referencePriceUsd: number };
}
export interface SourcePage {
  pools: PoolWithBaseToken[];
  nextPage: number | null;
  /** Conservative count of upstream cgFetch calls made (cache hits not discounted). */
  cost: number;
}

const nextOf = (page: number, hadData: boolean) => (hadData && page < MAX_PAGE ? page + 1 : null);

/** Resolve pool resources + included base tokens into flat records (Solana only). */
export function parsePools(res: PoolsResponse): PoolWithBaseToken[] {
  const tokens = new Map<string, TokenAttributes>();
  for (const inc of res.included ?? []) {
    if (inc.type === 'token') tokens.set(inc.id, inc.attributes as TokenAttributes);
  }
  const out: PoolWithBaseToken[] = [];
  for (const p of res.data ?? []) {
    const baseId = p.relationships?.base_token?.data.id;
    if (!baseId || !baseId.startsWith('solana_')) continue;
    const t = tokens.get(baseId);
    const mint = t?.address ?? baseId.slice('solana_'.length);
    out.push({
      pool: p.attributes,
      mint,
      symbol: t?.symbol ?? p.attributes.name.split('/')[0].trim(),
      name: t?.name ?? t?.symbol ?? mint,
      imageUrl: t?.image_url ?? null,
    });
  }
  return out;
}

function dedupe(pools: PoolWithBaseToken[]): PoolWithBaseToken[] {
  const seen = new Set<string>();
  return pools.filter((p) => {
    if (EXCLUDED.has(p.mint) || seen.has(p.mint)) return false;
    seen.add(p.mint);
    return true;
  });
}

export async function freshSource(env: Env, page: number): Promise<SourcePage> {
  const [a, b] = await Promise.allSettled([newPools(env, page), trendingPools(env, page)]);
  if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
  const la = a.status === 'fulfilled' ? parsePools(a.value) : [];
  const lb = b.status === 'fulfilled' ? parsePools(b.value) : [];
  const merged: PoolWithBaseToken[] = [];
  for (let i = 0; i < Math.max(la.length, lb.length); i++) {
    if (la[i]) merged.push(la[i]);
    if (lb[i]) merged.push(lb[i]);
  }
  return { pools: dedupe(merged), nextPage: nextOf(page, merged.length > 0), cost: 2 };
}

async function aiCategoryId(env: Env): Promise<{ id: string | null; cost: number }> {
  const cached = await env.CACHE.get(AI_CATEGORY_KEY);
  if (cached) return { id: cached, cost: 0 };
  const res = await categories(env);
  const hit = res.data.find(
    (c) => c.id.toLowerCase().includes('ai-agent') || c.attributes.name.toLowerCase().replace(/\s+/g, '-').includes('ai-agent'),
  );
  if (!hit) return { id: null, cost: 1 };
  await kvPut(env.CACHE, AI_CATEGORY_KEY, hit.id, { expirationTtl: AI_CATEGORY_TTL });
  return { id: hit.id, cost: 1 };
}

export async function aiSource(env: Env, page: number): Promise<SourcePage> {
  const { id, cost } = await aiCategoryId(env);
  if (!id) return { pools: [], nextPage: null, cost };
  const res = await categoryPools(env, id, page);
  return { pools: dedupe(parsePools(res)), nextPage: nextOf(page, (res.data ?? []).length > 0), cost: cost + 1 };
}

function marketList(res: unknown): RwaMarket[] {
  return Array.isArray(res) ? res : ((res as { data?: RwaMarket[] }).data ?? []);
}

async function rwaPools(env: Env, market: RwaMarket, cost: { n: number }): Promise<PoolWithBaseToken[]> {
  if (!market.id) return [];
  const reference = market.tokenized_market_data?.current_price;
  if (typeof reference !== 'number' || !(reference > 0)) return [];
  cost.n++;
  const detail = await rwaById(env, market.id);
  const out: PoolWithBaseToken[] = [];
  for (const t of detail.tokens ?? []) {
    const mint = t.platforms?.solana;
    if (!mint) continue;
    cost.n++;
    const found = parsePools(await tokenPools(env, mint)).find((p) => p.mint === mint);
    if (!found) continue; // no Solana pool for this token
    out.push({
      ...found,
      symbol: t.symbol?.toUpperCase() ?? found.symbol,
      name: t.name ?? found.name,
      rwa: { issuer: t.issuer_details?.name ?? 'Unknown issuer', referencePriceUsd: reference },
    });
  }
  return out;
}

export async function rwaSource(env: Env, page: number): Promise<SourcePage> {
  const all = marketList(await rwaMarkets(env));
  const slice = all.slice((page - 1) * RWA_PER_PAGE, page * RWA_PER_PAGE);
  const cost = { n: 1 }; // rwaMarkets
  const settled = await Promise.allSettled(slice.map((m) => rwaPools(env, m, cost)));
  const pools = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  return { pools: dedupe(pools), nextPage: page * RWA_PER_PAGE < all.length ? page + 1 : null, cost: cost.n };
}
