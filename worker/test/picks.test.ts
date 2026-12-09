import { env } from 'cloudflare:test';
import type { Flag, TokenCard } from '@moonmatch/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import type { Env } from '../src/env';
import { app } from '../src/index';
import { selectTopPicks } from '../src/picks/select';
import { countQueries } from './cache-env';

const e = env as unknown as Env;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const red: Flag = { id: 'low_liquidity', tone: 'red', label: 'Low liq' };
const green: Flag = { id: 'no_mint_authority', tone: 'green', label: 'ok' };
const card = (mint: string, deck: TokenCard['deck'], gt: number | null, liq: number | null, flags: Flag[] = []): TokenCard => ({
  mint, poolAddress: `p${mint}`, deck, symbol: mint, name: mint, imageUrl: null, priceUsd: 1, change24hPct: 0,
  liquidityUsd: liq, holders: 1, top10Pct: null, poolCreatedAt: null, gtScore: gt, mintAuthority: null, freezeAuthority: null, honeypot: null, volume24hUsd: null, buys24h: null, sells24h: null, buyers24h: null, sellers24h: null, flags, rwa: null,
});

describe('selectTopPicks', () => {
  it('drops red-flag cards, ranks gtScore desc then liquidity desc, nulls last', () => {
    const out = selectTopPicks([
      card('a', 'fresh', 50, 100), card('b', 'ai', 90, 100, [red]), card('c', 'rwa', 50, 900),
      card('d', 'ai', 70, 1, [green]), card('e', 'rwa', null, 5000),
    ]);
    expect(out.map((c) => c.mint)).toEqual(['d', 'c', 'a', 'e']);
  });
  it('at most 3 per deck and 6 total', () => {
    const cards = [
      ...Array.from({ length: 5 }, (_, i) => card(`f${i}`, 'fresh', 90 - i, 10)),
      ...Array.from({ length: 5 }, (_, i) => card(`i${i}`, 'ai', 80 - i, 10)),
      ...Array.from({ length: 5 }, (_, i) => card(`r${i}`, 'rwa', 70 - i, 10)),
    ];
    const out = selectTopPicks(cards);
    expect(out).toHaveLength(6);
    expect(out.map((c) => c.mint)).toEqual(['f0', 'f1', 'f2', 'i0', 'i1', 'i2']);
  });
  it('does not mutate its input', () => {
    const cards = [card('a', 'fresh', 1, 1), card('b', 'fresh', 2, 1)];
    selectTopPicks(cards);
    expect(cards.map((c) => c.mint)).toEqual(['a', 'b']);
  });
});

const mintOf = (n: string) => `Mint${n}`.padEnd(44, 'x');
const pool = (mint: string) => ({
  id: `solana_pool${mint}`, type: 'pool',
  attributes: { address: `pool${mint}`, name: `${mint.slice(0, 6)} / SOL`, pool_created_at: '2026-12-01T00:00:00Z', base_token_price_usd: '1.5', quote_token_price_usd: '150', fdv_usd: '1', market_cap_usd: null, reserve_in_usd: '50000', price_change_percentage: { h24: '3' }, volume_usd: {}, transactions: {} },
  relationships: { base_token: { data: { id: `solana_${mint}`, type: 'token' } } },
});
const poolsRes = (mints: string[]) => ({
  data: mints.map(pool),
  included: mints.map((m) => ({ id: `solana_${m}`, type: 'token', attributes: { address: m, name: 'n', symbol: m.slice(0, 5), image_url: null } })),
});

let calls: string[];
let upstreamOk: boolean;
beforeEach(async () => {
  calls = [];
  upstreamOk = true;
  await e.DB.prepare('DELETE FROM cache').run();
  await e.DB.exec('DELETE FROM swipes;');
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/api/v3', '');
    calls.push(path);
    if (!upstreamOk) return json({ error: 'down' }, 500);
    if (/new_pools$|trending_pools$|\/pools$|pools\/megafilter|\/search\/pools/.test(path))
      return json(poolsRes(/new_pools$/.test(path) ? [mintOf('a'), mintOf('b')] : [mintOf('c')]));
    if (/\/info$/.test(path)) return json({ data: { id: 'x', type: 'token', attributes: { address: 'x', name: 'n', symbol: 's', gt_score: 80, holders: { count: 5 }, mint_authority: 'no', freeze_authority: 'no', is_honeypot: 'no' } } });
    if (/\/top_holders$/.test(path)) return json({ data: { id: 'h', type: 'h', attributes: { last_updated_at: '', holders: [] } } });
    return json({ data: [], included: [] });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const get = async (path: string, wallet = 'PicksWallet', over: Env = e) =>
  app.request(path, { headers: { authorization: `Bearer ${await signJwt(e, wallet)}` } }, over);

describe('GET /picks', () => {
  it('requires auth', async () => {
    expect((await app.request('/picks', {}, e)).status).toBe(401);
  });
  it('returns picks + refreshesAt (next 00:00 UTC) and serves the second call from cache with no upstream fetch', async () => {
    const res = await get('/picks');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { picks: TokenCard[]; refreshesAt: number };
    expect(body.picks.length).toBeGreaterThan(0);
    expect(body.picks.length).toBeLessThanOrEqual(6);
    expect(body.refreshesAt).toBe((Math.floor(Date.now() / 86_400_000) + 1) * 86_400_000);
    await new Promise((r) => setTimeout(r, 20)); // let the cache flush land
    const row = await e.DB.prepare("SELECT expires_at FROM cache WHERE key LIKE 'picks:%'").first<{ expires_at: number }>();
    expect(row!.expires_at).toBeGreaterThanOrEqual(body.refreshesAt);
    expect(row!.expires_at - body.refreshesAt).toBeLessThan(1000); // whole-second TTL rounds up
    const before = calls.length;
    expect(before).toBeGreaterThan(0);
    const again = await get('/picks');
    expect(await again.json()).toEqual(body);
    expect(calls.length).toBe(before);
  });
  it('502 upstream when every deck fails, and nothing is cached', async () => {
    upstreamOk = false;
    const res = await get('/picks');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream' });
    await new Promise((r) => setTimeout(r, 20));
    const n = await e.DB.prepare("SELECT COUNT(*) AS n FROM cache WHERE key LIKE 'picks:%'").first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
  it('cold /picks stays within the D1 query budget', async () => {
    const q = countQueries(e);
    const res = await get('/picks', 'PicksWallet', q.env);
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    console.log(`D1 queries for cold /picks: ${q.count()}`);
    expect(q.count()).toBeLessThanOrEqual(40);
  });
});

describe('GET /trending', () => {
  const now = () => Math.floor(Date.now() / 1000);
  let i = 0;
  const ins = (mint: string, o: { network?: string; t?: number; usd?: number | null; hidden?: number; wallet?: string } = {}) =>
    e.DB.prepare(
      "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, usd_amount, symbol, image_url, hidden) VALUES (?,?,?,?, 'fresh','like',?,?,?,?,NULL,?)",
    )
      .bind(`t${i}`, o.wallet ?? `w${i}`, o.network ?? 'mainnet', mint, `s${i++}`, o.t ?? now() - 60, o.usd === undefined ? 5 : o.usd, mint.toUpperCase(), o.hidden ?? 0)
      .run();

  it('validates network and requires auth', async () => {
    expect((await app.request('/trending?network=mainnet', {}, e)).status).toBe(401);
    expect((await get('/trending')).status).toBe(400);
    expect((await get('/trending?network=x')).status).toBe(400);
  });
  it('counts only last-24h non-sell non-hidden rows of that network, ordered, top 10', async () => {
    for (let k = 0; k < 3; k++) await ins('hot');
    for (let k = 0; k < 2; k++) await ins('warm');
    await ins('hot', { t: now() - 90_000 }); // older than 24h
    await ins('hot', { usd: -5 }); // sell
    await ins('hot', { hidden: 1 });
    await ins('hot', { network: 'devnet' });
    for (let k = 0; k < 12; k++) await ins(`m${k}`);
    const body = (await (await get('/trending?network=mainnet')).json()) as { rows: { mint: string; symbol: string; imageUrl: string | null; likes24h: number }[] };
    expect(body.rows).toHaveLength(10);
    expect(body.rows[0]).toEqual({ mint: 'hot', symbol: 'HOT', imageUrl: null, likes24h: 3 });
    expect(body.rows[1]).toMatchObject({ mint: 'warm', likes24h: 2 });
    expect(body.rows.slice(2).every((r) => r.likes24h === 1)).toBe(true);
  });
  it('counts distinct wallets (admirers), not rows', async () => {
    for (let k = 0; k < 4; k++) await ins('spam', { wallet: 'same-wallet' });
    await ins('loved', { wallet: 'a' });
    await ins('loved', { wallet: 'b' });
    const body = (await (await get('/trending?network=mainnet')).json()) as { rows: { mint: string; likes24h: number }[] };
    expect(body.rows[0]).toMatchObject({ mint: 'loved', likes24h: 2 });
    expect(body.rows[1]).toMatchObject({ mint: 'spam', likes24h: 1 });
  });
  it('is cached for 5 minutes', async () => {
    await ins('hot');
    const a = await (await get('/trending?network=mainnet')).json();
    await ins('hot');
    await new Promise((r) => setTimeout(r, 20));
    expect(await (await get('/trending?network=mainnet')).json()).toEqual(a);
  });
});
