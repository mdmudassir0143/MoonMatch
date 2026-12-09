import { env } from "cloudflare:test";
import {
  DEFAULT_DEALBREAKERS,
  type Dealbreakers,
  type DeckPage,
} from "@moonmatch/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signJwt } from "../src/auth/jwt";
import { buildDeck } from "../src/deck/build";
import { premiumPct } from "../src/deck/rwa";
import { USDC_MINT } from "../src/deck/sources";
import type { Env } from "../src/env";
import { app } from "../src/index";
import { cacheWritesFail, countQueries, withCacheWriteHook } from './cache-env';

const e = env as unknown as Env;
const SOL = "So11111111111111111111111111111111111111112";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const mintOf = (n: string) => `Mint${n}`.padEnd(44, "x");

function pool(
  mint: string,
  o: { liq?: string; price?: string; vol?: unknown; tx?: unknown } = {},
) {
  return {
    id: `solana_pool${mint}`,
    type: "pool",
    attributes: {
      address: `pool${mint}`,
      name: `${mint.slice(0, 6)} / SOL`,
      pool_created_at: "2026-12-01T00:00:00Z",
      base_token_price_usd: o.price ?? "1.5",
      quote_token_price_usd: "150",
      fdv_usd: "1000000",
      market_cap_usd: null,
      reserve_in_usd: o.liq ?? "50000",
      price_change_percentage: { h24: "3.2" },
      volume_usd: o.vol ?? {},
      transactions: o.tx ?? {},
    },
    relationships: {
      base_token: { data: { id: `solana_${mint}`, type: "token" } },
    },
  };
}
const token = (mint: string, symbol = mint.slice(0, 5)) => ({
  id: `solana_${mint}`,
  type: "token",
  attributes: {
    address: mint,
    name: `Name ${symbol}`,
    symbol,
    image_url: "https://img/x.png",
  },
});
const poolsRes = (
  mints: string[],
  o: { liq?: string; vol?: unknown; tx?: unknown } = {},
) => ({
  data: mints.map((m) => pool(m, o)),
  included: mints.map((m) => token(m)),
});
const infoRes = (mint: string, attrs: Record<string, unknown> = {}) => ({
  data: {
    id: `solana_${mint}`,
    type: "token",
    attributes: {
      address: mint,
      name: "n",
      symbol: "s",
      gt_score: 80,
      holders: { count: 1234 },
      mint_authority: "no",
      freeze_authority: "no",
      is_honeypot: "no",
      ...attrs,
    },
  },
});
const holdersRes = {
  data: {
    id: "h",
    type: "h",
    attributes: { last_updated_at: "", holders: [] },
  },
};

type Routes = Record<string, (url: URL) => Response>;
let routes: Routes;
let fetchMock: ReturnType<typeof vi.fn>;
let calls: string[];
beforeEach(() => {
  routes = {};
  calls = [];
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/api/v3", "");
    calls.push(`${path}?${url.searchParams}`);
    for (const [pat, fn] of Object.entries(routes))
      if (new RegExp(pat).test(path)) return fn(url);
    if (/\/info$/.test(path)) return json(infoRes(path.split("/")[5]));
    if (/\/top_holders$/.test(path)) return json(holdersRes);
    return json({ error: "unrouted" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const failCacheWrites = (): Env => cacheWritesFail(e);

const pageCalls = (re: RegExp) => calls.filter((c) => re.test(c));

describe("premiumPct", () => {
  it("computes rounded percent premium", () => {
    expect(premiumPct(101, 100)).toBe(1);
    expect(premiumPct(99.5, 100)).toBe(-0.5);
    expect(premiumPct(100.123, 100)).toBe(0.12);
  });
});

describe("fresh deck", () => {
  it("interleaves new+trending, dedupes by mint and excludes SOL/USDC/USDT", async () => {
    const [a, b, c] = [mintOf("a"), mintOf("b"), mintOf("c")];
    routes["/new_pools$"] = () => json(poolsRes([a, SOL, b]));
    routes["/trending_pools$"] = () => json(poolsRes([USDC_MINT, b, c]));
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards.map((x) => x.mint)).toEqual([a, b, c]);
    expect(page.cards[0]).toMatchObject({
      deck: "fresh",
      gtScore: 80,
      holders: 1234,
      rwa: null,
      priceUsd: 1.5,
      mintAuthority: "revoked",
      freezeAuthority: "revoked",
      honeypot: "no",
    });
    // <20 cards, so it keeps pulling up to 3 source pages; next cursor is page 4
    expect(page.nextCursor).toBe("4.0");
  });

  it("carries the pool's 24h volume and trade counts", async () => {
    const a = mintOf("a");
    routes["/new_pools$"] = () =>
      json(
        poolsRes([a], {
          vol: { h1: "10", h24: "1834567.25" },
          tx: { h24: { buys: 140, sells: 160, buyers: 90, sellers: 70 } },
        }),
      );
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards[0]).toMatchObject({
      volume24hUsd: 1834567.25,
      buys24h: 140,
      sells24h: 160,
      buyers24h: 90,
      sellers24h: 70,
    });
  });

  it("nulls the 24h market fields when the pool has none or junk", async () => {
    const [a, b] = [mintOf("a"), mintOf("b")];
    routes["/new_pools$"] = () =>
      json({
        data: [
          pool(a),
          pool(b, {
            vol: { h24: "not a number" },
            tx: { h24: { buys: "12", sells: null, buyers: "x" } },
          }),
        ],
        included: [token(a), token(b)],
      });
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards[0]).toMatchObject({
      volume24hUsd: null,
      buys24h: null,
      sells24h: null,
      buyers24h: null,
      sellers24h: null,
    });
    expect(page.cards[1]).toMatchObject({
      volume24hUsd: null,
      buys24h: 12,
      sells24h: null,
      buyers24h: null,
      sellers24h: null,
    });
  });

  it("maps active authorities, honeypot yes / unknown and missing values exactly", async () => {
    const [a, b, c] = [mintOf("a"), mintOf("b"), mintOf("c")];
    routes["/new_pools$"] = () => json(poolsRes([a, b, c]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    routes["/info$"] = (u) => {
      const mint = u.pathname.replace("/api/v3", "").split("/")[5];
      if (mint === a)
        return json(
          infoRes(a, {
            mint_authority: "yes",
            freeze_authority: "yes",
            is_honeypot: "yes",
          }),
        );
      if (mint === b) return json(infoRes(b, { is_honeypot: "unknown" }));
      return json(
        infoRes(c, {
          mint_authority: null,
          freeze_authority: undefined,
          is_honeypot: null,
        }),
      );
    };
    const page = await buildDeck(e, "fresh", null, {
      ...DEFAULT_DEALBREAKERS,
      hideMintAuthority: false,
      hideFreezeAuthority: false,
      hideHoneypots: false,
    });
    const by = Object.fromEntries(page.cards.map((x) => [x.mint, x]));
    expect(by[a]).toMatchObject({
      mintAuthority: "active",
      freezeAuthority: "active",
      honeypot: "yes",
    });
    expect(by[b]).toMatchObject({
      mintAuthority: "revoked",
      freezeAuthority: "revoked",
      honeypot: "unknown",
    });
    expect(by[c]).toMatchObject({
      mintAuthority: null,
      freezeAuthority: null,
      honeypot: null,
    });
  });

  it("keeps the card with null fields when token info 500s", async () => {
    const a = mintOf("a");
    routes["/new_pools$"] = () => json(poolsRes([a]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    routes["/info$"] = () => json({}, 500);
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards).toHaveLength(1);
    expect(page.cards[0]).toMatchObject({
      mint: a,
      gtScore: null,
      holders: null,
      top10Pct: null,
      mintAuthority: null,
      freezeAuthority: null,
      honeypot: null,
    });
  });

  it("pulls extra pages when filters remove most cards, but never more than 3", async () => {
    let n = 0;
    const gen = () =>
      poolsRes([mintOf(`p${n++}`), mintOf(`p${n++}`)], { liq: "100" });
    routes["/new_pools$"] = () => json(gen());
    routes["/trending_pools$"] = () => json({ data: [], included: [] });
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS); // min liq 10k filters all
    expect(page.cards).toHaveLength(0);
    expect(pageCalls(/new_pools/)).toHaveLength(3);
    expect(page.nextCursor).toBe("4.0");
  });

  it("starts from the given cursor", async () => {
    routes["/new_pools$"] = () => json(poolsRes([mintOf("a")]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const page = await buildDeck(e, "fresh", "5", DEFAULT_DEALBREAKERS);
    expect(pageCalls(/new_pools/)[0]).toContain("page=5");
    expect(page.nextCursor).toBe("8.0"); // pages 5,6,7 pulled
  });
});

describe("cursor, budget and concurrency", () => {
  const many = (prefix: string, n: number, o: { liq?: string } = {}) =>
    poolsRes(
      Array.from({ length: n }, (_, i) => mintOf(`${prefix}${i}`)),
      o,
    );

  it("loses no cards across two pages and returns each pool exactly once", async () => {
    routes["/new_pools$"] = (u) =>
      json(
        u.searchParams.get("page") === "1"
          ? many("a", 30)
          : u.searchParams.get("page") === "2"
            ? many("b", 10)
            : { data: [] },
      );
    routes["/trending_pools$"] = () => json({ data: [], included: [] });
    const p1 = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(p1.cards).toHaveLength(20);
    expect(p1.nextCursor).toBe("1.20");
    const p2 = await buildDeck(e, "fresh", p1.nextCursor, DEFAULT_DEALBREAKERS);
    expect(p2.cards).toHaveLength(20);
    const all = [...p1.cards, ...p2.cards].map((c) => c.mint);
    expect(new Set(all).size).toBe(40);
    expect(all.sort()).toEqual(
      [
        ...Array.from({ length: 30 }, (_, i) => mintOf(`a${i}`)),
        ...Array.from({ length: 10 }, (_, i) => mintOf(`b${i}`)),
      ].sort(),
    );
  });

  it("accepts the legacy plain page cursor as offset 0", async () => {
    routes["/new_pools$"] = () => json(many("a", 2));
    routes["/trending_pools$"] = () => json({ data: [], included: [] });
    await buildDeck(e, "fresh", "2", DEFAULT_DEALBREAKERS);
    expect(pageCalls(/new_pools/)[0]).toContain("page=2");
  });

  it("never has more than 6 upstream fetches in flight", async () => {
    routes["/new_pools$"] = (u) =>
      json(u.searchParams.get("page") === "1" ? many("a", 20) : { data: [] });
    routes["/trending_pools$"] = () => json({ data: [], included: [] });
    let inflight = 0;
    let max = 0;
    const inner = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      inflight++;
      max = Math.max(max, inflight);
      await new Promise((r) => setTimeout(r, 3));
      try {
        return await inner(input);
      } finally {
        inflight--;
      }
    });
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards).toHaveLength(20);
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThanOrEqual(6);
  });

  it("never makes more than 45 upstream calls per request and resumes where it stopped", async () => {
    routes["/new_pools$"] = (u) =>
      json(
        u.searchParams.get("page") === "1"
          ? many("a", 40, { liq: "100" })
          : { data: [] },
      );
    routes["/trending_pools$"] = () => json({ data: [], included: [] });
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS); // all filtered out
    expect(page.cards).toHaveLength(0);
    expect(calls.length).toBeLessThanOrEqual(45);
    const m = /^1\.(\d+)$/.exec(page.nextCursor!);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(15);
    expect(Number(m![1])).toBeLessThan(40);
  });
});

describe("ai deck", () => {
  it("uses the ai-agents category directly and keeps only solana pools", async () => {
    const a = mintOf("a");
    let listed = false;
    routes["/onchain/categories$"] = () => {
      listed = true;
      return json({ data: [] });
    };
    routes["/categories/ai-agents/pools$"] = () => {
      const r = poolsRes([a]);
      r.data.push({
        ...pool("0xeth"),
        relationships: {
          base_token: { data: { id: "eth_0xeth", type: "token" } },
        },
      });
      return json(r);
    };
    const page = await buildDeck(e, "ai", null, DEFAULT_DEALBREAKERS);
    expect(page.cards.map((c) => c.mint)).toEqual([a]);
    expect(page.cards[0].deck).toBe("ai");
    expect(listed).toBe(false);
    expect(
      calls.some(
        (c) =>
          c.includes("/categories/ai-agents/pools?") &&
          c.includes("sort=h24_volume_usd_desc"),
      ),
    ).toBe(true);
  });
  it("still builds when cache writes fail", async () => {
    routes["/categories/ai-agents/pools$"] = () =>
      json(poolsRes([mintOf("k")]));
    const page = await buildDeck(
      failCacheWrites(),
      "ai",
      null,
      DEFAULT_DEALBREAKERS,
    );
    expect(page.cards).toHaveLength(1);
  });
});

describe("upstream bodies without data", () => {
  it("builds cards when top_holders and info return 200 with no data object", async () => {
    const a = mintOf("nodata");
    routes["/new_pools$"] = () => json(poolsRes([a]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    routes["/top_holders$"] = () => json({ status: { error_code: 0 } });
    routes["/info$"] = () => json({});
    const page = await buildDeck(e, "fresh", null, DEFAULT_DEALBREAKERS);
    expect(page.cards.map((c) => c.mint)).toEqual([a]);
  });
});

describe("rwa deck", () => {
  it("maps RWAs with a Solana pool to cards with issuer + premium, issuer controls instead of red flags", async () => {
    const m = mintOf("nvda");
    routes["/rwas/markets$"] = () =>
      json([
        {
          id: "nvidia",
          symbol: "nvda",
          name: "Nvidia",
          asset_type: "stock",
          tokenized_market_data: { current_price: 100 },
        },
        {
          id: "nosol",
          symbol: "x",
          name: "X",
          asset_type: "stock",
          tokenized_market_data: { current_price: 10 },
        },
      ]);
    routes["/rwas/nvidia$"] = () =>
      json({
        id: "nvidia",
        tokens: [
          {
            id: "nvdax",
            symbol: "nvdax",
            name: "Nvidia xStock",
            platforms: { solana: m },
            issuer_details: { name: "Backed" },
          },
        ],
      });
    routes["/rwas/nosol$"] = () =>
      json({
        id: "nosol",
        tokens: [{ id: "xe", platforms: { ethereum: "0x1" } }],
      });
    routes[`/tokens/${m}/pools$`] = () =>
      json(
        poolsRes([m], {
          liq: "500000",
          vol: { h24: "250000" },
          tx: { h24: { buys: 40, sells: 30, buyers: 20, sellers: 15 } },
        }),
      );
    routes["/info$"] = () =>
      json(infoRes(m, { mint_authority: "yes", freeze_authority: "yes" }));
    const page = await buildDeck(e, "rwa", null, DEFAULT_DEALBREAKERS);
    expect(page.cards).toHaveLength(1);
    const card = page.cards[0];
    expect(card.rwa).toEqual({
      issuer: "Backed",
      referencePriceUsd: 100,
      premiumPct: -98.5,
    });
    expect(card).toMatchObject({
      volume24hUsd: 250000,
      buys24h: 40,
      sells24h: 30,
      buyers24h: 20,
      sellers24h: 15,
    });
    expect(card.flags.map((f) => f.id)).toContain("issuer_controls");
    expect(card.flags.map((f) => f.id)).not.toContain("mint_authority");
    expect(card.flags.map((f) => f.id)).not.toContain("freeze_authority");
    expect(page.nextCursor).toBeNull();
  });
});

describe("GET /deck", () => {
  const b64url = (o: unknown) =>
    btoa(JSON.stringify(o))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const get = async (qs: string, auth = true) =>
    app.request(
      `/deck?${qs}`,
      {
        headers: auth
          ? { authorization: `Bearer ${await signJwt(e, "WalletXYZ")}` }
          : {},
      },
      e,
    );

  it("401 without a token", async () => {
    expect((await get("deck=fresh", false)).status).toBe(401);
  });

  it("still returns 200 with cards when cache writes fail", async () => {
    routes["/new_pools$"] = () =>
      json(poolsRes([mintOf("kv1"), mintOf("kv2")]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const res = await app.request(
      "/deck?deck=fresh&cursor=9",
      { headers: { authorization: `Bearer ${await signJwt(e, "WalletXYZ")}` } },
      failCacheWrites(),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as DeckPage).cards).toHaveLength(2);
  });

  it("write volume: one ~20-card page writes each cache key at most once and stays bounded", async () => {
    const mints = Array.from({ length: 20 }, (_, i) => mintOf(`w${i}`));
    routes["/new_pools$"] = () => json(poolsRes(mints));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const writes: string[] = [];
    const spyEnv = withCacheWriteHook(e, (k) => {
      writes.push(k);
    });
    const res = await app.request(
      "/deck?deck=fresh&cursor=7",
      { headers: { authorization: `Bearer ${await signJwt(e, "WalletXYZ")}` } },
      spyEnv,
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as DeckPage).cards.length).toBeGreaterThanOrEqual(15);
    console.log(`cache writes for one deck page: ${writes.length}`);
    expect(new Set(writes).size).toBe(writes.length);
    expect(writes.length).toBeLessThanOrEqual(50);
  });

  it("D1 query budget: a cold 20-card /deck request stays well under the 50-queries-per-invocation cap", async () => {
    const mints = Array.from({ length: 20 }, (_, i) => mintOf(`q${i}`));
    routes["/new_pools$"] = () => json(poolsRes(mints));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const q = countQueries(e);
    const res = await app.request(
      "/deck?deck=fresh&cursor=5",
      { headers: { authorization: `Bearer ${await signJwt(e, "WalletXYZ")}` } },
      q.env,
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as DeckPage).cards.length).toBeGreaterThanOrEqual(15);
    console.log(`D1 queries for cold 20-card deck: ${q.count()}`);
    expect(q.count()).toBeLessThanOrEqual(25);
    // everything written lands in exactly one batch
    expect(q.sqls.filter((s) => s.startsWith("batch(")).length).toBe(1);
  });

  it("400 on bad deck, cursor or filters", async () => {
    expect((await get("deck=nope")).status).toBe(400);
    expect((await get("deck=fresh&cursor=abc")).status).toBe(400);
    expect((await get("deck=fresh&filters=%25%25")).status).toBe(400);
    expect(
      (await get(`deck=fresh&filters=${b64url({ minLiquidityUsd: "lots" })}`))
        .status,
    ).toBe(400);
  });

  it("does not cache a page when most enrichments fail", async () => {
    routes["/new_pools$"] = () => json(poolsRes([mintOf("a"), mintOf("b")]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    routes["/info$"] = () => json({}, 500);
    routes["/top_holders$"] = () => json({}, 500);
    const r1 = await get("deck=fresh");
    expect(r1.status).toBe(200);
    expect(((await r1.json()) as DeckPage).cards).toHaveLength(2);
    const before = fetchMock.mock.calls.length;
    await get("deck=fresh");
    expect(fetchMock.mock.calls.length).toBeGreaterThan(before);
  });

  it("ignores unknown filter keys when building the cache key", async () => {
    routes["/new_pools$"] = () => json(poolsRes([mintOf("a")]));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    await get(`deck=fresh&filters=${b64url({ ...DEFAULT_DEALBREAKERS })}`);
    const before = fetchMock.mock.calls.length;
    const res = await get(
      `deck=fresh&filters=${b64url({ ...DEFAULT_DEALBREAKERS, junk1: "x" })}`,
    );
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("returns a DeckPage, applies decoded filters, and caches 60s", async () => {
    routes["/new_pools$"] = () =>
      json(poolsRes([mintOf("a")], { liq: "50000" }));
    routes["/trending_pools$"] = () => json(poolsRes([]));
    const filters: Dealbreakers = {
      ...DEFAULT_DEALBREAKERS,
      minLiquidityUsd: 100000,
    };
    const strict = (await (
      await get(`deck=fresh&filters=${b64url(filters)}`)
    ).json()) as DeckPage;
    expect(strict.cards).toHaveLength(0);
    const res = await get("deck=fresh");
    expect(res.status).toBe(200);
    const body = (await res.json()) as DeckPage;
    expect(body.cards).toHaveLength(1);
    const before = fetchMock.mock.calls.length;
    const again = (await (await get("deck=fresh")).json()) as DeckPage;
    expect(again).toEqual(body);
    expect(fetchMock.mock.calls.length).toBe(before);
  });
});
