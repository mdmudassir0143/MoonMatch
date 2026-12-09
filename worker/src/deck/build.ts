import type {
  DeckId,
  DeckPage,
  Dealbreakers,
  TokenCard,
} from "@moonmatch/shared";
import {
  prefetchEnrichment,
  tokenInfo,
  topHolders,
} from "../coingecko/endpoints";
import type {
  PoolAttributes,
  TokenInfoResponse,
  TopHoldersResponse,
} from "../coingecko/types";
import type { Env } from "../env";
import { passesDealbreakers } from "./filters";
import { computeFlags, toFlagInput, type FlagInput } from "./flags";
import { premiumPct } from "./rwa";
import {
  aiSource,
  freshSource,
  pqSource,
  rwaSource,
  type PoolWithBaseToken,
  type SourcePage,
} from "./sources";

export const PAGE_SIZE = 20;
export const MAX_SOURCE_PAGES = 3;

const SOURCES: Record<DeckId, (env: Env, page: number) => Promise<SourcePage>> =
  {
    fresh: freshSource,
    ai: aiSource,
    rwa: rwaSource,
    pq: pqSource,
  };

function num(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** The pool's 24h volume and trade counts, from attributes the source call already returned (no extra fetch). */
export function marketFields(
  pool: Partial<Pick<PoolAttributes, "volume_usd" | "transactions">>,
): Pick<
  TokenCard,
  "volume24hUsd" | "buys24h" | "sells24h" | "buyers24h" | "sellers24h"
> {
  const tx = (pool.transactions?.h24 ?? null) as Record<
    string,
    unknown
  > | null;
  const count = (k: string) => {
    const v = tx?.[k];
    return typeof v === "number" || typeof v === "string" ? num(v) : null;
  };
  return {
    volume24hUsd: num(pool.volume_usd?.h24),
    buys24h: count("buys"),
    sells24h: count("sells"),
    buyers24h: count("buyers"),
    sellers24h: count("sellers"),
  };
}

const authority = (t: FlagInput["mintAuthority"]): TokenCard["mintAuthority"] =>
  t === "yes" ? "active" : t === "no" ? "revoked" : null;

async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export async function enrich(
  env: Env,
  deck: DeckId,
  p: PoolWithBaseToken,
): Promise<{ card: TokenCard; degraded: boolean }> {
  const [info, holders]: [TokenInfoResponse | null, TopHoldersResponse | null] =
    await Promise.all([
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
  const a = info?.data?.attributes;
  const priceUsd = num(p.pool.base_token_price_usd);
  const card: TokenCard = {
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
    mintAuthority: authority(input.mintAuthority),
    freezeAuthority: authority(input.freezeAuthority),
    honeypot: input.isHoneypot,
    ...marketFields(p.pool),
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
  return { card, degraded: !info || !holders };
}

export const FETCH_BUDGET = 45; // Workers Free plan allows 50 subrequests
export const ENRICH_CONCURRENCY = 3; // pools at once; each makes 2 fetches, so <= 6 in flight
const ENRICH_COST = 2;

export function parseCursor(cursor: string | null): {
  page: number;
  offset: number;
} {
  const m = cursor ? /^(\d+)(?:\.(\d+))?$/.exec(cursor) : null;
  const page = m ? Number(m[1]) : 1;
  return { page: page >= 1 ? page : 1, offset: m?.[2] ? Number(m[2]) : 0 };
}

export interface BuildResult {
  page: DeckPage;
  /** True when more than half of the enrichments failed upstream; do not cache. */
  degraded: boolean;
}

export async function buildDeckWithMeta(
  env: Env,
  deck: DeckId,
  cursor: string | null,
  filters: Dealbreakers,
): Promise<BuildResult> {
  const source = SOURCES[deck];
  const now = new Date();
  const cards: TokenCard[] = [];
  const seen = new Set<string>();
  let { page, offset } = parseCursor(cursor);
  let list: PoolWithBaseToken[] | null = null;
  let nextPage: number | null = null;
  let spent = 0;
  let pulled = 0;
  let enriched = 0;
  let failed = 0;
  let exhausted = false;

  while (cards.length < PAGE_SIZE) {
    if (!list) {
      if (
        pulled >= MAX_SOURCE_PAGES ||
        (pulled > 0 && spent + 2 * ENRICH_COST > FETCH_BUDGET)
      )
        break;
      const res = await source(env, page);
      pulled++;
      spent += res.cost;
      list = res.pools;
      nextPage = res.nextPage;
    }
    if (offset >= list.length) {
      if (nextPage == null) {
        exhausted = true;
        break;
      }
      page = nextPage;
      offset = 0;
      list = null;
      continue;
    }
    const n = Math.min(
      ENRICH_CONCURRENCY,
      PAGE_SIZE - cards.length,
      Math.floor((FETCH_BUDGET - spent) / ENRICH_COST),
      list.length - offset,
    );
    if (n < 1) break;
    const chunk = list.slice(offset, offset + n);
    offset += n;
    const todo = chunk.filter((p) => !seen.has(p.mint));
    todo.forEach((p) => seen.add(p.mint));
    spent += todo.length * ENRICH_COST;
    await prefetchEnrichment(
      env,
      todo.map((p) => p.mint),
    );
    const results = await Promise.all(todo.map((p) => enrich(env, deck, p)));
    for (const r of results) {
      enriched++;
      if (r.degraded) failed++;
      if (passesDealbreakers(r.card, filters, now)) cards.push(r.card);
    }
  }
  if (!exhausted && list && offset >= list.length) {
    // Page fully consumed: resume at the start of the next one (or finish).
    if (nextPage == null) exhausted = true;
    else {
      page = nextPage;
      offset = 0;
    }
  }
  return {
    page: { cards, nextCursor: exhausted ? null : `${page}.${offset}` },
    degraded: enriched > 0 && failed * 2 > enriched,
  };
}

export async function buildDeck(
  env: Env,
  deck: DeckId,
  cursor: string | null,
  filters: Dealbreakers,
): Promise<DeckPage> {
  return (await buildDeckWithMeta(env, deck, cursor, filters)).page;
}
