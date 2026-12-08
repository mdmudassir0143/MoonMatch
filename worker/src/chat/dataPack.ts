import { tokenPools, tokenTrades } from '../coingecko/endpoints';
import { enrich } from '../deck/build';
import { parsePools } from '../deck/sources';
import type { Env } from '../env';
import { cached, getSmartMoney } from '../token/routes';
import { roundForPrompt as r } from './round';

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
  return cached<DataPack>(env, `chat:pack:${mint}`, TTL, async () => {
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
      priceUsd: r(card.priceUsd, 'price'),
      change24hPct: r(card.change24hPct, 'pct'),
      change7dPct: null, // CoinGecko pool data exposes at most h24
      liquidityUsd: r(card.liquidityUsd, 'usd'),
      poolAgeHours: Number.isFinite(created) ? Math.max(0, Math.round((Date.now() - created) / 3600e3)) : null,
      holders: r(card.holders, 'int'),
      top10Pct: r(card.top10Pct, 'pct'),
      flags: card.flags.filter((f) => f.tone === 'red').map((f) => f.label),
      otherSignals: card.flags.filter((f) => f.tone !== 'red').map((f) => f.label),
      smartMoney: smart?.label ?? 'unknown',
      trades24h: {
        buys: t.buys,
        sells: t.sells,
        buyUsd: r(t.buyUsd, 'usd') ?? 0,
        sellUsd: r(t.sellUsd, 'usd') ?? 0,
      },
      rwa: card.rwa
        ? {
            issuer: card.rwa.issuer,
            referencePriceUsd: r(card.rwa.referencePriceUsd, 'price') ?? 0,
            premiumPct: r(card.rwa.premiumPct, 'pct') ?? 0,
          }
        : null,
    };
    return { value, cache: !degraded };
  });
}
