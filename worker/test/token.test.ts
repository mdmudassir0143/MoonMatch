import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import type { Env } from '../src/env';
import { app } from '../src/index';
import { smartMoneyVerdict } from '../src/token/smartMoney';
import type { TopTrader } from '../src/coingecko/types';

const e = env as unknown as Env;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const MINT = 'MintAbcdefghijkmnopqrstuvwxyz123456789ABCDEF'.slice(0, 44);

function trader(o: Partial<{ pnl: number; bal: number; buys: number; sells: number; buyUsd: number; sellUsd: number }> = {}): TopTrader {
  return {
    address: 'w' + Math.random(),
    name: null,
    label: null,
    type: null,
    realized_pnl_usd: String(o.pnl ?? 1000),
    unrealized_pnl_usd: '0',
    token_balance: String(o.bal ?? 10),
    average_buy_price_usd: null,
    average_sell_price_usd: null,
    total_buy_count: o.buys ?? 3,
    total_sell_count: o.sells ?? 1,
    total_buy_usd: String(o.buyUsd ?? 1000),
    total_sell_usd: String(o.sellUsd ?? 3000),
    explorer_url: '',
  };
}

describe('smartMoneyVerdict', () => {
  it('in: all top 3 still hold', () => {
    const r = smartMoneyVerdict([trader({ pnl: 5 }), trader({ pnl: 4 }), trader({ pnl: 3 }), trader({ pnl: 2, bal: 0 })]);
    expect(r).toEqual({ verdict: 'in', provenIn: 3, provenTotal: 3, label: 'Smart money still in' });
  });
  it('exited: none hold', () => {
    const r = smartMoneyVerdict([trader({ bal: 0 }), trader({ bal: 0 })]);
    expect(r).toEqual({ verdict: 'exited', provenIn: 0, provenTotal: 2, label: 'Smart money exited' });
  });
  it('split', () => {
    const r = smartMoneyVerdict([trader({ pnl: 9 }), trader({ pnl: 8, bal: 0 }), trader({ pnl: 7 })]);
    expect(r).toEqual({ verdict: 'split', provenIn: 2, provenTotal: 3, label: 'Smart money split: 2 of 3 still in' });
  });
  it('unknown: nobody profitable', () => {
    const r = smartMoneyVerdict([trader({ pnl: -5 }), trader({ pnl: 0 })]);
    expect(r).toEqual({ verdict: 'unknown', provenIn: 0, provenTotal: 0, label: 'Not enough trader history' });
    expect(smartMoneyVerdict([]).verdict).toBe('unknown');
  });
  it('takes the top 3 by realized pnl', () => {
    const r = smartMoneyVerdict([trader({ pnl: 1, bal: 0 }), trader({ pnl: 10 }), trader({ pnl: 9 }), trader({ pnl: 8 })]);
    expect(r.verdict).toBe('in');
    expect(r.provenTotal).toBe(3);
  });
  it('drops bots by trade count > 300', () => {
    const r = smartMoneyVerdict([trader({ pnl: 999, bal: 0, buys: 200, sells: 101 }), trader({ pnl: 1 })]);
    expect(r).toMatchObject({ verdict: 'in', provenTotal: 1 });
  });
  it('drops market makers with balanced volume', () => {
    const r = smartMoneyVerdict([trader({ pnl: 999, bal: 0, buyUsd: 1000, sellUsd: 1020 }), trader({ pnl: 1 })]);
    expect(r).toMatchObject({ verdict: 'in', provenTotal: 1 });
  });
  it('treats missing balance as not still in', () => {
    const t = trader();
    t.token_balance = null;
    expect(smartMoneyVerdict([t]).verdict).toBe('exited');
  });
});

let routes: Record<string, () => Response>;
beforeEach(() => {
  routes = {};
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname.replace('/api/v3', '');
    for (const [pat, fn] of Object.entries(routes)) if (new RegExp(pat).test(path)) return fn();
    return json({ error: 'unrouted' }, 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const get = async (path: string, auth = true) =>
  app.request(path, { headers: auth ? { authorization: `Bearer ${await signJwt(e, 'WalletXYZ')}` } : {} }, e);

describe('token routes', () => {
  it('401 without token; 400 on bad mint', async () => {
    expect((await get(`/token/${MINT}`, false)).status).toBe(401);
    expect((await get('/token/short')).status).toBe(400);
    expect((await get('/token/short/holders')).status).toBe(400);
  });

  it('GET /token/:mint builds a card from the top pool', async () => {
    routes['/tokens/.*/pools$'] = () =>
      json({
        data: [{
          id: 'solana_p1', type: 'pool',
          attributes: { address: 'p1', name: 'AAA / SOL', pool_created_at: '2026-12-01T00:00:00Z', base_token_price_usd: '2', reserve_in_usd: '50000', price_change_percentage: { h24: '1' } },
          relationships: { base_token: { data: { id: `solana_${MINT}`, type: 'token' } } },
        }],
        included: [{ id: `solana_${MINT}`, type: 'token', attributes: { address: MINT, name: 'Aaa', symbol: 'AAA', image_url: null } }],
      });
    routes['/info$'] = () => json({ data: { id: 'x', type: 'token', attributes: { address: MINT, name: 'Aaa', symbol: 'AAA', gt_score: 70, holders: { count: 5 } } } });
    routes['/top_holders$'] = () => json({ data: { id: 'h', type: 'h', attributes: { last_updated_at: '', holders: [] } } });
    const res = await get(`/token/${MINT}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ mint: MINT, poolAddress: 'p1', deck: 'fresh', symbol: 'AAA', priceUsd: 2, holders: 5 });
  });

  it('GET /token/:mint carries 24h volume and trades, null when the pool has none', async () => {
    const poolWith = (extra: Record<string, unknown>) => () =>
      json({
        data: [{
          id: 'solana_p1', type: 'pool',
          attributes: { address: 'p1', name: 'AAA / SOL', pool_created_at: null, base_token_price_usd: '2', reserve_in_usd: '50000', price_change_percentage: {}, ...extra },
          relationships: { base_token: { data: { id: `solana_${MINT}`, type: 'token' } } },
        }],
        included: [{ id: `solana_${MINT}`, type: 'token', attributes: { address: MINT, name: 'Aaa', symbol: 'AAA', image_url: null } }],
      });
    routes['/info$'] = () => json({ data: { id: 'x', type: 'token', attributes: { address: MINT, name: 'Aaa', symbol: 'AAA', gt_score: 70, holders: { count: 5 } } } });
    routes['/top_holders$'] = () => json({ data: { id: 'h', type: 'h', attributes: { last_updated_at: '', holders: [] } } });
    routes['/tokens/.*/pools$'] = poolWith({ volume_usd: { h24: '6500.5' }, transactions: { h24: { buys: 3, sells: 4, buyers: 2, sellers: 1 } } });
    expect(await (await get(`/token/${MINT}`)).json()).toMatchObject({
      volume24hUsd: 6500.5, buys24h: 3, sells24h: 4, buyers24h: 2, sellers24h: 1,
    });
  });

  it('GET /token/:mint has null 24h fields when the pool omits them', async () => {
    routes['/tokens/.*/pools$'] = () =>
      json({
        data: [{
          id: 'solana_p1', type: 'pool',
          attributes: { address: 'p1', name: 'AAA / SOL', pool_created_at: null, base_token_price_usd: '2', reserve_in_usd: '50000', price_change_percentage: {} },
          relationships: { base_token: { data: { id: `solana_${MINT}`, type: 'token' } } },
        }],
        included: [{ id: `solana_${MINT}`, type: 'token', attributes: { address: MINT, name: 'Aaa', symbol: 'AAA', image_url: null } }],
      });
    routes['/info$'] = () => json({}, 500);
    routes['/top_holders$'] = () => json({}, 500);
    expect(await (await get(`/token/${MINT}`)).json()).toMatchObject({
      volume24hUsd: null, buys24h: null, sells24h: null, buyers24h: null, sellers24h: null,
    });
  });

  it('GET /token/:mint 404 when no pools', async () => {
    routes['/tokens/.*/pools$'] = () => json({ data: [] });
    expect((await get(`/token/${MINT}`)).status).toBe(404);
  });

  it('chart validates params and maps ohlcv to {t,c}', async () => {
    expect((await get(`/token/${MINT}/chart?tf=hour`)).status).toBe(400);
    expect((await get(`/token/${MINT}/chart?pool=p1&tf=week`)).status).toBe(400);
    routes['/ohlcv/hour$'] = () =>
      json({ data: { id: 'o', type: 'o', attributes: { ohlcv_list: [[200, 1, 2, 0, 1.5, 9], [100, 1, 2, 0, 1.2, 9]] } } });
    const res = await get(`/token/${MINT}/chart?pool=p1&tf=hour`);
    expect(await res.json()).toEqual({ points: [{ t: 100, c: 1.2 }, { t: 200, c: 1.5 }] });
  });

  it('holders maps top 10', async () => {
    const holders = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, address: `a${i}`, label: i === 0 ? 'Raydium' : null, percentage: '1.5' }));
    routes['/top_holders$'] = () => json({ data: { id: 'h', type: 'h', attributes: { last_updated_at: '', holders } } });
    const body = (await (await get(`/token/${MINT}/holders`)).json()) as { holders: unknown[] };
    expect(body.holders).toHaveLength(10);
    expect(body.holders[0]).toEqual({ address: 'a0', pct: 1.5, label: 'Raydium' });
  });

  it('trades maps latest 20', async () => {
    const data = Array.from({ length: 25 }, (_, i) => ({
      id: `t${i}`, type: 'trade',
      attributes: { block_timestamp: '2026-12-08T00:00:00Z', kind: i % 2 ? 'sell' : 'buy', volume_in_usd: '12.5', tx_from_address: `w${i}` },
    }));
    routes['/trades$'] = () => json({ data });
    const body = (await (await get(`/token/${MINT}/trades`)).json()) as { trades: unknown[] };
    expect(body.trades).toHaveLength(20);
    expect(body.trades[0]).toEqual({ t: '2026-12-08T00:00:00Z', side: 'buy', usd: 12.5, wallet: 'w0' });
  });

  it('smart-money computes, caches in KV', async () => {
    let n = 0;
    routes['/top_traders$'] = () => {
      n++;
      return json({ data: { id: 't', type: 't', attributes: { traders: [trader({ pnl: 5 })] } } });
    };
    const a = await (await get(`/token/${MINT}/smart-money`)).json();
    expect(a).toEqual({ verdict: 'in', provenIn: 1, provenTotal: 1, label: 'Smart money still in' });
    await get(`/token/${MINT}/smart-money`);
    expect(n).toBe(1);
  });

  it('502 on upstream failure', async () => {
    routes['/top_holders$'] = () => json({}, 500);
    expect((await get(`/token/${MINT}/holders`)).status).toBe(502);
  });
});
