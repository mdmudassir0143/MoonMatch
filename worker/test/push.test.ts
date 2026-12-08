import { env } from 'cloudflare:test';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { runGhostCron } from '../src/push/cron';
import { ghostMessage, ghostReason } from '../src/push/rules';
import { pushRoutes } from '../src/push/routes';
import { withCacheWriteHook } from './cache-env';

const e = env as unknown as Env;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('ghostReason', () => {
  const base = { entryPriceUsd: 1, priceNow: 1, price1hAgo: 1, liq1hAgo: 1000, liqNow: 1000 };
  it('since_like at -30% but not -29.9%', () => {
    expect(ghostReason({ ...base, priceNow: 0.7, price1hAgo: 0.7 })).toBe('since_like');
    expect(ghostReason({ ...base, priceNow: 0.701, price1hAgo: 0.701 })).toBeNull();
  });
  it('one_hour at -20% but not -19.9%', () => {
    expect(ghostReason({ ...base, priceNow: 0.8 })).toBe('one_hour');
    expect(ghostReason({ ...base, priceNow: 0.801 })).toBeNull();
  });
  it('liquidity at -50% but not -49.9%', () => {
    expect(ghostReason({ ...base, liqNow: 500 })).toBe('liquidity');
    expect(ghostReason({ ...base, liqNow: 501 })).toBeNull();
  });
  it('precedence: liquidity > one_hour > since_like', () => {
    expect(ghostReason({ ...base, priceNow: 0.5, liqNow: 100 })).toBe('liquidity');
    expect(ghostReason({ ...base, priceNow: 0.5 })).toBe('one_hour');
    expect(ghostReason({ ...base, priceNow: 0.5, price1hAgo: 0.5 })).toBe('since_like');
  });
  it('skips reasons with null/non-finite inputs or entry <= 0', () => {
    expect(ghostReason({ ...base, price1hAgo: null, liq1hAgo: null, liqNow: null, priceNow: 0.9 })).toBeNull();
    expect(ghostReason({ ...base, entryPriceUsd: 0, price1hAgo: null, priceNow: 0.1 })).toBeNull();
    expect(ghostReason({ ...base, priceNow: NaN, price1hAgo: 1 })).toBeNull();
  });
});

describe('ghostMessage', () => {
  it('copy', () => {
    expect(ghostMessage('BONK', 'since_like', -34.2)).toEqual({ title: '👻 $BONK ghosted you', body: '-34% since you matched' });
    expect(ghostMessage('BONK', 'one_hour', -21)).toEqual({ title: '👻 $BONK ghosted you', body: '-21% in the last hour' });
    expect(ghostMessage('BONK', 'liquidity', -55.4)).toEqual({
      title: '👻 $BONK ghosted you',
      body: 'Liquidity fell 55% in the last hour',
    });
  });
});

describe('POST /push/register', () => {
  const a = new Hono<AppEnv>();
  a.use('*', requireAuth);
  a.route('/push', pushRoutes);
  const post = async (wallet: string, body: unknown) =>
    a.request(
      '/push/register',
      { method: 'POST', headers: { authorization: `Bearer ${await signJwt(e, wallet)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
      e,
    );
  beforeEach(async () => {
    await e.DB.exec('DELETE FROM push_tokens;');
  });
  it('upserts and re-assigns to the current wallet', async () => {
    expect((await post('W1', { token: 'ExponentPushToken[abc]' })).status).toBe(200);
    expect((await post('W2', { token: 'ExponentPushToken[abc]' })).status).toBe(200);
    expect((await post('W2', { token: 'ExpoPushToken[xyz]' })).status).toBe(200);
    const { results } = await e.DB.prepare('SELECT wallet, token FROM push_tokens ORDER BY token').all();
    expect(results).toEqual([
      { wallet: 'W2', token: 'ExpoPushToken[xyz]' },
      { wallet: 'W2', token: 'ExponentPushToken[abc]' },
    ]);
  });
  it('rejects bad tokens', async () => {
    for (const token of ['nope', 'ExponentPushToken[]', 123, undefined]) {
      const r = await post('W1', { token });
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: 'invalid_request' });
    }
  });
});

describe('runGhostCron', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let pushBodies: Array<Array<{ to: string; title: string; body: string; data: { url: string } }>>;
  let ticketFor: (to: string) => unknown;
  let n = 0;
  let mint: string;
  const NOW = 1_800_000_000_000;

  const price = (m: string, p: number, liq: number) =>
    json({ data: { id: 'x', type: 'simple_token_price', attributes: { token_prices: { [m]: String(p) }, total_reserve_in_usd: { [m]: String(liq) } } } });

  beforeEach(async () => {
    await e.DB.exec('DELETE FROM swipes; DELETE FROM users; DELETE FROM push_tokens; DELETE FROM snapshots; DELETE FROM alerts_sent;');
    n++;
    mint = `Mint${n}${'1'.repeat(30)}`;
    pushBodies = [];
    ticketFor = () => ({ status: 'ok', id: 't' });
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('exp.host')) {
        const msgs = JSON.parse(init!.body as string);
        pushBodies.push(msgs);
        return json({ data: msgs.map((m: { to: string }) => ticketFor(m.to)) });
      }
      return price(mint, 0.5, 1000);
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function like(wallet: string, extra: Record<string, unknown> = {}) {
    const r = { id: crypto.randomUUID(), network: 'mainnet', deck: 'new', kind: 'like', block_time: 1000, entry_price_usd: 1, usd_amount: 5, symbol: 'BONK', hidden: 0, sell_percent: null, ...extra };
    await e.DB.prepare(
      'INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, symbol, hidden, sell_percent) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    )
      .bind(r.id, wallet, r.network, mint, r.deck, r.kind, crypto.randomUUID(), r.block_time, r.entry_price_usd, r.usd_amount, r.symbol, r.hidden, r.sell_percent)
      .run();
  }
  const token = (wallet: string, t: string) => e.DB.prepare('INSERT INTO push_tokens (wallet, token) VALUES (?, ?)').bind(wallet, t).run();

  it('sends once with the deep link; second run within 6h sends nothing', async () => {
    await like('W1');
    await token('W1', 'ExponentPushToken[a]');
    expect((await runGhostCron(e, NOW)).sent).toBe(1);
    expect(pushBodies).toHaveLength(1);
    expect(pushBodies[0][0]).toMatchObject({
      to: 'ExponentPushToken[a]',
      title: '👻 $BONK ghosted you',
      body: '-50% since you matched',
      data: { url: `moonmatch://matches?mint=${mint}&network=mainnet` },
    });
    expect((await runGhostCron(e, NOW + 120_000)).sent).toBe(0);
    expect(pushBodies).toHaveLength(1);
    // after the cooldown it can fire again
    expect((await runGhostCron(e, NOW + 7 * 3600_000)).sent).toBe(1);
  });

  it('does not alert on hidden (unmatched) likes', async () => {
    await like('W1', { hidden: 1 });
    await token('W1', 'ExponentPushToken[a]');
    expect((await runGhostCron(e, NOW)).sent).toBe(0);
  });

  it('skips users with alerts disabled', async () => {
    await like('W1');
    await token('W1', 'ExponentPushToken[a]');
    await e.DB.prepare('INSERT INTO users (wallet, alerts_enabled, created_at) VALUES (?, 0, 0)').bind('W1').run();
    expect((await runGhostCron(e, NOW)).sent).toBe(0);
    expect(pushBodies).toHaveLength(0);
  });

  it('ignores sells and does not alert when price is fine', async () => {
    await like('W1', { usd_amount: -5 });
    await token('W1', 'ExponentPushToken[a]');
    expect((await runGhostCron(e, NOW)).sent).toBe(0);
  });

  it('uses the 1h-ago snapshot for liquidity and writes/prunes snapshots', async () => {
    await like('W1', { entry_price_usd: 0.5 });
    await token('W1', 'ExponentPushToken[a]');
    await e.DB.prepare('INSERT INTO snapshots (mint, at, price_usd, liquidity_usd) VALUES (?,?,?,?)')
      .bind(mint, NOW - 60 * 60_000, 0.5, 5000).run();
    await e.DB.prepare('INSERT INTO snapshots (mint, at, price_usd, liquidity_usd) VALUES (?,?,?,?)')
      .bind(mint, NOW - 3 * 3600_000, 1, 1).run();
    await runGhostCron(e, NOW);
    expect(pushBodies[0][0].body).toBe('Liquidity fell 80% in the last hour');
    const { results } = await e.DB.prepare('SELECT at FROM snapshots WHERE mint = ? ORDER BY at').bind(mint).all();
    expect(results.map((r) => r.at)).toEqual([NOW - 3600_000, NOW]);
  });

  it('deletes DeviceNotRegistered tokens and records no alert when nothing delivered', async () => {
    await like('W1');
    await token('W1', 'ExponentPushToken[dead]');
    ticketFor = () => ({ status: 'error', details: { error: 'DeviceNotRegistered' } });
    expect((await runGhostCron(e, NOW)).sent).toBe(0);
    expect((await e.DB.prepare('SELECT COUNT(*) c FROM push_tokens').first<{ c: number }>())!.c).toBe(0);
    expect((await e.DB.prepare('SELECT COUNT(*) c FROM alerts_sent').first<{ c: number }>())!.c).toBe(0);
  });

  it('does not write the price response to the cache', async () => {
    await like('W1');
    await token('W1', 'ExponentPushToken[a]');
    const puts: string[] = [];
    const spyEnv = withCacheWriteHook(e, (k) => {
      puts.push(k);
    });
    expect((await runGhostCron(spyEnv, NOW)).sent).toBe(1);
    expect(puts).toEqual([]);
  });

  it('skips a fully sold mainnet position (latest sell is 100% and after the latest buy), even at a loss', async () => {
    await like('W1', { block_time: 1000, usd_amount: 5 });
    await like('W1', { block_time: 2000, usd_amount: -2, sell_percent: 100 });
    await token('W1', 'ExponentPushToken[a]');
    expect((await runGhostCron(e, NOW)).sent).toBe(0);
  });

  it('still alerts a partially sold position and a re-bought one', async () => {
    await like('W1', { block_time: 1000, usd_amount: 5 });
    await like('W1', { block_time: 2000, usd_amount: -2 });
    await token('W1', 'ExponentPushToken[a]');
    await like('W2', { block_time: 1000, usd_amount: 5 });
    await like('W2', { block_time: 2000, usd_amount: -5, sell_percent: 100 });
    await like('W2', { block_time: 3000, usd_amount: 0 });
    await token('W2', 'ExponentPushToken[b]');
    expect((await runGhostCron(e, NOW)).sent).toBe(2);
  });

  it('a profitable partial sell is not sold out; old sell rows without sell_percent are not sold out', async () => {
    await like('W1', { block_time: 1000, usd_amount: 5 });
    await like('W1', { block_time: 2000, usd_amount: -9, sell_percent: 50 });
    await token('W1', 'ExponentPushToken[a]');
    await like('W2', { block_time: 1000, usd_amount: 5 });
    await like('W2', { block_time: 2000, usd_amount: -6 });
    await token('W2', 'ExponentPushToken[b]');
    expect((await runGhostCron(e, NOW)).sent).toBe(2);
  });

  it('a devnet like is unaffected by a sold mainnet position on the same mint', async () => {
    await like('W1', { block_time: 1000, usd_amount: 5 });
    await like('W1', { block_time: 2000, usd_amount: -5, sell_percent: 100 });
    await like('W1', { network: 'devnet', block_time: 1500, usd_amount: null });
    await token('W1', 'ExponentPushToken[a]');
    expect((await runGhostCron(e, NOW)).sent).toBe(1);
  });

  it('batches pushes in groups of 100', async () => {
    for (let i = 0; i < 150; i++) {
      await like(`W${i}`);
      await token(`W${i}`, `ExponentPushToken[t${i}]`);
    }
    expect((await runGhostCron(e, NOW)).sent).toBe(150);
    expect(pushBodies.map((b) => b.length)).toEqual([100, 50]);
  });
});
