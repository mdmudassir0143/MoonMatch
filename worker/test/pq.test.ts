import { env } from 'cloudflare:test';
import { DEFAULT_DEALBREAKERS, type DeckPage } from '@moonmatch/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { cacheGet } from '../src/cache';
import { resolvePqCoins } from '../src/deck/sources';
import type { Env } from '../src/env';
import { app } from '../src/index';
import { countQueries } from './cache-env';

const e = env as unknown as Env;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const mintOf = (n: string) => `PqMint${n}`.padEnd(44, 'x');

const pool = (mint: string, o: { liq?: string } = {}) => ({
  id: `solana_pool${mint}`,
  type: 'pool',
  attributes: {
    address: `pool${mint}`,
    name: `${mint.slice(0, 6)} / SOL`,
    pool_created_at: '2026-01-01T00:00:00Z',
    base_token_price_usd: '1.5',
    reserve_in_usd: o.liq ?? '50000',
    price_change_percentage: { h24: '3.2' },
  },
  relationships: { base_token: { data: { id: `solana_${mint}`, type: 'token' } } },
});
const poolsRes = (mint: string) => ({
  data: [pool(mint), pool(mint, { liq: '10' })],
  included: [{ id: `solana_${mint}`, type: 'token', attributes: { address: mint, name: `N ${mint}`, symbol: 'S', image_url: null } }],
});
const infoRes = (mint: string) => ({
  data: { id: mint, type: 'token', attributes: { address: mint, name: 'n', symbol: 's', gt_score: 80, holders: { count: 10 }, mint_authority: 'no', freeze_authority: 'no', is_honeypot: 'no' } },
});

const SOLANA = ['injective-protocol', 'quantus', 'qubix', 'qustream', 'starknet'];
const MINT: Record<string, string> = Object.fromEntries(SOLANA.map((id, i) => [id, mintOf('abcde'[i])]));

let calls: string[];
let marketsImpl: () => Response;
let listImpl: () => Response;
beforeEach(() => {
  calls = [];
  marketsImpl = () => json([...SOLANA, 'other-eth-coin', 'btc-ish'].map((id) => ({ id })));
  listImpl = () =>
    json([
      ...SOLANA.map((id) => ({ id, symbol: id.slice(0, 3), name: `Name ${id}`, platforms: { ethereum: '0xabc', solana: MINT[id] } })),
      { id: 'other-eth-coin', symbol: 'eth', name: 'Eth coin', platforms: { ethereum: '0xdef' } },
      { id: 'not-in-category', symbol: 'nic', name: 'Not in category', platforms: { solana: mintOf('zz') } },
      { id: 'no-platform', symbol: 'np', name: 'NP', platforms: {} },
      { id: 'btc-ish', symbol: 'btc', name: 'Btc', platforms: { '': '' } },
    ]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const path = url.pathname.replace('/api/v3', '');
      calls.push(`${path}?${url.searchParams}`);
      if (path === '/coins/markets') return marketsImpl();
      if (path === '/coins/list') return listImpl();
      if (/\/tokens\/[^/]+\/pools$/.test(path)) return json(poolsRes(path.split('/')[5]));
      if (/\/info$/.test(path)) return json(infoRes(path.split('/')[5]));
      if (/\/top_holders$/.test(path)) return json({ data: { id: 'h', type: 'h', attributes: { last_updated_at: '', holders: [] } } });
      return json({ error: 'unrouted' }, 404);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const get = async (qs: string, over: Env = e) =>
  app.request(`/deck?${qs}`, { headers: { authorization: `Bearer ${await signJwt(e, 'WalletPq')}` } }, over);

describe('resolvePqCoins', () => {
  it('keeps category coins that have a Solana mint', async () => {
    const { coins: list } = await resolvePqCoins(e);
    expect(list.map((c) => c.id)).toEqual(SOLANA);
    expect(list[0]).toEqual({ id: 'injective-protocol', symbol: 'inj', name: 'Name injective-protocol', mint: MINT['injective-protocol'] });
  });

  it('calls markets with the category and coins/list with include_platform', async () => {
    await resolvePqCoins(e);
    expect(calls.find((c) => c.startsWith('/coins/markets'))).toContain('category=quantum-resistant');
    expect(calls.find((c) => c.startsWith('/coins/list'))).toContain('include_platform=true');
  });

  it('caches only the resolved list (24h), never the raw coins/list body', async () => {
    await resolvePqCoins(e);
    const raw = await e.DB.prepare("SELECT key, length(value) AS n FROM cache WHERE key LIKE 'cg:/coins/list%'").all();
    expect(raw.results).toHaveLength(0);
    const row = await e.DB.prepare("SELECT value, expires_at FROM cache WHERE key = 'pq:coins'").first<{ value: string; expires_at: number }>();
    expect(JSON.parse(row!.value)).toHaveLength(5);
    expect(row!.expires_at - Date.now()).toBeGreaterThan(23 * 3600e3);
  });

  it('reuses the cached list: the second resolve does not refetch coins/list', async () => {
    await resolvePqCoins(e);
    const before = calls.filter((c) => c.startsWith('/coins/')).length;
    await resolvePqCoins(e);
    expect(calls.filter((c) => c.startsWith('/coins/')).length).toBe(before);
  });
});

describe('GET /deck?deck=pq', () => {
  it('serves a single page of Solana quantum-resistant coins with their top pool', async () => {
    const res = await get('deck=pq');
    expect(res.status).toBe(200);
    const page = (await res.json()) as DeckPage;
    expect(page.cards.map((c) => c.mint)).toEqual(SOLANA.map((id) => MINT[id]));
    expect(page.cards[0]).toMatchObject({ deck: 'pq', poolAddress: `pool${MINT['injective-protocol']}`, liquidityUsd: 50000 });
    expect(page.nextCursor).toBeNull();
  });

  it('second request does not refetch coins/list', async () => {
    await get('deck=pq');
    const n = calls.filter((c) => c.startsWith('/coins/list')).length;
    expect(n).toBe(1);
    await e.DB.prepare("DELETE FROM cache WHERE key LIKE 'deck:pq%'").run();
    await get('deck=pq');
    expect(calls.filter((c) => c.startsWith('/coins/list')).length).toBe(1);
  });

  it('respects dealbreakers', async () => {
    const f = btoa(JSON.stringify({ ...DEFAULT_DEALBREAKERS, minLiquidityUsd: 60000 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const page = (await (await get(`deck=pq&filters=${f}`)).json()) as DeckPage;
    expect(page.cards).toEqual([]);
    expect(page.nextCursor).toBeNull();
  });

  it('returns an empty deck (not 500) when the category is empty', async () => {
    marketsImpl = () => json([]);
    const res = await get('deck=pq');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cards: [], nextCursor: null });
  });

  it('returns an empty deck (not 500) when coin lookups fail upstream', async () => {
    marketsImpl = () => json({ error: 'boom' }, 500);
    const res = await get('deck=pq');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cards: [], nextCursor: null });
    expect(await cacheGet(e, 'pq:coins')).toBeNull(); // a failure is not cached for 24h
  });

  it('cold budget: <= 25 D1 queries and <= 45 upstream calls', async () => {
    const q = countQueries(e);
    const res = await get('deck=pq', q.env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as DeckPage).cards).toHaveLength(5);
    console.log(`PQ cold: D1 queries=${q.count()} upstream calls=${calls.length}`);
    expect(q.count()).toBeLessThanOrEqual(25);
    expect(calls.length).toBeLessThanOrEqual(45);
  });

  it('caps upstream calls even with many Solana coins', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `coin${i}`);
    marketsImpl = () => json(many.map((id) => ({ id })));
    listImpl = () => json(many.map((id, i) => ({ id, symbol: id, name: id, platforms: { solana: mintOf(`m${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`) } })));
    const q = countQueries(e);
    const res = await get('deck=pq', q.env);
    expect(res.status).toBe(200);
    console.log(`PQ cold (30 coins): D1 queries=${q.count()} upstream calls=${calls.length}`);
    expect(q.count()).toBeLessThanOrEqual(25);
    expect(calls.length).toBeLessThanOrEqual(45);
  });
});
