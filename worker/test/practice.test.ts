import { env } from 'cloudflare:test';
import bs58 from 'bs58';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { makeMatchRoutes } from '../src/matches/routes';
import { makeMeRoutes } from '../src/me/routes';
import { makePracticeRoutes } from '../src/practice/routes';
import type { DevnetTx, SwipeChain } from '../src/solana/verifySwipe';
import { makeSwipeRoutes } from '../src/swipes/routes';
import { app as realApp } from '../src/index';
import devnetTx from './fixtures/tx-devnet-like.json';
import { countQueries } from './cache-env';

const e = env as unknown as Env;
const key = (n: number) => bs58.encode(new Uint8Array(32).fill(n));
const KW = key(7);
const OTHER = key(8);
const PDA = key(12);
const M1 = key(21);
const M2 = key(22);
const M3 = key(23);
const sig = (n: number) => String(n).repeat(88).slice(0, 88);
const nowSec = () => Math.floor(Date.now() / 1000);

function likeData(user: string, mint: string, kind: number) {
  const d = new Uint8Array(90);
  d.set(bs58.decode(user), 8);
  d.set(bs58.decode(mint), 40);
  d[72] = kind;
  return d;
}

/** Mutable live prices (as strings, like the CoinGecko helper). */
let prices: Record<string, string> = {};
let priceCalls: string[][] = [];
const priceDep = async (_e: Env, mints: string[]) => {
  priceCalls.push(mints);
  return Object.fromEntries(mints.filter((m) => m in prices).map((m) => [m, prices[m]]));
};

function chain(likeKind = 0): SwipeChain {
  return {
    getLikeAccount: async (w: string, m: string) => ({ pda: PDA, data: likeData(w, m, likeKind) }),
    getDevnetTx: async () => ({ ...(devnetTx as DevnetTx), signers: [KW, OTHER], accountKeys: [KW, OTHER, PDA], blockTime: nowSec() }),
    getMainnetTx: async () => null,
  } as SwipeChain;
}

function build(likeKind = 0) {
  const a = new Hono<AppEnv>();
  a.use('*', requireAuth);
  a.route(
    '/swipes',
    makeSwipeRoutes({
      chain: () => chain(likeKind),
      perks: async () => ({ verifiedSeeker: false, skrHolder: false }),
      prices: priceDep,
      info: async (_e, m) => ({ symbol: m.slice(0, 3), imageUrl: null }),
    }),
  );
  a.route('/practice', makePracticeRoutes({ prices: priceDep }));
  a.route('/', makeMeRoutes({ prices: priceDep, perks: async () => ({ verifiedSeeker: false, skrHolder: false }) }));
  a.route('/', makeMatchRoutes({ prices: priceDep, chain: () => chain(likeKind) }));
  return a;
}

async function call(a: Hono<AppEnv>, path: string, method = 'GET', body?: unknown, wallet = KW) {
  // Another date requires a client requestId; tests that do not care get a fresh one per call.
  if (path.endsWith('/add') && body && typeof body === 'object' && !('requestId' in body)) body = { ...body, requestId: crypto.randomUUID() };
  const token = await signJwt(e, wallet);
  const res = await a.request(
    path,
    {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    e,
  );
  return { status: res.status, json: (await res.json()) as any };
}

const date = (a: Hono<AppEnv>, mint: string, usdAmount: unknown, over: object = {}, wallet = KW) =>
  call(a, '/swipes', 'POST', { signature: sig(Number(mint === M1 ? 5 : mint === M2 ? 6 : 7)), network: 'devnet', mint, deck: 'fresh', kind: 'like', usdAmount, tier: 'dinner', ...over }, wallet);
const cash = async (wallet = KW) =>
  (await e.DB.prepare('SELECT practice_cash FROM users WHERE wallet = ?').bind(wallet).first<{ practice_cash: number | null }>())?.practice_cash ?? null;
const rowOf = (mint: string, wallet = KW) =>
  e.DB.prepare("SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet'").bind(wallet, mint).first<any>();

beforeEach(async () => {
  prices = { [M1]: '2', [M2]: '0.5', [M3]: '10' };
  priceCalls = [];
  await e.DB.exec('DELETE FROM swipes; DELETE FROM users; DELETE FROM cache;');
});

describe('first Practice date (POST /swipes devnet)', () => {
  it('debits the bankroll and stores the paper position', async () => {
    const a = build();
    const r = await date(a, M1, 50);
    expect(r.status).toBe(200);
    expect(r.json.recorded).toBe(true);
    expect(r.json.match).toMatchObject({ mint: M1, tier: 'dinner', qty: 25, investedUsd: 50, usdAmount: 50, entryPriceUsd: 2 });
    expect(r.json.cashUsd).toBe(950);
    expect(await cash()).toBe(950);
    expect(await rowOf(M1)).toMatchObject({ usd_amount: 50, qty: 25, entry_price_usd: 2, tier: 'dinner', closed_at: null });
  });
  it('rejects a missing, non-finite, zero or negative amount and a bad tier, recording nothing', async () => {
    const a = build();
    for (const amt of [undefined, null, 0, -5, '10', Infinity, NaN]) {
      const r = await date(a, M1, amt as number);
      expect(r.status, String(amt)).toBe(400);
      expect(r.json.error).toBe('invalid_amount');
    }
    expect((await date(a, M1, 10, { tier: 'brunch' })).json).toEqual({ error: 'invalid_request' });
    expect(await rowOf(M1)).toBeNull();
    expect(await cash()).toBeNull();
  });
  it('more than free cash: the like is kept as a match with no date, cash untouched', async () => {
    const a = build();
    const r = await date(a, M1, 1000.01);
    expect(r.json).toMatchObject({ recorded: true, bankrollShort: true, position: null, cashUsd: 1000 });
    expect(await rowOf(M1)).toMatchObject({ qty: null, usd_amount: null });
    expect((await date(a, M2, 1000)).json.bankrollShort).toBe(false); // exactly all-in is fine
    expect(await cash()).toBe(0);
    expect((await date(a, M3, 0.01)).json).toMatchObject({ bankrollShort: true, position: null });
    expect(await cash()).toBe(0);
  });
  it('concurrent double spend: only one of two dates that together exceed the cash gets a position', async () => {
    const a = build();
    const [r1, r2] = await Promise.all([date(a, M1, 600), date(a, M2, 600)]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect([r1.json.bankrollShort, r2.json.bankrollShort].sort()).toEqual([false, true]);
    expect(await cash()).toBe(400);
    const n = await e.DB.prepare("SELECT COUNT(*) AS n FROM swipes WHERE qty IS NOT NULL").first<{ n: number }>();
    expect(n!.n).toBe(1);
  });
  it('a retry of the same signature is idempotent (no second debit)', async () => {
    const a = build();
    await date(a, M1, 100);
    const again = await date(a, M1, 100);
    expect(again.status).toBe(200);
    expect(again.json.match.investedUsd).toBe(100);
    expect(await cash()).toBe(900);
  });
});

describe('Another date (POST /practice/positions/:mint/add)', () => {
  it('adds at the live price and averages the entry', async () => {
    const a = build();
    await date(a, M1, 100); // 50 tokens @ 2
    prices[M1] = '4';
    const r = await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 100, tier: 'coffee' }); // +25 @ 4
    expect(r.status).toBe(200);
    expect(r.json.match).toMatchObject({ qty: 75, investedUsd: 200, tier: 'custom', currentPriceUsd: 4 }); // $100 is not the Dinner tier
    expect(r.json.match.entryPriceUsd).toBeCloseTo(200 / 75, 10);
    expect(r.json.cashUsd).toBe(800);
    expect(await cash()).toBe(800);
  });
  it('insufficient_bankroll, invalid amount, unknown position, price outage', async () => {
    const a = build();
    await date(a, M1, 900);
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 101 })).json).toEqual({ error: 'insufficient_bankroll' });
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: -1 })).json).toEqual({ error: 'invalid_amount' });
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 5, tier: 'x' })).json).toEqual({ error: 'invalid_request' });
    expect((await call(a, `/practice/positions/${M2}/add`, 'POST', { usdAmount: 5 })).status).toBe(404);
    delete prices[M1];
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 5 })).json).toEqual({ error: 'price_unavailable' });
    expect(await cash()).toBe(100);
    expect((await rowOf(M1)).usd_amount).toBe(900);
  });
  it('concurrent adds cannot overspend', async () => {
    const a = build();
    await date(a, M1, 200);
    const [r1, r2] = await Promise.all([
      call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 500 }),
      call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 500 }),
    ]);
    const ok = [r1, r2].filter((r) => r.status === 200).length;
    expect(ok).toBe(1);
    expect(await cash()).toBe(300);
    expect((await rowOf(M1)).usd_amount).toBe(700);
  });
  it('the swipe allowance is not used by another date', async () => {
    const a = build();
    await date(a, M1, 10);
    const now = nowSec();
    for (let i = 0; i < 50; i++) {
      await e.DB.prepare("INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)")
        .bind(`al${i}`, KW, `am${i}`, `as${i}`, now)
        .run();
    }
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 10 })).status).toBe(200);
    expect((await date(a, M2, 10)).status).toBe(429);
  });
});

describe('Break up (POST /matches/:mint/unmatch, devnet)', () => {
  it('closes at the live price, credits qty x exit and hides the match', async () => {
    const a = build();
    await date(a, M1, 100); // 50 @ 2
    prices[M1] = '3';
    const r = await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, creditedUsd: 150, cashUsd: 1050 });
    expect(await rowOf(M1)).toMatchObject({ hidden: 1, exit_price_usd: 3 });
    expect((await rowOf(M1)).closed_at).toBeGreaterThan(0);
    const again = await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' });
    expect(again.json).toEqual({ ok: true, creditedUsd: 0, cashUsd: 1050 });
  });
  it('price_unavailable rather than crediting 0; the position stays open', async () => {
    const a = build();
    await date(a, M1, 100);
    delete prices[M1];
    const r = await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' });
    expect(r).toEqual({ status: 502, json: { error: 'price_unavailable' } });
    expect(await rowOf(M1)).toMatchObject({ hidden: 0, closed_at: null });
    expect(await cash()).toBe(900);
  });
  it('a legacy like without a position just hides (no price needed)', async () => {
    const a = build();
    await e.DB.prepare("INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd) VALUES ('l1', ?, 'devnet', ?, 'fresh', 'like', 'ls1', 1000, 1)")
      .bind(KW, M3)
      .run();
    delete prices[M3];
    const r = await call(a, `/matches/${M3}/unmatch`, 'POST', { network: 'devnet' });
    expect(r.json).toEqual({ ok: true, creditedUsd: 0, cashUsd: 1000 });
    expect((await rowOf(M3)).hidden).toBe(1);
  });
});

describe('re-date after a break up (POST /matches/:mint/rematch)', () => {
  it('reopens as a new position at the current price, no new transaction, debits cash, no allowance', async () => {
    const a = build();
    await date(a, M1, 100); // 50 @ 2
    prices[M1] = '4';
    await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' }); // +200 -> 1100
    prices[M1] = '5';
    const r = await call(a, `/matches/${M1}/rematch`, 'POST', { network: 'devnet', usdAmount: 250, tier: 'weekend' });
    expect(r.status).toBe(200);
    expect(r.json.match).toMatchObject({ mint: M1, qty: 50, investedUsd: 250, entryPriceUsd: 5, tier: 'weekend' });
    expect(r.json.cashUsd).toBe(850);
    expect(await rowOf(M1)).toMatchObject({ hidden: 0, closed_at: null, exit_price_usd: null, qty: 50 });
  });
  it('requires a valid amount and enough cash', async () => {
    const a = build();
    await date(a, M1, 100);
    await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' });
    expect((await call(a, `/matches/${M1}/rematch`, 'POST', { network: 'devnet' })).json).toEqual({ error: 'invalid_amount' });
    expect((await call(a, `/matches/${M1}/rematch`, 'POST', { network: 'devnet', usdAmount: 5000 })).json).toEqual({ error: 'insufficient_bankroll' });
    expect((await rowOf(M1)).hidden).toBe(1);
  });
  it('a replay of the original like signature never re-dates a broken-up row (no debit)', async () => {
    const a = build();
    await date(a, M1, 100);
    await call(a, `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' }); // +100 -> 1000
    const r = await date(a, M1, 40);
    expect(r).toMatchObject({ status: 400, json: { detail: 'already_recorded' } });
    expect(await cash()).toBe(1000);
    expect((await rowOf(M1)).hidden).toBe(1);
  });
  it('a Crush upgrade on a broken-up like reopens it as a Crush with the new amount', async () => {
    await date(build(), M1, 100);
    await call(build(), `/matches/${M1}/unmatch`, 'POST', { network: 'devnet' });
    const r = await call(build(1), '/swipes', 'POST', { signature: sig(9), network: 'devnet', mint: M1, deck: 'fresh', kind: 'super', usdAmount: 250, tier: 'weekend' });
    expect(r.status).toBe(200);
    expect(r.json.match).toMatchObject({ kind: 'super', investedUsd: 250, qty: 125, tier: 'weekend' });
    expect(await cash()).toBe(750);
  });
  it('a Crush upgrade on an open position adds to it', async () => {
    await date(build(), M1, 100);
    prices[M1] = '4';
    const r = await call(build(1), '/swipes', 'POST', { signature: sig(9), network: 'devnet', mint: M1, deck: 'fresh', kind: 'super', usdAmount: 100, tier: 'weekend' });
    expect(r.json.match).toMatchObject({ kind: 'super', investedUsd: 200, qty: 75 });
    expect(await cash()).toBe(800);
  });
});

describe('bankroll (GET /me/bankroll, POST /me/bankroll/reset)', () => {
  it('a fresh wallet has $1,000 and nothing on dates', async () => {
    const r = await call(build(), '/me/bankroll');
    expect(r.json).toEqual({ cashUsd: 1000, valueUsd: 1000, startUsd: 1000, changePct: 0, onDatesUsd: 0, runStartedAt: null, open: [] });
  });
  it('values open positions at live prices in one price call', async () => {
    const a = build();
    await date(a, M1, 100); // 50 @ 2
    await date(a, M2, 50); // 100 @ 0.5
    prices[M1] = '3';
    priceCalls = [];
    const r = await call(a, '/me/bankroll');
    expect(priceCalls).toHaveLength(1);
    expect(r.json).toMatchObject({ cashUsd: 850, onDatesUsd: 200, valueUsd: 1050, changePct: 5 });
    const p1 = r.json.open.find((p: any) => p.mint === M1);
    expect(p1).toMatchObject({ investedUsd: 100, qty: 50, entryPriceUsd: 2, currentPriceUsd: 3, valueUsd: 150, pnlUsd: 50, pnlPct: 50, tier: 'custom' });
    delete prices[M2];
    const noPrice = await call(a, '/me/bankroll');
    expect(noPrice.json.open.find((p: any) => p.mint === M2)).toMatchObject({ currentPriceUsd: null, valueUsd: null, pnlUsd: null });
    expect(noPrice.json.valueUsd).toBe(850 + 150 + 50); // unpriced at cost
  });
  it('reset closes open positions without credit, cash back to $1,000, a new run', async () => {
    const a = build();
    await date(a, M1, 300);
    const r = await call(a, '/me/bankroll/reset', 'POST');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ cashUsd: 1000, valueUsd: 1000, open: [] });
    expect(typeof r.json.runStartedAt).toBe('string');
    expect(await rowOf(M1)).toMatchObject({ exit_price_usd: null, hidden: 0 });
    expect((await rowOf(M1)).closed_at).toBeGreaterThan(0);
    // still a match, without a position; another date opens a new one
    const m = await call(a, '/matches?network=devnet');
    expect(m.json.matches[0]).toMatchObject({ mint: M1, qty: null, investedUsd: null });
    const add = await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 20 });
    expect(add.json.match).toMatchObject({ qty: 10, investedUsd: 20 });
    expect(await cash()).toBe(980);
  });
  it('is wired into the real app behind auth', async () => {
    expect((await realApp.request('/me/bankroll', {}, e)).status).toBe(401);
    expect((await realApp.request('/me/bankroll/reset', { method: 'POST' }, e)).status).toBe(401);
    expect((await realApp.request(`/practice/positions/${M1}/add`, { method: 'POST' }, e)).status).toBe(401);
  });
});

describe('legacy rows (null position columns)', () => {
  it('a legacy like shows in matches without position fields and is not in the bankroll', async () => {
    const a = build();
    await e.DB.prepare("INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd) VALUES ('l1', ?, 'devnet', ?, 'fresh', 'like', 'ls1', 1000, 1)")
      .bind(KW, M3)
      .run();
    const m = await call(a, '/matches?network=devnet');
    expect(m.json.matches[0]).toMatchObject({ mint: M3, tier: null, qty: null, investedUsd: null, usdAmount: null });
    expect((await call(a, '/me/bankroll')).json).toMatchObject({ cashUsd: 1000, open: [] });
    // another date on it opens its first position
    const add = await call(a, `/practice/positions/${M3}/add`, 'POST', { usdAmount: 50, tier: 'dinner' });
    expect(add.json.match).toMatchObject({ qty: 5, investedUsd: 50, entryPriceUsd: 10, tier: 'dinner' });
  });
});

describe('Hall of Flames, Practice (GET /leaderboard?network=devnet)', () => {
  async function seedRun(wallet: string, n: number, opts: { usd?: number; entry?: number; runAt?: number | null; opened?: number; closed?: { exit: number | null } } = {}) {
    await e.DB.prepare('INSERT INTO users (wallet, created_at, practice_cash, practice_run_at) VALUES (?, 0, ?, ?) ON CONFLICT(wallet) DO NOTHING')
      .bind(wallet, 1000 - n * (opts.usd ?? 100), opts.runAt ?? null)
      .run();
    for (let i = 0; i < n; i++) {
      const usd = opts.usd ?? 100;
      const entry = opts.entry ?? 1;
      await e.DB.prepare(
        `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, qty, opened_at, closed_at, exit_price_usd, hidden)
         VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          `${wallet}-${i}-${opts.opened ?? 0}`,
          wallet,
          `LB${wallet.slice(0, 4)}${i}${opts.opened ?? ''}`,
          `sig-${wallet}-${i}-${opts.opened ?? 0}`,
          opts.opened ?? 5000,
          entry,
          usd,
          usd / entry,
          opts.opened ?? 5000,
          opts.closed ? 6000 : null,
          opts.closed ? opts.closed.exit : null,
          opts.closed ? 1 : 0,
        )
        .run();
    }
  }
  const board = async () => (await call(build(), '/leaderboard?network=devnet')).json.rows as any[];

  it('ranks by bankroll % of the current run, needs TASTE.minPicks dates in the run', async () => {
    // winner: 5 dates of $100 at entry 1, price 2 -> 500 cash + 1000 on dates = 1500 (+50%)
    await seedRun('WinnerWallet', 5);
    // loser: 5 dates, price 0.5 -> 500 + 250 = 750 (-25%)
    await seedRun('LoserWallet', 5, { entry: 4 });
    // too few dates
    await seedRun('FewWallet', 4);
    prices = Object.fromEntries(
      Array.from({ length: 5 }, (_, i) => [
        [`LBWinn${i}`, '2'],
        [`LBLose${i}`, '2'],
        [`LBFewW${i}`, '2'],
      ]).flat(),
    );
    const rows = await board();
    expect(rows.map((r) => r.wallet)).toEqual(['WinnerWallet', 'LoserWallet']);
    expect(rows[0]).toMatchObject({ score: 50, hitRate: 100, picks: 5 });
    expect(rows[1]).toMatchObject({ score: -25, hitRate: 0, picks: 5 });
    expect(priceCalls).toHaveLength(1);
  });
  it('only dates opened in the current run count; broken-up dates in the run count as picks', async () => {
    // 5 dates before the reset (closed by it) + 3 open in the run + 2 broken up in the run
    await seedRun('RunWallet', 5, { opened: 100, closed: { exit: null } });
    await e.DB.prepare('UPDATE users SET practice_run_at = 1000, practice_cash = 1000 WHERE wallet = ?').bind('RunWallet').run();
    await seedRun('RunWallet', 3, { opened: 2000 });
    await seedRun('RunWallet', 2, { opened: 3000, closed: { exit: 3 } });
    await e.DB.prepare('UPDATE users SET practice_cash = ? WHERE wallet = ?').bind(1000 - 300 + 600, 'RunWallet').run(); // 2 break-ups credited 300 each
    prices = Object.fromEntries([0, 1, 2].map((i) => [`LBRunW${i}2000`, '1']));
    const rows = await board();
    expect(rows).toHaveLength(1);
    // value = cash 1300 + 3 open x $100 at entry = 1600 -> +60%; up: the 2 broken up at 3x
    expect(rows[0]).toMatchObject({ wallet: 'RunWallet', score: 60, picks: 5, hitRate: 40 });
  });
  it('legacy likes without a position never count', async () => {
    for (let i = 0; i < 6; i++) {
      await e.DB.prepare("INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd) VALUES (?, 'LegacyWallet', 'devnet', ?, 'fresh', 'like', ?, 1000, 1)")
        .bind(`lg${i}`, `LG${i}`, `lgs${i}`)
        .run();
    }
    expect(await board()).toEqual([]);
  });
});

describe('Practice leaderboard budget', () => {
  it('80 wallets x 5 open dates: stays within the D1 query and subrequest caps', async () => {
    const stmts = [];
    for (let w = 0; w < 80; w++) {
      const wallet = `BudgetWallet${w}`;
      stmts.push(e.DB.prepare('INSERT INTO users (wallet, created_at, practice_cash) VALUES (?, 0, 500)').bind(wallet));
      for (let i = 0; i < 5; i++) {
        stmts.push(
          e.DB.prepare(
            `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, qty, opened_at)
             VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, 5000, 1, 100, 100, 5000)`,
          ).bind(`b${w}-${i}`, wallet, `BM${w}x${i}`, `bs${w}-${i}`),
        );
      }
    }
    await e.DB.batch(stmts);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const addrs = decodeURIComponent(String(input).split('token_price/')[1].split('?')[0]).split(',');
      return new Response(JSON.stringify({ data: { attributes: { token_prices: Object.fromEntries(addrs.map((a) => [a, '2'])) } } }), {
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const q = countQueries(e);
      const token = await signJwt(e, KW);
      const res = await realApp.request('/leaderboard?network=devnet', { headers: { authorization: `Bearer ${token}` } }, q.env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { rows: { score: number }[] };
      expect(body.rows).toHaveLength(50);
      expect(body.rows[0].score).toBe(50); // 500 cash + 5 x 200
      console.log(`Practice leaderboard: ${q.count()} D1 queries, ${fetchMock.mock.calls.length} price fetches`);
      expect(q.count()).toBeLessThanOrEqual(50);
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(10);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('review fixes', () => {
  it('I1: a first date the bankroll cannot pay is still recorded as a match with no date yet', async () => {
    const a = build();
    await date(a, M2, 990); // cash 10
    const r = await date(a, M1, 50);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ recorded: true, position: null, bankrollShort: true, cashUsd: 10 });
    expect(r.json.match).toMatchObject({ mint: M1, qty: null, investedUsd: null, usdAmount: null });
    expect(await rowOf(M1)).toMatchObject({ usd_amount: null, qty: null, hidden: 0, entry_price_usd: 2 });
    expect(await cash()).toBe(10);
    // it is a match (in /matches), and Another date opens the position once cash allows
    expect((await call(a, '/matches?network=devnet')).json.matches.map((m: any) => m.mint).sort()).toEqual([M1, M2].sort());
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 50 })).json).toEqual({ error: 'insufficient_bankroll' });
    const add = await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 10, tier: 'coffee' });
    expect(add.status).toBe(200);
    expect(add.json.position).toEqual({ investedUsd: 10, qty: 5, entryPriceUsd: 2, tier: 'coffee' });
    expect(await cash()).toBe(0);
  });
  it('I1: a paid first date reports its position and bankrollShort false', async () => {
    const r = await date(build(), M1, 50);
    expect(r.json).toMatchObject({ bankrollShort: false, position: { investedUsd: 50, qty: 25, entryPriceUsd: 2, tier: 'dinner' } });
  });
  it('I1: a verified Crush upgrade the bankroll cannot pay still becomes a Crush, position untouched', async () => {
    await date(build(), M1, 100);
    await date(build(), M2, 900); // cash 0
    const r = await call(build(1), '/swipes', 'POST', { signature: sig(9), network: 'devnet', mint: M1, deck: 'fresh', kind: 'super', usdAmount: 250, tier: 'weekend' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ bankrollShort: true, match: { kind: 'super', investedUsd: 100 } });
    expect(await cash()).toBe(0);
  });
  it('I2: a retried Another date with the same requestId never debits twice', async () => {
    const a = build();
    await date(a, M1, 100);
    const body = { usdAmount: 50, tier: 'dinner', requestId: 'req-0001-abcd' };
    const r1 = await call(a, `/practice/positions/${M1}/add`, 'POST', body);
    const r2 = await call(a, `/practice/positions/${M1}/add`, 'POST', body);
    expect(r1.json).toMatchObject({ ok: true, replayed: false, cashUsd: 850 });
    expect(r2.status).toBe(200);
    expect(r2.json).toMatchObject({ ok: true, replayed: true, cashUsd: 850, position: { investedUsd: 150 } });
    const [c1, c2] = await Promise.all([
      call(a, `/practice/positions/${M1}/add`, 'POST', { ...body, requestId: 'req-0002-abcd' }),
      call(a, `/practice/positions/${M1}/add`, 'POST', { ...body, requestId: 'req-0002-abcd' }),
    ]);
    expect([c1.status, c2.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect(await cash()).toBe(800);
    expect((await rowOf(M1)).usd_amount).toBe(200);
    // a different id is a new date; a missing or malformed id is rejected
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 10, requestId: 'req-0003-abcd' })).status).toBe(200);
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', { usdAmount: 10, requestId: 'x' })).json).toEqual({ error: 'invalid_request' });
    expect(await cash()).toBe(790);
  });
  it('I2: a request id whose write failed (insufficient bankroll) is not burnt', async () => {
    const a = build();
    await date(a, M1, 950);
    const body = { usdAmount: 60, requestId: 'req-fail-0001' };
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', body)).json).toEqual({ error: 'insufficient_bankroll' });
    await call(a, `/matches/${M2}/unmatch`, 'POST', { network: 'devnet' });
    await e.DB.prepare('UPDATE users SET practice_cash = 100 WHERE wallet = ?').bind(KW).run();
    expect((await call(a, `/practice/positions/${M1}/add`, 'POST', body)).json).toMatchObject({ replayed: false, cashUsd: 40 });
  });
  it('M2/M3: amounts round to cents (min $0.01) and a tier label must match its amount', async () => {
    const a = build();
    expect((await date(a, M1, 0.004)).json).toEqual({ error: 'invalid_amount' });
    const r = await date(a, M1, 33.333, { tier: 'coffee' });
    expect(r.json.position).toMatchObject({ investedUsd: 33.33, tier: 'custom' });
    expect(await cash()).toBe(966.67);
    expect((await date(a, M2, 250, { tier: 'weekend' })).json.position.tier).toBe('weekend');
  });
  it('M4: a first date opens in the run it was recorded in (server time)', async () => {
    const a = build();
    await e.DB.prepare('INSERT INTO users (wallet, created_at, practice_run_at) VALUES (?, 0, ?)').bind(KW, nowSec() + 5).run();
    await date(a, M1, 10);
    expect((await rowOf(M1)).opened_at).toBeGreaterThanOrEqual(nowSec() - 2);
  });
});
