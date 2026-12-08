import type { TokenCard } from "@moonmatch/shared";
import { Hono } from "hono";
import { CoinGeckoError } from "../coingecko/client";
import {
  poolOhlcv,
  tokenPools,
  tokenTrades,
  topHolders,
  topTraders,
} from "../coingecko/endpoints";
import type { OhlcvTimeframe } from "../coingecko/types";
import { enrich } from "../deck/build";
import { parsePools } from "../deck/sources";
import type { AppEnv, Env } from "../env";
import { smartMoneyVerdict, type SmartMoney } from "./smartMoney";
import { kvPut } from "../kv";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TFS: OhlcvTimeframe[] = ["minute", "hour", "day"];
const TTL = { card: 60, chart: 300, holders: 120, trades: 60, smartMoney: 600 };

export const tokenRoutes = new Hono<AppEnv>();

tokenRoutes.use("/:mint/*", async (c, next) => {
  if (!BASE58.test(c.req.param("mint") ?? ""))
    return c.json({ error: "invalid mint" }, 400);
  await next();
});
tokenRoutes.use("/:mint", async (c, next) => {
  if (!BASE58.test(c.req.param("mint") ?? ""))
    return c.json({ error: "invalid mint" }, 400);
  await next();
});

tokenRoutes.onError((err, c) => {
  if (err instanceof CoinGeckoError)
    return c.json({ error: "upstream unavailable" }, 502);
  throw err;
});

/** Read-through KV cache. `compute` returns null to signal "do not cache" (e.g. degraded). */
export async function cached<T>(
  kv: KVNamespace,
  key: string,
  ttl: number,
  compute: () => Promise<{ value: T; cache: boolean }>,
): Promise<T> {
  const hit = await kv.get(key);
  if (hit) {
    try {
      return JSON.parse(hit) as T;
    } catch {
      // recompute
    }
  }
  const { value, cache } = await compute();
  if (cache)
    await kvPut(kv, key, JSON.stringify(value), { expirationTtl: ttl });
  return value;
}

const num = (v: string | number | null | undefined): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

tokenRoutes.get("/:mint", async (c) => {
  const mint = c.req.param("mint");
  const card = await cached<TokenCard | null>(
    c.env.CACHE,
    `token:card:${mint}`,
    TTL.card,
    async () => {
      const pools = parsePools(await tokenPools(c.env, mint)).filter(
        (p) => p.mint === mint,
      );
      if (pools.length === 0) return { value: null, cache: false };
      // Top pool is the most liquid. Deck is 'fresh' (simplification: RWA detection is deck-source specific).
      const { card, degraded } = await enrich(c.env, "fresh", pools[0]);
      return { value: card, cache: !degraded };
    },
  );
  if (!card) return c.json({ error: "token not found" }, 404);
  return c.json(card);
});

tokenRoutes.get("/:mint/chart", async (c) => {
  const mint = c.req.param("mint");
  const pool = c.req.query("pool");
  const tf = c.req.query("tf") as OhlcvTimeframe;
  if (!pool || !/^[A-Za-z0-9]{1,64}$/.test(pool))
    return c.json({ error: "invalid pool" }, 400);
  if (!TFS.includes(tf)) return c.json({ error: "invalid tf" }, 400);
  const body = await cached(
    c.env.CACHE,
    `token:chart:${mint}:${pool}:${tf}`,
    TTL.chart,
    async () => {
      const res = await poolOhlcv(c.env, pool, tf);
      const points = (res.data?.attributes?.ohlcv_list ?? [])
        .map((r) => ({ t: r[0], c: r[4] }))
        .sort((a, b) => a.t - b.t);
      return { value: { points }, cache: true };
    },
  );
  return c.json(body);
});

tokenRoutes.get("/:mint/holders", async (c) => {
  const mint = c.req.param("mint");
  const body = await cached(
    c.env.CACHE,
    `token:holders:${mint}`,
    TTL.holders,
    async () => {
      const res = await topHolders(c.env, mint, 10);
      const holders = (res.data?.attributes?.holders ?? [])
        .slice(0, 10)
        .map((h) => ({
          address: h.address,
          pct: num(h.percentage),
          label: h.label ?? null,
        }));
      return { value: { holders }, cache: true };
    },
  );
  return c.json(body);
});

tokenRoutes.get("/:mint/trades", async (c) => {
  const mint = c.req.param("mint");
  const body = await cached(
    c.env.CACHE,
    `token:trades:${mint}`,
    TTL.trades,
    async () => {
      const res = await tokenTrades(c.env, mint);
      const trades = (res.data ?? []).slice(0, 20).map((r) => ({
        t: r.attributes.block_timestamp,
        side: r.attributes.kind,
        usd: num(r.attributes.volume_in_usd),
        wallet: r.attributes.tx_from_address,
      }));
      return { value: { trades }, cache: true };
    },
  );
  return c.json(body);
});

export const getSmartMoney = (env: Env, mint: string) =>
  cached<SmartMoney>(
    env.CACHE,
    `token:smart:${mint}`,
    TTL.smartMoney,
    async () => {
      const res = await topTraders(env, mint);
      return {
        value: smartMoneyVerdict(res.data?.attributes?.traders ?? []),
        cache: true,
      };
    },
  );

tokenRoutes.get("/:mint/smart-money", async (c) =>
  c.json(await getSmartMoney(c.env, c.req.param("mint"))),
);
