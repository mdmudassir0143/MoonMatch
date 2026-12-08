import { cacheGetJson, cachePutJson } from "../cache";
import {
  WSOL_MINT,
  categoryPools,
  coinsListWithPlatforms,
  coinsMarkets,
  prefetchPools,
  newPools,
  rwaById,
  rwaMarkets,
  tokenPools,
  trendingPools,
} from "../coingecko/endpoints";
import type {
  PoolAttributes,
  PoolsResponse,
  RwaMarket,
  TokenAttributes,
} from "../coingecko/types";
import type { Env } from "../env";

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const EXCLUDED = new Set([WSOL_MINT, USDC_MINT, USDT_MINT]);

const MAX_PAGE = 10; // CoinGecko onchain list endpoints cap at page 10
const RWA_PER_PAGE = 5;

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

const nextOf = (page: number, hadData: boolean) =>
  hadData && page < MAX_PAGE ? page + 1 : null;

/** Resolve pool resources + included base tokens into flat records (Solana only). */
export function parsePools(res: PoolsResponse): PoolWithBaseToken[] {
  const tokens = new Map<string, TokenAttributes>();
  for (const inc of res.included ?? []) {
    if (inc.type === "token")
      tokens.set(inc.id, inc.attributes as TokenAttributes);
  }
  const out: PoolWithBaseToken[] = [];
  for (const p of res.data ?? []) {
    const baseId = p.relationships?.base_token?.data.id;
    if (!baseId || !baseId.startsWith("solana_")) continue;
    const t = tokens.get(baseId);
    const mint = t?.address ?? baseId.slice("solana_".length);
    out.push({
      pool: p.attributes,
      mint,
      symbol: t?.symbol ?? p.attributes.name.split("/")[0].trim(),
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
  const [a, b] = await Promise.allSettled([
    newPools(env, page),
    trendingPools(env, page),
  ]);
  if (a.status === "rejected" && b.status === "rejected") throw a.reason;
  const la = a.status === "fulfilled" ? parsePools(a.value) : [];
  const lb = b.status === "fulfilled" ? parsePools(b.value) : [];
  const merged: PoolWithBaseToken[] = [];
  for (let i = 0; i < Math.max(la.length, lb.length); i++) {
    if (la[i]) merged.push(la[i]);
    if (lb[i]) merged.push(lb[i]);
  }
  return {
    pools: dedupe(merged),
    nextPage: nextOf(page, merged.length > 0),
    cost: 2,
  };
}

// CoinGecko onchain category for AI-agent tokens (verified live 2026-12-08; the
// category list is paginated, so look it up by id instead of scanning page 1).
export const AI_CATEGORY_ID = "ai-agents";

export async function aiSource(env: Env, page: number): Promise<SourcePage> {
  const res = await categoryPools(env, AI_CATEGORY_ID, page);
  return {
    pools: dedupe(parsePools(res)),
    nextPage: nextOf(page, (res.data ?? []).length > 0),
    cost: 1,
  };
}

function marketList(res: unknown): RwaMarket[] {
  return Array.isArray(res)
    ? res
    : ((res as { data?: RwaMarket[] }).data ?? []);
}

async function rwaPools(
  env: Env,
  market: RwaMarket,
  cost: { n: number },
): Promise<PoolWithBaseToken[]> {
  if (!market.id) return [];
  const reference = market.tokenized_market_data?.current_price;
  if (typeof reference !== "number" || !(reference > 0)) return [];
  cost.n++;
  const detail = await rwaById(env, market.id);
  const out: PoolWithBaseToken[] = [];
  for (const t of detail.tokens ?? []) {
    const mint = t.platforms?.solana;
    if (!mint) continue;
    cost.n++;
    const found = parsePools(await tokenPools(env, mint)).find(
      (p) => p.mint === mint,
    );
    if (!found) continue; // no Solana pool for this token
    out.push({
      ...found,
      symbol: t.symbol?.toUpperCase() ?? found.symbol,
      name: t.name ?? found.name,
      rwa: {
        issuer: t.issuer_details?.name ?? "Unknown issuer",
        referencePriceUsd: reference,
      },
    });
  }
  return out;
}

export async function rwaSource(env: Env, page: number): Promise<SourcePage> {
  const all = marketList(await rwaMarkets(env));
  const slice = all.slice((page - 1) * RWA_PER_PAGE, page * RWA_PER_PAGE);
  const cost = { n: 1 }; // rwaMarkets
  const settled = await Promise.allSettled(
    slice.map((m) => rwaPools(env, m, cost)),
  );
  const pools = settled.flatMap((r) =>
    r.status === "fulfilled" ? r.value : [],
  );
  return {
    pools: dedupe(pools),
    nextPage: page * RWA_PER_PAGE < all.length ? page + 1 : null,
    cost: cost.n,
  };
}

// CoinGecko has no on-chain post-quantum category; the coins API category below is the closest list
// (36 coins, ~5 on Solana; verified live 2026-12-08).
export const PQ_CATEGORY_ID = "quantum-resistant";
const PQ_CACHE_KEY = "pq:coins";
const PQ_TTL = 86_400;
/** Each mint costs one tokenPools call plus two enrichment calls; 14 keeps a cold page under 45 calls. */
const PQ_MAX_MINTS = 14;
const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface PqCoin {
  id: string;
  symbol: string;
  name: string;
  mint: string;
}

/**
 * Quantum-resistant coins that have a Solana mint. The (large) coins/list body is parsed in memory and
 * never cached; only the resolved list is, for 24h. Failures and empty results are not cached.
 */
export async function resolvePqCoins(
  env: Env,
): Promise<{ coins: PqCoin[]; cost: number }> {
  const hit = await cacheGetJson<PqCoin[]>(env, PQ_CACHE_KEY);
  if (Array.isArray(hit)) return { coins: hit, cost: 0 };
  const [markets, list] = await Promise.all([
    coinsMarkets(env, PQ_CATEGORY_ID),
    coinsListWithPlatforms(env),
  ]);
  const inCategory = (Array.isArray(markets) ? markets : []).map((m) => m.id);
  const byId = new Map(
    (Array.isArray(list) ? list : []).map((c) => [c.id, c] as const),
  );
  const coins: PqCoin[] = [];
  for (const id of inCategory) {
    const c = byId.get(id);
    const mint = c?.platforms?.solana;
    if (!c || typeof mint !== "string" || !SOLANA_MINT.test(mint)) continue;
    coins.push({ id, symbol: c.symbol ?? id, name: c.name ?? id, mint });
  }
  if (coins.length > 0) await cachePutJson(env, PQ_CACHE_KEY, coins, PQ_TTL);
  return { coins, cost: 2 };
}

export async function pqSource(env: Env, _page: number): Promise<SourcePage> {
  let resolved: { coins: PqCoin[]; cost: number };
  try {
    resolved = await resolvePqCoins(env);
  } catch {
    return { pools: [], nextPage: null, cost: 2 };
  }
  const coins = resolved.coins.slice(0, PQ_MAX_MINTS);
  const cost = { n: resolved.cost };
  await prefetchPools(
    env,
    coins.map((c) => c.mint),
  );
  const settled = await Promise.allSettled(
    coins.map(async (coin): Promise<PoolWithBaseToken | null> => {
      cost.n++;
      const found = parsePools(await tokenPools(env, coin.mint)).find(
        (p) => p.mint === coin.mint,
      );
      return found
        ? { ...found, symbol: coin.symbol.toUpperCase(), name: coin.name }
        : null;
    }),
  );
  const pools = settled.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
  return { pools: dedupe(pools), nextPage: null, cost: cost.n };
}
