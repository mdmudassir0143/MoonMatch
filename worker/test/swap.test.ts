import { env } from 'cloudflare:test';
import { DEFAULT_SPEND } from '@moonmatch/shared';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { buildJupiterSwap, JupiterError, NoRouteError, quoteJupiter } from '../src/swap/jupiter';
import { checkBuyAllowed, loadSpend } from '../src/swap/limits';
import { makeSettingsRoutes, makeSwapRoutes, type SwapDeps } from '../src/swap/routes';

const e = env as unknown as Env;
const W = 'SwapWallet11111111111111111111111111111111';
const MINT = 'MintBuy1111111111111111111111111111111111111';
const SOL = 'So11111111111111111111111111111111111111112';

interface Calls {
  built: any[];
  quotes: any[];
}
function app(over: Partial<SwapDeps> = {}) {
  const calls: Calls = { built: [], quotes: [] };
  const deps: SwapDeps = {
    solPrice: async () => 200,
    tokenBalance: async () => 1000n,
    build: async (_env, p) => {
      calls.built.push(p);
      return { swapTransaction: 'dHg=', outAmount: '2000000000', priceImpactPct: 0.1, lastValidBlockHeight: 99 };
    },
    quote: async (_env, p) => {
      calls.quotes.push(p);
      return { outAmount: '1', priceImpactPct: 0 };
    },
    ...over,
  };
  const a = new Hono<AppEnv>();
  a.use('*', requireAuth);
  a.route('/swap', makeSwapRoutes(deps));
  a.route('/settings', makeSettingsRoutes());
  return { a, calls };
}
async function call(a: Hono<AppEnv>, path: string, method = 'GET', body?: unknown) {
  const token = await signJwt(e, W);
  return a.request(
    path,
    {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    e,
  );
}
/** Env whose KV reads work but every write throws (e.g. the daily KV write limit is exhausted). */
const kvWritesFail = (): Env => ({
  ...e,
  CACHE: {
    get: ((k: string, t?: never) => e.CACHE.get(k, t)) as KVNamespace['get'],
    put: async () => {
      throw new Error('KV put() limit exceeded for the day.');
    },
  } as unknown as KVNamespace,
});

const nowSec = () => Math.floor(Date.now() / 1000);
async function addSwipe(sig: string, usd: number, blockTime: number, network = 'mainnet') {
  await e.DB.prepare(
    `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, usd_amount) VALUES (?, ?, ?, ?, 'fresh', 'like', ?, ?, ?)`,
  )
    .bind(sig, W, network, MINT, sig, blockTime, usd)
    .run();
}

beforeEach(async () => {
  await e.DB.exec('DELETE FROM swipes; DELETE FROM users;');
  await e.CACHE.delete(`tradable:${MINT}`);
});

describe('checkBuyAllowed', () => {
  it('rejects over per-buy limit', () => {
    expect(checkBuyAllowed(DEFAULT_SPEND, 0, 51)).toEqual({ ok: false, error: 'over_per_buy' });
  });
  it('rejects over daily cap', () => {
    expect(checkBuyAllowed({ ...DEFAULT_SPEND, dailyCapUsd: 100 }, 95, 10)).toEqual({ ok: false, error: 'over_daily_cap' });
  });
  it('allows within limits, including exactly the cap', () => {
    expect(checkBuyAllowed(DEFAULT_SPEND, 0, 10)).toEqual({ ok: true });
    expect(checkBuyAllowed({ ...DEFAULT_SPEND, dailyCapUsd: 100 }, 90, 10)).toEqual({ ok: true });
  });
});

describe('loadSpend', () => {
  it('falls back to defaults on corrupt JSON or missing user', async () => {
    expect(await loadSpend(e, W)).toEqual(DEFAULT_SPEND);
    await e.DB.prepare('INSERT INTO users (wallet, created_at, spend_json) VALUES (?, 1, ?)').bind(W, '{nope').run();
    expect(await loadSpend(e, W)).toEqual(DEFAULT_SPEND);
  });
});

describe('POST /swap/build', () => {
  it('converts USD to lamports (5 USD @ $200 = 25000000) and uses user slippage', async () => {
    const { a, calls } = app();
    const r = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 5 });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      swapTransaction: 'dHg=',
      outAmount: '2000000000',
      priceImpactPct: 0.1,
      lastValidBlockHeight: 99,
      usd: 5,
    });
    expect(calls.built[0]).toMatchObject({
      inputMint: SOL,
      outputMint: MINT,
      amount: '25000000',
      slippageBps: 500,
      userPublicKey: W,
    });
  });
  it('enforces per-buy and daily limits (buys only)', async () => {
    const { a } = app();
    const r1 = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 51 });
    expect(r1.status).toBe(400);
    expect(await r1.json()).toEqual({ error: 'over_per_buy' });
    await addSwipe('s1', 95, nowSec());
    const r2 = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 10 });
    expect(r2.status).toBe(400);
    expect(await r2.json()).toEqual({ error: 'over_daily_cap' });
  });
  it('spent today ignores sells, devnet and yesterday', async () => {
    const { a } = app();
    await addSwipe('s1', -95, nowSec());
    await addSwipe('s2', 95, nowSec(), 'devnet');
    await addSwipe('s3', 95, Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000) - 10);
    const r = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 10 });
    expect(r.status).toBe(200);
  });
  it('sell 50% of 1000 builds amount 500, usd estimated from outAmount', async () => {
    const { a, calls } = app();
    const r = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'sell', percent: 50 });
    expect(r.status).toBe(200);
    expect(calls.built[0]).toMatchObject({ inputMint: MINT, outputMint: SOL, amount: '500' });
    const j: any = await r.json();
    expect(j.usd).toBeCloseTo(400); // 2e9 lamports = 2 SOL * $200
  });
  it('sell uses BigInt math without float loss', async () => {
    const big = 9007199254740993n * 1000n;
    const { a, calls } = app({ tokenBalance: async () => big });
    await call(a, '/swap/build', 'POST', { mint: MINT, side: 'sell', percent: 33 });
    expect(calls.built[0].amount).toBe(((big * 33n) / 100n).toString());
  });
  it('sell with zero balance -> 400 no_balance; tiny percent flooring to 0 too', async () => {
    const { a } = app({ tokenBalance: async () => 0n });
    const r = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'sell', percent: 50 });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: 'no_balance' });
    const b = app({ tokenBalance: async () => 5n });
    const r2 = await call(b.a, '/swap/build', 'POST', { mint: MINT, side: 'sell', percent: 1 });
    expect(r2.status).toBe(400);
  });
  it('jupiter no-route -> 422; other jupiter failure -> 502', async () => {
    const a1 = app({ build: async () => { throw new NoRouteError(); } }).a;
    const r = await call(a1, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 5 });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: 'no_route' });
    const a2 = app({ build: async () => { throw new JupiterError('x'); } }).a;
    const r2 = await call(a2, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 5 });
    expect(r2.status).toBe(502);
    expect(await r2.json()).toEqual({ error: 'jupiter_unavailable' });
  });
  it('validates body', async () => {
    const { a } = app();
    const bad = [
      { mint: 'short', side: 'buy', usd: 5 },
      { mint: MINT, side: 'buy' },
      { mint: MINT, side: 'buy', usd: 0 },
      { mint: MINT, side: 'buy', usd: -1 },
      { mint: MINT, side: 'buy', usd: '5' },
      { mint: MINT, side: 'sell', percent: 0 },
      { mint: MINT, side: 'sell', percent: 101 },
      { mint: MINT, side: 'sell' },
      { mint: SOL, side: 'buy', usd: 5 },
      { mint: MINT, side: 'hold', usd: 5 },
    ];
    for (const b of bad) {
      const r = await call(a, '/swap/build', 'POST', b);
      expect(r.status, JSON.stringify(b)).toBe(400);
      expect(await r.json()).toEqual({ error: 'invalid_request' });
    }
  });
  it('502 price_unavailable when SOL price is bad', async () => {
    const { a } = app({ solPrice: async () => NaN });
    const r = await call(a, '/swap/build', 'POST', { mint: MINT, side: 'buy', usd: 5 });
    expect(r.status).toBe(502);
  });
});

describe('GET /swap/tradable/:mint', () => {
  it('a KV write failure does not turn a successful quote into tradable:false', async () => {
    const { a } = app();
    const token = await signJwt(e, W);
    const res = await a.request(`/swap/tradable/${MINT}`, { headers: { authorization: `Bearer ${token}` } }, kvWritesFail());
    expect(await res.json()).toEqual({ tradable: true });
  });
  it('true on quote, cached for next call', async () => {
    const { a, calls } = app();
    expect(await (await call(a, `/swap/tradable/${MINT}`)).json()).toEqual({ tradable: true });
    await call(a, `/swap/tradable/${MINT}`);
    expect(calls.quotes.length).toBe(1);
    expect(calls.quotes[0]).toMatchObject({ inputMint: SOL, outputMint: MINT, amount: '5000000' }); // $1 @ $200
  });
  it('no-route is false and cached; upstream failure is false and not cached', async () => {
    let n = 0;
    const a1 = app({ quote: async () => { n++; throw new NoRouteError(); } }).a;
    expect(await (await call(a1, `/swap/tradable/${MINT}`)).json()).toEqual({ tradable: false });
    await call(a1, `/swap/tradable/${MINT}`);
    expect(n).toBe(1);
    await e.CACHE.delete(`tradable:${MINT}`);
    let m = 0;
    const a2 = app({ quote: async () => { m++; throw new JupiterError('503'); } }).a;
    expect(await (await call(a2, `/swap/tradable/${MINT}`)).json()).toEqual({ tradable: false });
    await call(a2, `/swap/tradable/${MINT}`);
    expect(m).toBe(2);
  });
  it('400 on invalid mint', async () => {
    const r = await call(app().a, '/swap/tradable/abc');
    expect(r.status).toBe(400);
  });
});

describe('PUT /settings', () => {
  it('400 on invalid slippage', async () => {
    const r = await call(app().a, '/settings', 'PUT', { spend: { ...DEFAULT_SPEND, slippageBps: 5000 } });
    expect(r.status).toBe(400);
    expect(((await r.json()) as any).error).toContain('Slippage');
  });
  it('400 on NaN-like (null) numbers', async () => {
    const r = await call(app().a, '/settings', 'PUT', { spend: { ...DEFAULT_SPEND, dailyCapUsd: null } });
    expect(r.status).toBe(400);
  });
  it('stores spend and alerts, creating the user row; spend partial update keeps the other', async () => {
    const { a } = app();
    const spend = { ...DEFAULT_SPEND, dailyCapUsd: 200 };
    const r = await call(a, '/settings', 'PUT', { spend, alertsEnabled: false });
    expect(r.status).toBe(200);
    expect(await loadSpend(e, W)).toEqual(spend);
    const row = await e.DB.prepare('SELECT alerts_enabled FROM users WHERE wallet = ?').bind(W).first<any>();
    expect(row.alerts_enabled).toBe(0);
    await call(a, '/settings', 'PUT', { alertsEnabled: true });
    expect(await loadSpend(e, W)).toEqual(spend);
    const row2 = await e.DB.prepare('SELECT alerts_enabled FROM users WHERE wallet = ?').bind(W).first<any>();
    expect(row2.alerts_enabled).toBe(1);
  });
  it('400 on non-boolean alertsEnabled or empty body', async () => {
    const { a } = app();
    expect((await call(a, '/settings', 'PUT', { alertsEnabled: 'yes' })).status).toBe(400);
    expect((await call(a, '/settings', 'PUT', {})).status).toBe(400);
  });
});

describe('Jupiter client', () => {
  const okQuote = { outAmount: '77', priceImpactPct: '0.0123', inputMint: SOL };
  function fakeFetch(handlers: Array<(url: string, init?: RequestInit) => Response>) {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    let i = 0;
    const f = (async (url: string, init?: RequestInit) => {
      seen.push({ url: String(url), init });
      return handlers[i++](String(url), init);
    }) as unknown as typeof fetch;
    return { f, seen };
  }
  const P = { inputMint: SOL, outputMint: MINT, amount: '100', slippageBps: 300, userPublicKey: W };
  it('quote then swap with the right params; key header only when set', async () => {
    const { f, seen } = fakeFetch([
      () => Response.json(okQuote),
      () => Response.json({ swapTransaction: 'AAA', lastValidBlockHeight: 123 }),
    ]);
    const out = await buildJupiterSwap({ ...e, JUPITER_API_URL: 'https://j.test', JUPITER_API_KEY: 'k' }, P, f);
    expect(out).toEqual({ swapTransaction: 'AAA', outAmount: '77', priceImpactPct: 1.23, lastValidBlockHeight: 123 });
    expect(seen[0].url).toContain('https://j.test/swap/v1/quote?');
    expect(seen[0].url).toContain('slippageBps=300');
    expect(seen[0].url).toContain('amount=100');
    expect((seen[0].init?.headers as any)['x-api-key']).toBe('k');
    expect(seen[1].url).toBe('https://j.test/swap/v1/swap');
    const body = JSON.parse(seen[1].init!.body as string);
    expect(body).toMatchObject({
      userPublicKey: W,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      quoteResponse: okQuote,
    });
  });
  it('no key header when unset', async () => {
    const { f, seen } = fakeFetch([() => Response.json(okQuote)]);
    await quoteJupiter({ ...e, JUPITER_API_URL: 'https://j.test', JUPITER_API_KEY: undefined }, P, f);
    expect((seen[0].init?.headers as any)['x-api-key']).toBeUndefined();
  });
  it('maps no-route error codes to NoRouteError and others to JupiterError', async () => {
    const nr = fakeFetch([() => Response.json({ errorCode: 'COULD_NOT_FIND_ANY_ROUTE' }, { status: 400 })]);
    await expect(quoteJupiter(e, P, nr.f)).rejects.toBeInstanceOf(NoRouteError);
    const nt = fakeFetch([() => Response.json({ errorCode: 'TOKEN_NOT_TRADABLE' }, { status: 400 })]);
    await expect(quoteJupiter(e, P, nt.f)).rejects.toBeInstanceOf(NoRouteError);
    const s5 = fakeFetch([() => new Response('x', { status: 503 })]);
    await expect(quoteJupiter(e, P, s5.f)).rejects.toBeInstanceOf(JupiterError);
    const s4 = fakeFetch([() => Response.json({ errorCode: 'OTHER' }, { status: 400 })]);
    await expect(quoteJupiter(e, P, s4.f)).rejects.toBeInstanceOf(JupiterError);
  });
  it('JupiterError when swap response lacks a transaction', async () => {
    const { f } = fakeFetch([() => Response.json(okQuote), () => Response.json({})]);
    await expect(buildJupiterSwap(e, P, f)).rejects.toBeInstanceOf(JupiterError);
  });
});
