import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cgFetch, CoinGeckoError } from '../src/coingecko/client';
import { newPools, solPriceUsd, tokenPrices } from '../src/coingecko/endpoints';
import type { Env } from '../src/env';
import { cacheGet } from '../src/cache';
import { cacheWritesFail } from './cache-env';

const e = env as unknown as Env;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('cgFetch', () => {
  it('fetches on first call and caches in D1 under the sorted-query key', async () => {
    fetchMock.mockResolvedValueOnce(json({ hello: 'world' }));
    const body = await cgFetch<{ hello: string }>(e, '/p1', { b: '2', a: '1' }, 60);
    expect(body).toEqual({ hello: 'world' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const cached = JSON.parse((await cacheGet(e, 'cg:/p1?a=1&b=2'))!);
    expect(cached.body).toEqual({ hello: 'world' });
    expect(typeof cached.at).toBe('number');
  });

  it('serves from cache within TTL without fetching', async () => {
    fetchMock.mockResolvedValueOnce(json({ n: 1 }));
    await cgFetch(e, '/p2', {}, 60);
    const again = await cgFetch(e, '/p2', {}, 60);
    expect(again).toEqual({ n: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns stale body when upstream 500s after TTL', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    fetchMock.mockResolvedValueOnce(json({ n: 'old' }));
    await cgFetch(e, '/p3', {}, 10);
    vi.setSystemTime(1_000_000 + 11_000);
    fetchMock.mockResolvedValueOnce(json({ err: 1 }, 500));
    const body = await cgFetch(e, '/p3', {}, 10);
    expect(body).toEqual({ n: 'old' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns stale body on network error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(2_000_000);
    fetchMock.mockResolvedValueOnce(json({ n: 'old' }));
    await cgFetch(e, '/p3b', {}, 10);
    vi.setSystemTime(2_000_000 + 11_000);
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect(await cgFetch(e, '/p3b', {}, 10)).toEqual({ n: 'old' });
  });

  it('throws CoinGeckoError(500) when no cache and upstream 500s', async () => {
    fetchMock.mockResolvedValueOnce(json({ err: 1 }, 500));
    const err: any = await cgFetch(e, '/p4', {}, 10).catch((x) => x);
    expect(err).toBeInstanceOf(CoinGeckoError);
    expect(err.status).toBe(500);
  });

  it('sends the x-cg-pro-api-key header and query string', async () => {
    fetchMock.mockResolvedValueOnce(json({}));
    await cgFetch(e, '/p5', { page: '2' }, 10);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://pro-api.coingecko.com/api/v3/p5?page=2');
    expect(new Headers(init.headers).get('x-cg-pro-api-key')).toBe('test-key');
  });
});

describe('long keys and batching', () => {
  it('hashes the cache key when the plain key is too long and still caches', async () => {
    const mints = Array.from({ length: 15 }, (_, i) => `${i}`.padStart(44, 'M'));
    fetchMock.mockResolvedValue(
      json({ data: { attributes: { token_prices: Object.fromEntries(mints.map((m) => [m, '1'])) } } }),
    );
    expect(Object.keys(await tokenPrices(e, mints))).toHaveLength(15);
    await tokenPrices(e, mints);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { results } = await e.DB.prepare("SELECT key FROM cache WHERE key LIKE 'cg:%'").all<{ key: string }>();
    expect(results.filter((r) => r.key.startsWith('cg:/onchain/simple'))).toHaveLength(0);
    expect(results.filter((r) => /^cg:[0-9a-f]{64}$/.test(r.key)).length).toBeGreaterThan(0);
  });

  it('a cache write failure does not discard a fresh body', async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: 1 }));
    const broken = cacheWritesFail(e);
    expect(await cgFetch(broken, '/pp', {}, 10)).toEqual({ ok: 1 });
  });

  it('splits more than 100 mints into multiple upstream calls and merges', async () => {
    const mints = Array.from({ length: 150 }, (_, i) => `mint${i}`);
    fetchMock.mockImplementation(async (url: string) => {
      const addrs = decodeURIComponent(String(url).split('token_price/')[1]).split(',');
      return json({ data: { attributes: { token_prices: Object.fromEntries(addrs.map((a) => [a, '2'])) } } });
    });
    const out = await tokenPrices(e, mints);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(Object.keys(out)).toHaveLength(150);
  });
});

describe('endpoints', () => {
  it('newPools hits the solana new_pools path', async () => {
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await newPools(e, 3);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v3/onchain/networks/solana/new_pools');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('include')).toBe('base_token,quote_token,dex');
  });

  it('tokenPrices returns a mint->price map', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ data: { attributes: { token_prices: { A: '1.5', B: '2' } } } }),
    );
    expect(await tokenPrices(e, ['A', 'B'])).toEqual({ A: '1.5', B: '2' });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v3/onchain/simple/networks/solana/token_price/A,B');
  });

  it('solPriceUsd parses the wrapped SOL price', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        data: { attributes: { token_prices: { So11111111111111111111111111111111111111112: '150.25' } } },
      }),
    );
    expect(await solPriceUsd(e)).toBe(150.25);
  });
});
