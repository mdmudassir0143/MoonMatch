import { tokenPools, tokenTrades } from '../coingecko/endpoints';
import { enrich } from '../deck/build';
import { parsePools } from '../deck/sources';
import type { Env } from '../env';
import { cached, getSmartMoney } from '../token/routes';

export interface DataPack {
  symbol: string;
  name: string;
  priceUsd: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  liquidityUsd: number | null;
  poolAgeHours: number | null;
  holders: number | null;
  top10Pct: number | null;
  /** Labels of red-tone flags only. */
  flags: string[];
  /** Labels of green and info flags. */
  otherSignals: string[];
  smartMoney: string;
  trades24h: { buys: number; sells: number; buyUsd: number; sellUsd: number };
  rwa: { issuer: string; referencePriceUsd: number; premiumPct: number } | null;
}

const TTL = 120;
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export class TokenNotFound extends Error {}

async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export async function buildDataPack(env: Env, mint: string): Promise<DataPack> {
  return cached<DataPack>(env.CACHE, `chat:pack:${mint}`, TTL, async () => {
    const pools = parsePools(await tokenPools(env, mint)).filter((p) => p.mint === mint);
    if (pools.length === 0) throw new TokenNotFound(mint);
    const [{ card, degraded }, trades, smart] = await Promise.all([
      enrich(env, 'fresh', pools[0]),
      settle(tokenTrades(env, mint)),
      settle(getSmartMoney(env, mint)),
    ]);
    const t = { buys: 0, sells: 0, buyUsd: 0, sellUsd: 0 };
    for (const r of trades?.data ?? []) {
      if (r.attributes.kind === 'buy') {
        t.buys++;
        t.buyUsd += num(r.attributes.volume_in_usd);
      } else {
        t.sells++;
        t.sellUsd += num(r.attributes.volume_in_usd);
      }
    }
    const created = card.poolCreatedAt ? Date.parse(card.poolCreatedAt) : NaN;
    const value: DataPack = {
      symbol: card.symbol,
      name: card.name,
      priceUsd: card.priceUsd,
      change24hPct: card.change24hPct,
      change7dPct: null, // CoinGecko pool data exposes at most h24
      liquidityUsd: card.liquidityUsd,
      poolAgeHours: Number.isFinite(created) ? Math.max(0, Math.round((Date.now() - created) / 3600e3)) : null,
      holders: card.holders,
      top10Pct: card.top10Pct,
      flags: card.flags.filter((f) => f.tone === 'red').map((f) => f.label),
      otherSignals: card.flags.filter((f) => f.tone !== 'red').map((f) => f.label),
      smartMoney: smart?.label ?? 'unknown',
      trades24h: t,
      rwa: card.rwa,
    };
    return { value, cache: !degraded };
  });
}
