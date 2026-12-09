import { tasteScore } from '@moonmatch/shared';
import { env } from 'cloudflare:test';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { makeMatchRoutes } from '../src/matches/routes';
import { cachePutJson } from '../src/cache';
import { countQueries } from './cache-env';
import { app as realApp } from '../src/index';
import { cacheWritesFail } from './cache-env';

const e = env as unknown as Env;
const W = 'MatchWallet11111111111111111111111111111111';

describe('tasteScore', () => {
  it('single winner', () => {
    expect(tasteScore([{ entryPriceUsd: 1, currentPriceUsd: 2, kind: 'like' }])).toEqual({ score: 100, hitRate: 100, picks: 1 });
  });
  it('super weighs 2x', () => {
    const r = tasteScore([
      { entryPriceUsd: 1, currentPriceUsd: 2, kind: 'like' },
      { entryPriceUsd: 1, currentPriceUsd: 0.5, kind: 'super' },
    ]);
    expect(r).toEqual({ score: 0, hitRate: 50, picks: 2 });
  });
  it('caps return at 500%', () => {
    expect(tasteScore([{ entryPriceUsd: 1, currentPriceUsd: 10, kind: 'like' }]).score).toBe(500);
  });
  it('skips null prices', () => {
    const r = tasteScore([
      { entryPriceUsd: 1, currentPriceUsd: null, kind: 'like' },
      { entryPriceUsd: 1, currentPriceUsd: 1.5, kind: 'like' },
    ]);
    expect(r).toEqual({ score: 50, hitRate: 100, picks: 1 });
  });
  it('empty', () => {
    expect(tasteScore([])).toEqual({ score: 0, hitRate: 0, picks: 0 });
  });
});

let n = 0;
async function insert(wallet: string, mint: string, over: Record<string, unknown> = {}) {
  const row = { network: 'mainnet', deck: 'fresh', kind: 'like', entry: 1, usd: 5, t: 1000 + n, pct: null, ...over };
  await e.DB.prepare(
    `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, symbol, image_url, sell_percent)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,?)`,
  )
    .bind(`id${n}`, wallet, row.network, mint, row.deck, row.kind, `sig${n++}`, row.t, row.entry, row.usd, mint.toUpperCase(), row.pct)
    .run();
}

const failCacheWrites = (): Env => cacheWritesFail(e);

function build(prices: Record<string, string> | 'fail' = {}, pnl?: unknown, chain?: () => unknown) {
  const calls: string[][] = [];
  const a = new Hono<AppEnv>();
  a.route(
    '/',
    new Hono<AppEnv>()
      .use('/matches/*', requireAuth)
      .use('/matches', requireAuth)
      .use('/leaderboard', requireAuth)
      .use('/wallets/*', requireAuth)
      .route(
        '/',
        makeMatchRoutes({
          chain: chain as never,
          prices: async (_e, mints) => {
            calls.push(mints);
            if (prices === 'fail') throw new Error('cg down');
            return prices;
          },
          pnl: async () => {
            if (pnl === 'fail') throw new Error('cg down');
            return pnl as never;
          },
        }),
      ),
  );
  return { a, calls };
}
async function get(a: Hono<AppEnv>, path: string, wallet = W) {
  const token = await signJwt(e, wallet);
  return a.request(path, { headers: { authorization: `Bearer ${token}` } }, e);
}

beforeEach(async () => {
  n = 0;
  await e.DB.exec('DELETE FROM swipes; DELETE FROM users;');
  await e.DB.prepare('DELETE FROM cache').run();
});

describe('GET /matches', () => {
  it('requires auth and valid network', async () => {
    const { a } = build();
    expect((await a.request('/matches?network=mainnet', {}, e)).status).toBe(401);
    expect((await get(a, '/matches')).status).toBe(400);
    expect((await get(a, '/matches?network=foo')).status).toBe(400);
  });
  it('returns rows with current price, excludes sells and others wallets; null if no price', async () => {
    await insert(W, 'aaa', { entry: 1 });
    await insert(W, 'bbb', { entry: 2 });
    await insert(W, 'ccc', { usd: -3 });
    await insert('other', 'ddd');
    const { a } = build({ aaa: '2', bbb: 'x' });
    const body = (await (await get(a, '/matches?network=mainnet')).json()) as { matches: any[] };
    expect(body.matches.map((m) => m.mint).sort()).toEqual(['aaa', 'bbb']);
    const aaa = body.matches.find((m) => m.mint === 'aaa');
    expect(aaa.currentPriceUsd).toBe(2);
    expect(aaa.changePct).toBe(100);
    const bbb = body.matches.find((m) => m.mint === 'bbb');
    expect(bbb.currentPriceUsd).toBeNull();
    expect(bbb.changePct).toBeNull();
  });
  it('chunks prices by 30', async () => {
    for (let i = 0; i < 65; i++) await insert(W, `m${i}`);
    const { a, calls } = build({});
    await get(a, '/matches?network=mainnet');
    expect(calls.map((c) => c.length).sort((x, y) => x - y)).toEqual([5, 30, 30]);
  });
  it('rows survive a price outage', async () => {
    await insert(W, 'aaa');
    const { a } = build('fail');
    const body = (await (await get(a, '/matches?network=mainnet')).json()) as { matches: any[] };
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].currentPriceUsd).toBeNull();
  });
});

describe('GET /matches Real positions', () => {
  const pos = async (mint: string) => {
    const { a } = build({});
    const body = (await (await get(a, '/matches?network=mainnet')).json()) as { matches: any[] };
    const m = body.matches.find((x) => x.mint === mint)
    return m ? { investedUsd: m.investedUsd, qty: m.qty } : null;
  };
  const setDate = (t: number, dateUsd: number, qty: number | null) =>
    e.DB.prepare('UPDATE swipes SET date_usd = ?, qty = ? WHERE block_time = ?').bind(dateUsd, qty, t).run();

  it('full sell then a $1 re-buy shows only the $1 date', async () => {
    await insert(W, 'aaa', { usd: 25.4, t: 1000 });
    await setDate(1000, 25, 50);
    await insert(W, 'aaa', { usd: -24, t: 2000, pct: 100 });
    await insert(W, 'aaa', { usd: 1.4, t: 3000 });
    await setDate(3000, 1, 2);
    expect(await pos('aaa')).toEqual({ investedUsd: 1, qty: 2 });
  });
  it('a 50% sell halves invested and holding', async () => {
    await insert(W, 'aaa', { usd: 25.4, t: 1000 });
    await setDate(1000, 25, 50);
    await insert(W, 'aaa', { usd: -12, t: 2000, pct: 50 });
    expect(await pos('aaa')).toEqual({ investedUsd: 12.5, qty: 25 });
  });
});

describe('GET /matches sold-out Real positions', () => {
  const mints = async () => {
    const { a } = build({});
    const body = (await (await get(a, '/matches?network=mainnet')).json()) as { matches: { mint: string }[] };
    return [...new Set(body.matches.map((m) => m.mint))].sort();
  };
  it('a 100% sell at a loss hides the match', async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert(W, 'aaa', { usd: -2, t: 2000, pct: 100 });
    await insert(W, 'bbb', { usd: 5, t: 1000 });
    expect(await mints()).toEqual(['bbb']);
  });
  it('a profitable partial sell keeps the match', async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert(W, 'aaa', { usd: -9, t: 2000, pct: 50 });
    expect(await mints()).toEqual(['aaa']);
  });
  it('a re-buy after a full sell brings it back', async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert(W, 'aaa', { usd: -5, t: 2000, pct: 100 });
    await insert(W, 'aaa', { usd: 5, t: 3000 });
    expect(await mints()).toEqual(['aaa']);
  });
  it('a full sell, a re-buy, then a partial sell is not sold out', async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert(W, 'aaa', { usd: -1, t: 1500, pct: 100 });
    await insert(W, 'aaa', { usd: 5, t: 1600 });
    await insert(W, 'aaa', { usd: -1, t: 2000, pct: 25 });
    expect(await mints()).toEqual(['aaa']);
  });
  it('old sell rows without sell_percent are not sold out', async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert(W, 'aaa', { usd: -6, t: 2000 });
    expect(await mints()).toEqual(['aaa']);
  });
  it("another wallet's full sell does not hide my match", async () => {
    await insert(W, 'aaa', { usd: 5, t: 1000 });
    await insert('other', 'aaa', { usd: 5, t: 1000 });
    await insert('other', 'aaa', { usd: -5, t: 2000, pct: 100 });
    expect(await mints()).toEqual(['aaa']);
  });
  it('sold-out picks still count on the leaderboard (taste history)', async () => {
    for (let i = 0; i < 5; i++) await insert('seller', `s${i}`, { usd: 5, t: 1000 });
    for (let i = 0; i < 5; i++) await insert('seller', `s${i}`, { usd: -5, t: 2000, pct: 100 });
    const { a } = build({ s0: '2', s1: '2', s2: '2', s3: '2', s4: '2' });
    const body = (await (await get(a, '/leaderboard?network=mainnet')).json()) as { rows: { wallet: string; picks: number }[] };
    expect(body.rows.find((r) => r.wallet === 'seller')?.picks).toBe(5);
  });
});

describe('GET /matches exes (Flirt)', () => {
  const exes = async (wallet = W) => {
    const { a } = build({});
    const body = (await (await get(a, '/matches?network=devnet', wallet)).json()) as { matches: { mint: string }[]; exes: any[] };
    return body;
  };
  /** A devnet like row with a paper position (cost `usd`, `qty` tokens), optionally closed. */
  const dated = async (mint: string, o: { usd?: number; qty?: number | null; closedAt?: number | null; exit?: number | null; hidden?: number; tier?: string | null; wallet?: string }) => {
    await insert(o.wallet ?? W, mint, { network: 'devnet', usd: o.usd ?? 50 });
    await e.DB.prepare('UPDATE swipes SET qty = ?, closed_at = ?, exit_price_usd = ?, hidden = ?, tier = ? WHERE signature = ?')
      .bind(o.qty === undefined ? 10 : o.qty, o.closedAt ?? null, o.exit ?? null, o.hidden ?? 0, o.tier ?? null, `sig${n - 1}`)
      .run();
  };

  it('lists broken-up and reset-closed dates newest first with realized P&L; open dates and like-only break ups are not exes', async () => {
    await dated('BROKE', { usd: 50, qty: 10, closedAt: 2000, exit: 6, hidden: 1, tier: 'dinner' });
    await dated('RESET', { usd: 25, qty: 5, closedAt: 3000, exit: null, hidden: 1, tier: 'coffee' });
    await dated('OPEN', { usd: 10, qty: 1 });
    await dated('LIKEONLY', { usd: undefined, qty: null, closedAt: 2500, hidden: 1 });
    await e.DB.prepare("UPDATE swipes SET usd_amount = NULL WHERE mint = 'LIKEONLY'").run();
    await dated('OTHERS', { closedAt: 4000, exit: 1, hidden: 1, wallet: 'other' });
    await insert(W, 'MAINNET', { usd: 5 });
    const body = await exes();
    expect(body.exes).toEqual([
      {
        mint: 'RESET',
        symbol: 'RESET',
        imageUrl: null,
        tier: 'coffee',
        investedUsd: 25,
        realizedPnlUsd: null,
        realizedPnlPct: null,
        closedAt: new Date(3000 * 1000).toISOString(),
        reason: 'reset',
      },
      {
        mint: 'BROKE',
        symbol: 'BROKE',
        imageUrl: null,
        tier: 'dinner',
        investedUsd: 50,
        realizedPnlUsd: 10,
        realizedPnlPct: 20,
        closedAt: new Date(2000 * 1000).toISOString(),
        reason: 'breakup',
      },
    ]);
    expect(body.matches.map((m) => m.mint).sort()).toEqual(['OPEN']);
  });

  it('a reset-closed date broken up later stays a reset ex (no credit); a losing break up is negative', async () => {
    await dated('RB', { usd: 40, qty: 4, closedAt: 3000, exit: null, hidden: 1 });
    await dated('LOSS', { usd: 40, qty: 4, closedAt: 2000, exit: 7.5, hidden: 1 });
    const { exes: list } = await exes();
    expect(list.map((x: any) => [x.mint, x.reason, x.realizedPnlUsd, x.realizedPnlPct])).toEqual([
      ['RB', 'reset', null, null],
      ['LOSS', 'breakup', -10, -25],
    ]);
  });

  it('a reset-closed date that is still a visible match is not also an ex', async () => {
    await dated('STILL', { usd: 25, qty: 5, closedAt: 3000, exit: null, hidden: 0 });
    const body = await exes();
    expect(body.matches.map((m) => m.mint)).toEqual(['STILL']);
    expect(body.exes).toEqual([]);
  });

  it('a re-dated token (open again) is a match, not an ex', async () => {
    await dated('REDATE', { usd: 20, qty: 2 });
    const body = await exes();
    expect(body.exes).toEqual([]);
    expect(body.matches.map((m) => m.mint)).toEqual(['REDATE']);
  });

  it('keeps at most 30 exes', async () => {
    for (let i = 0; i < 35; i++) await dated(`X${i}`, { closedAt: 2000 + i, exit: 5, hidden: 1 });
    const { exes: list } = await exes();
    expect(list).toHaveLength(30);
    expect(list[0].mint).toBe('X34');
    expect(list[29].mint).toBe('X5');
  });
});

describe('GET /matches exes (Commit)', () => {
  const body = async () => {
    const { a } = build({});
    return (await (await get(a, '/matches?network=mainnet')).json()) as { matches: { mint: string }[]; exes: any[] };
  };
  const setBuy = (t: number, o: { dateUsd?: number | null; qty?: number | null; tier?: string | null }) =>
    e.DB.prepare('UPDATE swipes SET date_usd = ?, qty = ?, tier = ? WHERE block_time = ?')
      .bind(o.dateUsd ?? null, o.qty ?? null, o.tier ?? null, t)
      .run();

  it('a sold-out position is an ex: proceeds of every sell in the period minus the chosen amounts', async () => {
    await insert(W, 'AAA', { usd: 25.4, t: 1000 });
    await setBuy(1000, { dateUsd: 25, qty: 50, tier: 'dinner' });
    await insert(W, 'AAA', { usd: -15, t: 2000, pct: 50 });
    await insert(W, 'AAA', { usd: -20, t: 3000, pct: 100 });
    await insert(W, 'BBB', { usd: 5, t: 1500 });
    const b = await body();
    expect(b.matches.map((m) => m.mint)).toEqual(['BBB']);
    expect(b.exes).toEqual([
      {
        mint: 'AAA',
        symbol: 'AAA',
        imageUrl: null,
        tier: 'dinner',
        investedUsd: 25,
        realizedPnlUsd: 10,
        realizedPnlPct: 40,
        closedAt: new Date(3000 * 1000).toISOString(),
        reason: 'sold',
      },
    ]);
  });

  it('one ex per closed period: a re-bought token keeps its earlier period once, a second full sell adds another', async () => {
    await insert(W, 'AAA', { usd: 10, t: 1000 });
    await insert(W, 'AAA', { usd: -8, t: 2000, pct: 100 });
    await insert(W, 'AAA', { usd: 4, t: 3000 });
    await setBuy(3000, { dateUsd: 4 });
    let b = await body();
    expect([...new Set(b.matches.map((m) => m.mint))]).toEqual(['AAA']);
    expect(b.exes.map((x: any) => [x.closedAt, x.investedUsd, x.realizedPnlUsd])).toEqual([
      [new Date(2000 * 1000).toISOString(), 10, -2],
    ]);
    await insert(W, 'AAA', { usd: -6, t: 4000, pct: 100 });
    b = await body();
    expect(b.matches).toEqual([]);
    expect(b.exes.map((x: any) => [x.closedAt, x.investedUsd, x.realizedPnlUsd, x.realizedPnlPct])).toEqual([
      [new Date(4000 * 1000).toISOString(), 4, 2, 50],
      [new Date(2000 * 1000).toISOString(), 10, -2, -20],
    ]);
  });

  it('partial sells and old sells without a percent are not exes; a full sell with no recorded buy is skipped', async () => {
    await insert(W, 'PART', { usd: 5, t: 1000 });
    await insert(W, 'PART', { usd: -3, t: 2000, pct: 50 });
    await insert(W, 'OLD', { usd: 5, t: 1000 });
    await insert(W, 'OLD', { usd: -6, t: 2000 });
    await insert(W, 'NOBUY', { usd: -6, t: 2000, pct: 100 });
    await insert('other', 'THEIRS', { usd: 5, t: 1000 });
    await insert('other', 'THEIRS', { usd: -6, t: 2000, pct: 100 });
    expect((await body()).exes).toEqual([]);
  });

  it('rows without an amount are not buys, as for the open position: they neither void the P&L nor make an ex', async () => {
    await insert(W, 'MIXED', { usd: 10, t: 1000 });
    await insert(W, 'MIXED', { usd: null, t: 1500 });
    await insert(W, 'MIXED', { usd: -12, t: 2000, pct: 100 });
    await insert(W, 'NULLBUY', { usd: null, t: 1000 });
    await insert(W, 'NULLBUY', { usd: -6, t: 2000, pct: 100 });
    const list = (await body()).exes;
    expect(list.map((x: any) => [x.mint, x.investedUsd, x.realizedPnlUsd, x.realizedPnlPct, x.reason])).toEqual([
      ['MIXED', 10, 2, 20, 'sold'],
    ]);
  });
});

describe('GET /leaderboard', () => {
  it('excludes <5 picks, sorts by score, applies cached perks only, filters deck', async () => {
    for (let i = 0; i < 5; i++) await insert('winner', 'up');
    for (let i = 0; i < 5; i++) await insert('loser', 'down');
    for (let i = 0; i < 4; i++) await insert('rookie', 'up');
    for (let i = 0; i < 5; i++) await insert('rwafan', 'mid', { deck: 'rwa' });
    await cachePutJson(e, 'perks:winner', { verifiedSeeker: true, skrHolder: false }, 3600);
    const { a } = build({ up: '3', mid: '2', down: '0.5' });
    const body = (await (await get(a, '/leaderboard?network=mainnet')).json()) as { rows: any[] };
    expect(body.rows.map((r) => r.wallet)).toEqual(['winner', 'rwafan', 'loser']);
    expect(body.rows[0]).toEqual({ wallet: 'winner', score: 200, hitRate: 100, picks: 5, verifiedSeeker: true, skrHolder: false });
    expect(body.rows[2].verifiedSeeker).toBe(false);
    const rwa = (await (await get(a, '/leaderboard?network=mainnet&deck=rwa')).json()) as { rows: any[] };
    expect(rwa.rows.map((r) => r.wallet)).toEqual(['rwafan']);
    expect((await get(a, '/leaderboard?network=mainnet&deck=zzz')).status).toBe(400);
  });
  it('still answers when the leaderboard cannot be cached', async () => {
    for (let i = 0; i < 5; i++) await insert('winner', 'up');
    const { a } = build({ up: '3' });
    const res = await a.request('/leaderboard?network=mainnet', { headers: { authorization: `Bearer ${await signJwt(e, W)}` } }, failCacheWrites());
    expect(res.status).toBe(200);
    expect(((await res.json()) as { rows: any[] }).rows.map((r) => r.wallet)).toEqual(['winner']);
  });
  it('caches 60s', async () => {
    for (let i = 0; i < 5; i++) await insert('winner', 'up');
    const { a, calls } = build({ up: '3' });
    await get(a, '/leaderboard?network=mainnet');
    await get(a, '/leaderboard?network=mainnet');
    expect(calls).toHaveLength(1);
  });
});

describe('GET /matches/wallet-pnl', () => {
  const pnl = {
    data: {
      attributes: {
        token_stats: [
          { address: 'aaa', symbol: 'AAA', realized_pnl_usd: '5', unrealized_pnl_usd: '7', total_buy_usd: '10', total_sell_usd: '2' },
        ],
      },
    },
  };
  it('maps fields', async () => {
    const { a } = build({}, pnl);
    const body = await (await get(a, '/matches/wallet-pnl')).json();
    expect(body).toEqual([{ mint: 'aaa', symbol: 'AAA', valueUsd: null, unrealizedPnlUsd: 7, realizedPnlUsd: 5 }]);
  });
  it('502 on upstream error', async () => {
    const { a } = build({}, 'fail');
    const r = await get(a, '/matches/wallet-pnl');
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: 'upstream' });
  });
});

describe('D1 query budget', () => {
  it('GET /matches with 600 distinct mints stays under the per-invocation query cap', async () => {
    for (let i = 0; i < 600; i++) await insert(W, `bm${i}`);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const addrs = decodeURIComponent(String(input).split('token_price/')[1].split('?')[0]).split(',');
        return new Response(
          JSON.stringify({ data: { attributes: { token_prices: Object.fromEntries(addrs.map((a) => [a, '2'])) } } }),
          { headers: { 'content-type': 'application/json' } },
        );
      }),
    );
    try {
      const q = countQueries(e);
      const token = await signJwt(e, W);
      const res = await realApp.request('/matches?network=mainnet', { headers: { authorization: `Bearer ${token}` } }, q.env);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { matches: unknown[] }).matches.length).toBe(600);
      console.log(`D1 queries for /matches with 600 mints: ${q.count()}`);
      expect(q.count()).toBeLessThanOrEqual(40);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('D1 query budget with exes', () => {
  it('GET /matches costs the same few queries with many exes on either network', async () => {
    for (let i = 0; i < 60; i++) {
      await insert(W, `dv${i}`, { network: 'devnet', usd: 10 });
      if (i % 2) await e.DB.prepare('UPDATE swipes SET qty = 1, closed_at = ?, exit_price_usd = 12, hidden = 1 WHERE signature = ?').bind(2000 + i, `sig${n - 1}`).run();
    }
    for (let i = 0; i < 60; i++) {
      await insert(W, `mn${i}`, { usd: 10, t: 1000 });
      if (i % 2) await insert(W, `mn${i}`, { usd: -12, t: 2000, pct: 100 });
    }
    const { a } = build({});
    const token = await signJwt(e, W);
    const counts: number[] = [];
    for (const network of ['devnet', 'mainnet']) {
      const q = countQueries(e);
      const res = await a.request(`/matches?network=${network}`, { headers: { authorization: `Bearer ${token}` } }, q.env);
      const b = (await res.json()) as { matches: unknown[]; exes: unknown[] };
      expect(b.matches).toHaveLength(30);
      expect(b.exes).toHaveLength(30);
      counts.push(q.count());
    }
    console.log(`D1 queries for /matches with exes (devnet, mainnet): ${counts.join(', ')}`);
    for (const c of counts) expect(c).toBeLessThanOrEqual(5);
  });
});

describe('unmatch + hidden rows', () => {
  const post = async (a: Hono<AppEnv>, mint: string, body: unknown, wallet = W) =>
    a.request(
      `/matches/${mint}/unmatch`,
      { method: 'POST', headers: { authorization: `Bearer ${await signJwt(e, wallet)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
      e,
    );
  it('mainnet or missing network -> 400, nothing hidden', async () => {
    const { a } = build({ MA: '1' });
    await insert(W, 'MA', { network: 'devnet' });
    expect((await post(a, 'MA', { network: 'mainnet' })).status).toBe(400);
    expect((await post(a, 'MA', {})).status).toBe(400);
    const row = await e.DB.prepare("SELECT hidden FROM swipes WHERE mint = 'MA'").first<{ hidden: number }>();
    expect(row!.hidden).toBe(0);
  });
  it('requires auth', async () => {
    const { a } = build();
    expect((await a.request('/matches/MA/unmatch', { method: 'POST', body: '{"network":"devnet"}' }, e)).status).toBe(401);
  });
  it('hides only the caller devnet rows; excluded from /matches and leaderboard; allowance unaffected', async () => {
    const { a } = build({ MA: '2', MB: '2' });
    await insert(W, 'MA', { network: 'devnet', usd: null });
    await insert(W, 'MB', { network: 'devnet', usd: null });
    await insert('Other', 'MA', { network: 'devnet', usd: null });
    await insert(W, 'MA', { network: 'mainnet' });
    const res = await post(a, 'MA', { network: 'devnet' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, creditedUsd: 0, cashUsd: 1000 }); // older likes hold no paper position
    const dev = (await (await get(a, '/matches?network=devnet')).json()) as { matches: { mint: string }[] };
    expect(dev.matches.map((m) => m.mint)).toEqual(['MB']);
    const main = (await (await get(a, '/matches?network=mainnet')).json()) as { matches: { mint: string }[] };
    expect(main.matches.map((m) => m.mint)).toEqual(['MA']);
    const hidden = await e.DB.prepare("SELECT wallet FROM swipes WHERE hidden = 1").all();
    expect(hidden.results).toEqual([{ wallet: W }]);
    const { rightSwipesUsedToday } = await import('../src/swipes/usage');
    await e.DB.exec('UPDATE swipes SET block_time = ' + Math.floor(Date.now() / 1000));
    expect(await rightSwipesUsedToday(e, W)).toBe(3);
  });
  it('hidden (broken-up) dates leave the Practice leaderboard only via their position', async () => {
    // Practice ranks paper positions; older likes without a position never count.
    const mints = Array.from({ length: 6 }, (_, i) => 'MH' + i);
    for (const m of mints) await insert(W, m, { network: 'devnet' });
    const { a } = build(Object.fromEntries(mints.map((m) => [m, '2'])));
    const before = (await (await get(a, '/leaderboard?network=devnet')).json()) as { rows: { picks: number }[] };
    expect(before.rows).toEqual([]);
  });
});

describe('POST /matches/:mint/rematch', () => {
  const M = 'RematchMint11111111111111111111111111111111';
  const likeChain = (found: boolean | 'throw') => () => ({
    getLikeAccount: async () => {
      if (found === 'throw') throw new Error('rpc down');
      return found ? { pda: 'pda', data: new Uint8Array(90) } : null;
    },
  });
  const post = async (a: Hono<AppEnv>, mint: string, body: unknown, wallet = W) =>
    a.request(
      `/matches/${mint}/rematch`,
      { method: 'POST', headers: { authorization: `Bearer ${await signJwt(e, wallet)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
      e,
    );
  const hiddenOf = async (wallet: string) =>
    (await e.DB.prepare('SELECT hidden FROM swipes WHERE wallet = ? AND mint = ?').bind(wallet, M).first<{ hidden: number }>())!.hidden;

  it('un-hides after an unmatch and the mint reappears in /matches; other wallets untouched', async () => {
    const { a } = build({ [M]: '2' }, undefined, likeChain(true));
    await insert(W, M, { network: 'devnet', usd: null });
    await insert('Other', M, { network: 'devnet', usd: null });
    await e.DB.exec('UPDATE swipes SET hidden = 1');
    expect(((await (await get(a, '/matches?network=devnet')).json()) as { matches: unknown[] }).matches).toHaveLength(0);
    const res = await post(a, M, { network: 'devnet', usdAmount: 10 });
    expect(res.status).toBe(200);
    const j = (await res.json()) as { ok: boolean; match: { mint: string; currentPriceUsd: number } };
    expect(j.ok).toBe(true);
    expect(j.match).toMatchObject({ mint: M, currentPriceUsd: 2 });
    expect(await hiddenOf(W)).toBe(0);
    expect(await hiddenOf('Other')).toBe(1);
    const list = (await (await get(a, '/matches?network=devnet')).json()) as { matches: { mint: string }[] };
    expect(list.matches.map((m) => m.mint)).toEqual([M]);
  });
  it('404 not_liked when the PDA does not exist (row stays hidden)', async () => {
    const { a } = build({}, undefined, likeChain(false));
    await insert(W, M, { network: 'devnet', usd: null });
    await e.DB.exec('UPDATE swipes SET hidden = 1');
    const res = await post(a, M, { network: 'devnet', usdAmount: 10 });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_liked' });
    expect(await hiddenOf(W)).toBe(1);
  });
  it('503 when the RPC fails', async () => {
    const { a } = build({}, undefined, likeChain('throw'));
    const res = await post(a, M, { network: 'devnet', usdAmount: 10 });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'verification_unavailable' });
  });
  it('400 for mainnet, missing network, invalid mint; 401 without auth', async () => {
    const { a } = build({}, undefined, likeChain(true));
    expect((await post(a, M, { network: 'mainnet' })).status).toBe(400);
    expect((await post(a, M, {})).status).toBe(400);
    expect((await post(a, 'bad!', { network: 'devnet' })).status).toBe(400);
    expect((await a.request(`/matches/${M}/rematch`, { method: 'POST', body: '{"network":"devnet"}' }, e)).status).toBe(401);
  });
});

describe('GET /wallets/:wallet/dates', () => {
  const WD = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnop';
  const url = (w = WD, net = 'mainnet') => `/wallets/${w}/dates?network=${net}`;
  type Body = { wallet: string; dates: any[] };

  it('lists visible non-sell picks newest first, one row per mint (earliest entry, super if any)', async () => {
    await insert(WD, 'older', { t: 100, entry: 1 });
    await insert(WD, 'twice', { t: 200, entry: 2, kind: 'like' });
    await insert(WD, 'twice', { t: 300, entry: 4, kind: 'super' });
    await insert(WD, 'newest', { t: 400, entry: 10 });
    const { a } = build({ older: '2', twice: '3', newest: '5' });
    const res = await get(a, url());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Body;
    expect(body.wallet).toBe(WD);
    expect(body.dates.map((d) => d.mint)).toEqual(['newest', 'twice', 'older']);
    expect(body.dates[1]).toEqual({
      mint: 'twice', symbol: 'TWICE', imageUrl: null, kind: 'super',
      swipedAt: new Date(200 * 1000).toISOString(), entryPriceUsd: 2, currentPriceUsd: 3, changePct: 50, tier: null,
    });
    expect(body.dates[0].changePct).toBe(-50);
  });

  it('excludes hidden rows and sells, keeps sold-out mainnet positions, ignores other wallets/networks', async () => {
    await insert(WD, 'shown', { t: 100 });
    await insert(WD, 'hid', { t: 110 });
    await e.DB.prepare("UPDATE swipes SET hidden = 1 WHERE mint = 'hid'").run();
    await insert(WD, 'soldout', { t: 120 });
    await insert(WD, 'soldout', { t: 130, usd: -5, pct: 100 });
    await insert(WD, 'devnetonly', { t: 140, network: 'devnet', usd: null });
    await insert('someoneelse', 'other', { t: 150 });
    const { a } = build({ shown: '2', soldout: '2' });
    const body = (await (await get(a, url())).json()) as Body;
    expect(body.dates.map((d) => d.mint).sort()).toEqual(['shown', 'soldout']);
    const dev = (await (await get(a, url(WD, 'devnet'))).json()) as Body;
    expect(dev.dates.map((d) => d.mint)).toEqual(['devnetonly']);
  });

  it('caps at 50 rows and keeps null current price when pricing fails', async () => {
    for (let i = 0; i < 60; i++) await insert(WD, `m${i}`, { t: 1000 + i });
    const { a } = build('fail');
    const body = (await (await get(a, url())).json()) as Body;
    expect(body.dates).toHaveLength(50);
    expect(body.dates[0].mint).toBe('m59');
    expect(body.dates[0]).toMatchObject({ currentPriceUsd: null, changePct: null });
  });

  it('prices all mints in one batched call and caches 60s per wallet and network', async () => {
    await insert(WD, 'a1');
    await insert(WD, 'b1');
    await insert(WD, 'd1', { network: 'devnet', usd: null });
    const { a, calls } = build({ a1: '2', b1: '2', d1: '2' });
    await get(a, url());
    await get(a, url());
    expect(calls).toHaveLength(1);
    expect(calls[0].sort()).toEqual(['a1', 'b1']);
    await get(a, url(WD, 'devnet'));
    expect(calls).toHaveLength(2);
  });

  it('empty wallet returns an empty list', async () => {
    const { a } = build({});
    expect(await (await get(a, url())).json()).toEqual({ wallet: WD, dates: [] });
  });

  it('400 on a bad wallet or network, 401 without auth', async () => {
    const { a } = build({});
    expect((await get(a, url('short'))).status).toBe(400);
    expect((await get(a, url('l'.repeat(40)))).status).toBe(400);
    expect((await get(a, url(WD, 'testnet'))).status).toBe(400);
    expect((await get(a, `/wallets/${WD}/dates`)).status).toBe(400);
    expect((await a.request(url(), {}, e)).status).toBe(401);
  });

  it('is wired into the real app behind auth', async () => {
    expect((await realApp.request(url(), {}, e)).status).toBe(401);
  });
});
