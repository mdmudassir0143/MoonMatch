import type { Env } from "../env";
import { cachePrefetch } from "../cache";
import { cgFetch, cgKey, type CgFetchOptions } from "./client";
import type {
  CategoriesResponse,
  CoinListEntry,
  CoinMarket,
  OhlcvResponse,
  OhlcvTimeframe,
  PoolsResponse,
  RwaByIdResponse,
  RwaMarketsResponse,
  TokenInfoResponse,
  TokenPricesResponse,
  TopHoldersResponse,
  TopTradersResponse,
  TradesResponse,
  WalletPnlResponse,
} from "./types";

const NET = "solana";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
const POOL_INCLUDE = "base_token,quote_token,dex";

// TTLs in seconds.
const TTL = {
  pools: 60,
  token: 300,
  holders: 300,
  ohlcv: 300,
  trades: 30,
  prices: 20,
  static: 3600,
  pnl: 300,
};

// https://docs.coingecko.com/reference/latest-pools-network
export const newPools = (env: Env, page = 1) =>
  cgFetch<PoolsResponse>(
    env,
    `/onchain/networks/${NET}/new_pools`,
    { include: POOL_INCLUDE, page: String(page) },
    TTL.pools,
  );

// https://docs.coingecko.com/reference/trending-pools-network
export const trendingPools = (env: Env, page = 1) =>
  cgFetch<PoolsResponse>(
    env,
    `/onchain/networks/${NET}/trending_pools`,
    { include: POOL_INCLUDE, page: String(page) },
    TTL.pools,
  );

// https://docs.coingecko.com/reference/token-info-contract-address
const infoPath = (mint: string) => `/onchain/networks/${NET}/tokens/${mint}/info`;
export const tokenInfo = (env: Env, mint: string) =>
  cgFetch<TokenInfoResponse>(env, infoPath(mint), {}, TTL.token);

const holdersPath = (mint: string) =>
  `/onchain/networks/${NET}/tokens/${mint}/top_holders`;
const holdersQuery = (n: number) => ({
  holders: String(Math.min(Math.max(n, 1), 40)),
});

/** Bulk-load the cache rows tokenInfo + topHolders(n) will read, in one query. */
export async function prefetchEnrichment(
  env: Env,
  mints: string[],
  holders = 11,
): Promise<void> {
  const keys = await Promise.all(
    mints.flatMap((m) => [
      cgKey(infoPath(m), {}),
      cgKey(holdersPath(m), holdersQuery(holders)),
    ]),
  );
  await cachePrefetch(env, keys);
}

// https://docs.coingecko.com/reference/top-token-holders-token-address (Solana max 40)
export const topHolders = (env: Env, mint: string, n = 10) =>
  cgFetch<TopHoldersResponse>(
    env,
    holdersPath(mint),
    holdersQuery(n),
    TTL.holders,
  );

// https://docs.coingecko.com/reference/pool-ohlcv-contract-address
export const poolOhlcv = (
  env: Env,
  pool: string,
  timeframe: OhlcvTimeframe = "hour",
  limit = 100,
) =>
  cgFetch<OhlcvResponse>(
    env,
    `/onchain/networks/${NET}/pools/${pool}/ohlcv/${timeframe}`,
    { limit: String(limit) },
    TTL.ohlcv,
  );

// https://docs.coingecko.com/reference/token-trades-contract-address
export const tokenTrades = (env: Env, mint: string) =>
  cgFetch<TradesResponse>(
    env,
    `/onchain/networks/${NET}/tokens/${mint}/trades`,
    {},
    TTL.trades,
  );

// https://docs.coingecko.com/reference/top-token-traders-token-address
// (note: this page's path param is `network_id`, not `network`)
export const topTraders = (env: Env, mint: string) =>
  cgFetch<TopTradersResponse>(
    env,
    `/onchain/networks/${NET}/tokens/${mint}/top_traders`,
    { traders: "10", sort: "realized_pnl_usd_desc" },
    TTL.holders,
  );

// https://docs.coingecko.com/reference/onchain-simple-price (batched, comma-separated addresses)
// Docs: up to 100 addresses per request (Analyst plan or above).
const PRICE_BATCH = 100;
const pricePath = (chunk: string[]) =>
  `/onchain/simple/networks/${NET}/token_price/${chunk.join(",")}`;
export async function tokenPrices(
  env: Env,
  mints: string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(mints)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += PRICE_BATCH)
    chunks.push(unique.slice(i, i + PRICE_BATCH));
  await cachePrefetch(
    env,
    await Promise.all(chunks.map((chunk) => cgKey(pricePath(chunk), {}))),
  );
  const results = await Promise.all(
    chunks.map((chunk) =>
      cgFetch<TokenPricesResponse>(
        env,
        pricePath(chunk),
        {},
        TTL.prices,
      ),
    ),
  );
  return Object.assign(
    {},
    ...results.map((r) => r.data?.attributes?.token_prices ?? {}),
  );
}

export interface PriceReserve {
  priceUsd: number | null;
  reserveUsd: number | null;
}
const num = (v: string | undefined): number | null => {
  const n = v === undefined || v === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

// Same endpoint as tokenPrices with include_total_reserve_in_usd=true: price and liquidity in one call.
export async function tokenPricesDetailed(
  env: Env,
  mints: string[],
  opts: CgFetchOptions = {},
): Promise<Record<string, PriceReserve>> {
  const unique = [...new Set(mints)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += PRICE_BATCH)
    chunks.push(unique.slice(i, i + PRICE_BATCH));
  await cachePrefetch(
    env,
    await Promise.all(
      chunks.map((chunk) =>
        cgKey(pricePath(chunk), { include_total_reserve_in_usd: "true" }),
      ),
    ),
  );
  const results = await Promise.all(
    chunks.map((chunk) =>
      cgFetch<TokenPricesResponse>(
        env,
        pricePath(chunk),
        { include_total_reserve_in_usd: "true" },
        TTL.prices,
        opts,
      ),
    ),
  );
  const out: Record<string, PriceReserve> = {};
  for (const r of results) {
    const a = r.data?.attributes;
    if (!a) continue;
    for (const [mint, price] of Object.entries(a.token_prices ?? {})) {
      out[mint] = {
        priceUsd: num(price),
        reserveUsd: num(a.total_reserve_in_usd?.[mint]),
      };
    }
  }
  return out;
}

// https://docs.coingecko.com/reference/categories-list
export const categories = (env: Env) =>
  cgFetch<CategoriesResponse>(env, "/onchain/categories", {}, TTL.static);

// https://docs.coingecko.com/reference/pools-category
export const categoryPools = (env: Env, id: string, page = 1) =>
  cgFetch<PoolsResponse>(
    env,
    `/onchain/categories/${id}/pools`,
    { include: POOL_INCLUDE, page: String(page), sort: "h24_volume_usd_desc" },
    TTL.pools,
  );

// https://docs.coingecko.com/reference/rwas-markets
export const rwaMarkets = (env: Env) =>
  cgFetch<RwaMarketsResponse>(env, "/rwas/markets", {}, TTL.static);

// https://docs.coingecko.com/reference/rwas-id
export const rwaById = (env: Env, id: string) =>
  cgFetch<RwaByIdResponse>(
    env,
    `/rwas/${id}`,
    { tokens: "true", tokenized_market_data: "true" },
    TTL.static,
  );

// https://docs.coingecko.com/reference/top-pools-by-token-address (sorted by liquidity)
const poolsPath = (mint: string) => `/onchain/networks/${NET}/tokens/${mint}/pools`;
const POOLS_QUERY = { include: POOL_INCLUDE };
export const tokenPools = (env: Env, mint: string) =>
  cgFetch<PoolsResponse>(env, poolsPath(mint), POOLS_QUERY, TTL.pools);

// https://docs.coingecko.com/reference/coins-markets (market-cap order; used for the quantum-resistant category)
export const coinsMarkets = (env: Env, category: string) =>
  cgFetch<CoinMarket[]>(
    env,
    '/coins/markets',
    { vs_currency: 'usd', category, per_page: '250' },
    TTL.static,
    { cache: false },
  );

// https://docs.coingecko.com/reference/coins-list (several MB with platforms: parsed in memory, never cached)
export const coinsListWithPlatforms = (env: Env) =>
  cgFetch<CoinListEntry[]>(env, '/coins/list', { include_platform: 'true' }, TTL.static, {
    cache: false,
  });

/** Bulk-load the cache rows tokenPools(mint) will read, in one query. */
export async function prefetchPools(env: Env, mints: string[]): Promise<void> {
  await cachePrefetch(
    env,
    await Promise.all(mints.map((m) => cgKey(poolsPath(m), POOLS_QUERY))),
  );
}

// https://docs.coingecko.com/reference/wallet-pnl (Analyst plan and above)
export const walletPnl = (env: Env, wallet: string) =>
  cgFetch<WalletPnlResponse>(
    env,
    `/onchain/wallets/${wallet}/pnl`,
    { networks: NET },
    TTL.pnl,
  );

export async function solPriceUsd(env: Env): Promise<number> {
  const prices = await tokenPrices(env, [WSOL_MINT]);
  return Number(prices[WSOL_MINT]);
}
