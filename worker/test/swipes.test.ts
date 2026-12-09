import { env } from 'cloudflare:test';
import { ALLOWANCE } from '@moonmatch/shared';
import bs58 from 'bs58';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { verifyMainnetSwap, type DevnetTx, type ParsedTx, type SwipeChain } from '../src/solana/verifySwipe';
import { makeSwipeRoutes } from '../src/swipes/routes';
import devnetTx from './fixtures/tx-devnet-like.json';
import mainnetTx from './fixtures/tx-mainnet-swap.json';

const e = env as unknown as Env;
const SW = 'SwapWallet11111111111111111111111111111111';
const MINT = 'MintLike1111111111111111111111111111111111';
const BUY_MINT = 'MintBuy1111111111111111111111111111111111111';
const SIG = '5'.repeat(88);
const SIG2 = '4'.repeat(88);

function likeData(user: string, mint: string, kind: number) {
  const d = new Uint8Array(90);
  d.set(bs58.decode(user), 8);
  d.set(bs58.decode(mint), 40);
  d[72] = kind;
  return d;
}
const key = (n: number) => bs58.encode(new Uint8Array(32).fill(n));
const KW = key(7);
const KM = key(9);
const PDA = key(11);
const nowSec = () => Math.floor(Date.now() / 1000);
const freshMainnet = (over: any = {}) => ({ ...(mainnetTx as any), blockTime: nowSec(), ...over });

interface Opts {
  like?: Uint8Array | null;
  dtx?: Partial<DevnetTx> | null;
  mtx?: unknown;
}
function chain(o: Opts = {}): SwipeChain {
  return {
    getLikeAccount: async () => {
      const data = o.like === undefined ? likeData(KW, KM, 0) : o.like;
      return data ? { pda: PDA, data } : null;
    },
    getDevnetTx: async () =>
      o.dtx === null ? null : { ...(devnetTx as DevnetTx), signers: [KW], accountKeys: [KW, PDA], blockTime: nowSec(), ...(o.dtx ?? {}) },
    getMainnetTx: async () => (o.mtx === undefined ? (freshMainnet() as ParsedTx) : (o.mtx as ParsedTx | null)),
  };
}
function build(o: Opts = {}, extra: Parameters<typeof makeSwipeRoutes>[0] = {}) {
  const a = new Hono<AppEnv>();
  a.use('*', requireAuth);
  a.route(
    '/swipes',
    makeSwipeRoutes({
      chain: () => chain(o),
      perks: async () => ({ verifiedSeeker: false, skrHolder: false }),
      prices: async (_e, m) => ({ [m[0]]: '0.5' }),
      solPrice: async () => 200,
      info: async () => ({ symbol: 'MOON', imageUrl: 'http://img' }),
      ...extra,
    }),
  );
  return a;
}
async function post(a: Hono<AppEnv>, body: object, wallet = KW) {
  const token = await signJwt(e, wallet);
  return a.request(
    '/swipes',
    { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
    e,
  );
}
const devBody = (over: object = {}) => ({ signature: SIG, network: 'devnet', mint: KM, deck: 'fresh', kind: 'like', usdAmount: 10, ...over });
const count = async () => (await e.DB.prepare('SELECT COUNT(*) AS n FROM swipes').first<{ n: number }>())!.n;

beforeEach(async () => {
  await e.DB.exec('DELETE FROM swipes; DELETE FROM users;');
});

describe('POST /swipes devnet', () => {
  it('records a verified like with price and token info', async () => {
    const res = await post(build(), devBody());
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j.recorded).toBe(true);
    expect(j.match).toMatchObject({ mint: KM, symbol: 'MOON', imageUrl: 'http://img', entryPriceUsd: 0.5, kind: 'like', usdAmount: 10, investedUsd: 10, qty: 20, tier: null });
    const row = await e.DB.prepare('SELECT block_time FROM swipes').first<{ block_time: number }>();
    expect(Math.abs(row!.block_time - nowSec())).toBeLessThan(5);
  });
  it('400 on PDA user mismatch', async () => {
    const res = await post(build({ like: likeData(KM, KM, 0) }), devBody());
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'verification_failed', detail: 'user_mismatch' });
    expect(await count()).toBe(0);
  });
  it('400 on kind mismatch', async () => {
    const res = await post(build(), devBody({ kind: 'super' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'kind_mismatch' });
  });
  it('400 when meta.err set', async () => {
    const res = await post(build({ dtx: { err: { InstructionError: [0, 'x'] } } }), devBody());
    expect(await res.json()).toMatchObject({ detail: 'tx_failed' });
  });
  it('400 when wallet is not a signer or program not invoked or no like account', async () => {
    expect(await (await post(build({ dtx: { signers: [KM] } }), devBody())).json()).toMatchObject({ detail: 'wallet_not_signer' });
    expect(await (await post(build({ dtx: { programIds: ['11111111111111111111111111111111'] } }), devBody())).json()).toMatchObject({ detail: 'program_not_invoked' });
    expect(await (await post(build({ like: null }), devBody())).json()).toMatchObject({ detail: 'like_account_not_found' });
  });
  it('duplicate signature returns the same row without a second insert', async () => {
    const a = build();
    const r1 = (await (await post(a, devBody())).json()) as any;
    const r2 = (await (await post(a, devBody())).json()) as any;
    expect(r2.match).toEqual(r1.match);
    expect(await count()).toBe(1);
  });
  it('400 already_recorded for same wallet+mint with a different signature', async () => {
    const a = build();
    await post(a, devBody());
    const res = await post(a, devBody({ signature: SIG2 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'already_recorded' });
    expect(await count()).toBe(1);
  });
  it('429 when the daily allowance is used up', async () => {
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < ALLOWANCE.base; i++) {
      await e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)",
      ).bind(`id${i}`, KW, `m${i}`, `s${i}`, now).run();
    }
    const res = await post(build(), devBody());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'allowance_exceeded' });
  });
  it('502 price_unavailable and nothing recorded when price lookup fails', async () => {
    const res = await post(build({}, { prices: async () => ({}) }), devBody());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'price_unavailable' });
    expect(await count()).toBe(0);
  });
  it('null symbol/image when token info unavailable', async () => {
    const res = await post(build({}, { info: async () => { throw new Error('x'); } }), devBody());
    expect(res.status).toBe(200);
    const row = await e.DB.prepare('SELECT symbol, image_url FROM swipes').first<any>();
    expect(row).toEqual({ symbol: null, image_url: null });
  });
});

describe('POST /swipes devnet super upgrade', () => {
  const superChain = () => build({ like: likeData(KW, KM, 1) });
  const rowOf = () => e.DB.prepare('SELECT kind, signature FROM swipes WHERE wallet = ? AND mint = ?').bind(KW, KM).first<{ kind: string; signature: string }>();

  it('upgrades an existing like to super, keeping the original row and signature', async () => {
    await post(build(), devBody());
    const res = await post(superChain(), devBody({ signature: SIG2, kind: 'super' }));
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j).toMatchObject({ recorded: true, match: { mint: KM, kind: 'super', signature: SIG } });
    expect(await rowOf()).toEqual({ kind: 'super', signature: SIG });
    expect(await count()).toBe(1);
  });
  it('repeating the same upgrade is idempotent', async () => {
    await post(build(), devBody());
    const a = superChain();
    const r1 = (await (await post(a, devBody({ signature: SIG2, kind: 'super' }))).json()) as any;
    const res = await post(a, devBody({ signature: SIG2, kind: 'super' }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).match).toEqual(r1.match);
    expect(await count()).toBe(1);
  });
  it('an upgrade on a hidden row un-hides it; a replay of it later does not', async () => {
    await post(build(), devBody());
    await e.DB.prepare('UPDATE swipes SET hidden = 1').run();
    const hidden = () => e.DB.prepare('SELECT hidden FROM swipes').first<{ hidden: number }>().then((r) => r!.hidden);
    expect((await post(superChain(), devBody({ signature: SIG2, kind: 'super' }))).status).toBe(200);
    expect(await hidden()).toBe(0);
    // a replay of that upgrade after a later break up does not re-date (that is the rematch route)
    await e.DB.prepare('UPDATE swipes SET hidden = 1').run();
    expect(await (await post(superChain(), devBody({ signature: SIG2, kind: 'super' }))).json()).toMatchObject({ detail: 'already_recorded' });
    expect(await hidden()).toBe(1);
  });
  it('a replay of the original signature on a hidden (broken-up) row is already_recorded and stays hidden', async () => {
    await post(build(), devBody());
    await e.DB.prepare('UPDATE swipes SET hidden = 1').run();
    const res = await post(build(), devBody());
    expect(await res.json()).toMatchObject({ detail: 'already_recorded' });
    expect((await e.DB.prepare('SELECT hidden FROM swipes').first<{ hidden: number }>())!.hidden).toBe(1);
  });
  it('super on a row that is already super is already_recorded', async () => {
    await post(superChain(), devBody({ kind: 'super' }));
    const res = await post(superChain(), devBody({ signature: SIG2, kind: 'super' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'already_recorded' });
  });
  it('verifies the upgrade signature (PDA must now be kind 1) and leaves the row alone on failure', async () => {
    await post(build(), devBody());
    const res = await post(build(), devBody({ signature: SIG2, kind: 'super' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'kind_mismatch' });
    expect((await rowOf())!.kind).toBe('like');
    const notSigner = await post(build({ like: likeData(KW, KM, 1), dtx: { signers: [KM] } }), devBody({ signature: SIG2, kind: 'super' }));
    expect(await notSigner.json()).toMatchObject({ detail: 'wallet_not_signer' });
    expect((await rowOf())!.kind).toBe('like');
  });
  it('an upgrade is not counted against the daily allowance', async () => {
    await post(build(), devBody());
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < ALLOWANCE.base; i++) {
      await e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)",
      ).bind(`up${i}`, KW, `um${i}`, `us${i}`, now).run();
    }
    const res = await post(superChain(), devBody({ signature: SIG2, kind: 'super' }));
    expect(res.status).toBe(200);
    expect((await rowOf())!.kind).toBe('super');
  });
});

describe('verifyMainnetSwap', () => {
  it('buy with correct lamportsSpent', () => {
    expect(verifyMainnetSwap(mainnetTx as unknown as ParsedTx, SW, BUY_MINT)).toEqual({ ok: true, side: 'buy', lamportsSpent: 100005000, tokens: null });
  });
  it('wrong mint -> not ok', () => {
    expect(verifyMainnetSwap(mainnetTx as unknown as ParsedTx, SW, MINT).ok).toBe(false);
  });
  it('non-signer or failed tx -> not ok', () => {
    expect(verifyMainnetSwap(mainnetTx as unknown as ParsedTx, MINT, BUY_MINT).ok).toBe(false);
    const failed = { ...mainnetTx, meta: { ...mainnetTx.meta, err: { x: 1 } } } as unknown as ParsedTx;
    expect(verifyMainnetSwap(failed, SW, BUY_MINT).ok).toBe(false);
  });
  it('sell detected', () => {
    const sell = JSON.parse(JSON.stringify(mainnetTx));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    sell.meta.postBalances[0] = 5100000000;
    expect(verifyMainnetSwap(sell, SW, BUY_MINT)).toMatchObject({ ok: true, side: 'sell', lamportsSpent: -100000000 });
  });
});

describe('POST /swipes mainnet', () => {
  const mBody = (over: object = {}) => ({ signature: SIG, network: 'mainnet', mint: BUY_MINT, deck: 'ai', kind: 'like', ...over });
  it('records a buy with usd_amount from SOL spent', async () => {
    const res = await post(build(), mBody(), SW);
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j.match.usdAmount).toBeCloseTo(0.100005 * 200, 6);
    expect(j.match.network).toBe('mainnet');
  });
  it('400 side_mismatch when a sell is submitted as a like', async () => {
    const sell = JSON.parse(JSON.stringify(freshMainnet()));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    const res = await post(build({ mtx: sell }), mBody(), SW);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'side_mismatch' });
  });
  it('records a sell only with side sell: negative usd, exempt from allowance', async () => {
    const sell = JSON.parse(JSON.stringify(freshMainnet()));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    sell.meta.postBalances[0] = 5100000000;
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < ALLOWANCE.base; i++) {
      await e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)",
      ).bind(`id${i}`, SW, `m${i}`, `s${i}`, now).run();
    }
    const res = await post(build({ mtx: sell }), mBody({ side: 'sell' }), SW);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).match.usdAmount).toBeCloseTo(-20, 6);
  });
  it('stores sell_percent on a sell row', async () => {
    const sell = JSON.parse(JSON.stringify(freshMainnet()));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    sell.meta.postBalances[0] = 5100000000;
    const res = await post(build({ mtx: sell }), mBody({ side: 'sell', percent: 100 }), SW);
    expect(res.status).toBe(200);
    expect((await e.DB.prepare('SELECT sell_percent FROM swipes').first<any>()).sell_percent).toBe(100);
  });
  it('a sell without percent stores null; a buy never stores one', async () => {
    const sell = JSON.parse(JSON.stringify(freshMainnet()));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    sell.meta.postBalances[0] = 5100000000;
    expect((await post(build({ mtx: sell }), mBody({ side: 'sell' }), SW)).status).toBe(200);
    expect((await e.DB.prepare('SELECT sell_percent FROM swipes').first<any>()).sell_percent).toBeNull();
  });
  it('400 invalid_request for a bad percent or a percent on a buy', async () => {
    for (const over of [
      { side: 'sell', percent: 0 },
      { side: 'sell', percent: 101 },
      { side: 'sell', percent: -5 },
      { side: 'sell', percent: '50' },
      { side: 'sell', percent: null },
      { side: 'buy', percent: 50 },
      { percent: 100 },
    ]) {
      const res = await post(build(), mBody(over), SW);
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
    expect((await e.DB.prepare('SELECT COUNT(*) c FROM swipes').first<any>()).c).toBe(0);
  });
  it('stores the dating tier of a buy; rejects an unknown tier or a tier on a sell', async () => {
    const bad = await post(build(), mBody({ tier: 'brunch' }), SW);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_request' });
    expect((await post(build(), mBody({ side: 'sell', tier: 'coffee' }), SW)).status).toBe(400);
    const res = await post(build(), mBody({ tier: 'weekend', usdAmount: 999 }), SW);
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j.match.tier).toBe('weekend');
    expect(j.match.usdAmount).toBeCloseTo(0.100005 * 200, 6); // mainnet ignores usdAmount: the verified SOL spend counts
    expect(j.cashUsd).toBeUndefined();
    expect((await e.DB.prepare('SELECT tier, qty FROM swipes').first<any>())).toEqual({ tier: 'weekend', qty: null });
  });
  it('400 on wrong mint', async () => {
    const res = await post(build(), mBody({ mint: KM }), SW);
    expect(await res.json()).toMatchObject({ detail: 'swap_not_verified' });
  });
  it('stores the chosen date amount and the tokens actually received', async () => {
    const t = JSON.parse(JSON.stringify(freshMainnet()));
    t.meta.preTokenBalances[0].uiTokenAmount.decimals = 6;
    t.meta.postTokenBalances[0].uiTokenAmount.decimals = 6;
    expect((await post(build({ mtx: t }), mBody({ tier: 'dinner', usdAmount: 5 }), SW)).status).toBe(200);
    const row = await e.DB.prepare('SELECT date_usd, qty, another_date, usd_amount FROM swipes').first<any>();
    expect(row.date_usd).toBe(5);
    expect(row.qty).toBeCloseTo(0.5, 9); // 500000 raw at 6 decimals
    expect(row.another_date).toBe(0);
    expect(row.usd_amount).toBeCloseTo(0.100005 * 200, 6); // the daily cap still counts the SOL spent
  });
});

describe('Real allowance: first dates only', () => {
  const mBody = (over: object = {}) => ({ signature: SIG, network: 'mainnet', mint: BUY_MINT, deck: 'ai', kind: 'like', ...over });
  const useUp = async () => {
    const now = nowSec();
    for (let i = 0; i < ALLOWANCE.base; i++) {
      await e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)",
      ).bind(`id${i}`, SW, `m${i}`, `s${i}`, now).run();
    }
  };
  const holdBuy = (id: string, t: number, usd = 25) =>
    e.DB.prepare(
      "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount) VALUES (?, ?, 'mainnet', ?, 'ai', 'like', ?, ?, 0.5, ?)",
    ).bind(id, SW, BUY_MINT, `sig${id}`, t, usd).run();

  it('a buy into a held position is not blocked by, nor counted against, the like allowance', async () => {
    await holdBuy('h1', nowSec() - 86_400 * 2);
    await useUp();
    const res = await post(build(), mBody({ usdAmount: 5, tier: 'dinner' }), SW);
    expect(res.status).toBe(200);
    expect((await e.DB.prepare('SELECT another_date FROM swipes WHERE signature = ?').bind(SIG).first<any>()).another_date).toBe(1);
    const { rightSwipesUsedToday } = await import('../src/swipes/usage');
    expect(await rightSwipesUsedToday(e, SW)).toBe(ALLOWANCE.base);
  });
  it('a first date (no position held) is still blocked when the allowance is used up', async () => {
    await useUp();
    expect((await post(build(), mBody(), SW)).status).toBe(429);
  });
  it('a sold-out position is a first date again', async () => {
    const t = nowSec() - 86_400 * 2;
    await holdBuy('h1', t);
    await e.DB.prepare(
      "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, sell_percent) VALUES ('s1', ?, 'mainnet', ?, 'ai', 'like', 'sigs1', ?, 0.5, -20, 100)",
    ).bind(SW, BUY_MINT, t + 10).run();
    await useUp();
    expect((await post(build(), mBody(), SW)).status).toBe(429);
  });
});

describe('realPositionOf', () => {
  it('only buys since the last full sell count: $25 sold out then a $1 re-buy shows $1', async () => {
    const { realPositionOf } = await import('../src/swipes/realPosition');
    expect(
      realPositionOf([
        { usd_amount: 25.4, date_usd: 25, qty: 50, sell_percent: null },
        { usd_amount: -24, date_usd: null, qty: null, sell_percent: 100 },
        { usd_amount: 1.4, date_usd: 1, qty: 2, sell_percent: null },
      ]),
    ).toEqual({ investedUsd: 1, qty: 2 });
  });
  it('a 50% sell halves invested and holding', async () => {
    const { realPositionOf } = await import('../src/swipes/realPosition');
    expect(
      realPositionOf([
        { usd_amount: 25.4, date_usd: 25, qty: 50, sell_percent: null },
        { usd_amount: -12, date_usd: null, qty: null, sell_percent: 50 },
        { usd_amount: 5.3, date_usd: 5, qty: 4, sell_percent: null },
      ]),
    ).toEqual({ investedUsd: 17.5, qty: 29 });
  });
  it('unknown tokens on a counted buy leave holding unknown (never guessed); sold out is no position', async () => {
    const { realPositionOf } = await import('../src/swipes/realPosition');
    expect(realPositionOf([{ usd_amount: 1.4, date_usd: null, qty: null, sell_percent: null }])).toEqual({
      investedUsd: 1.4,
      qty: null,
    });
    expect(
      realPositionOf([
        { usd_amount: 5, date_usd: 5, qty: 1, sell_percent: null },
        { usd_amount: -5, date_usd: null, qty: null, sell_percent: 100 },
      ]),
    ).toEqual({ investedUsd: null, qty: null });
  });
});

describe('hardening', () => {
  const mBody = (over: object = {}) => ({ signature: SIG, network: 'mainnet', mint: BUY_MINT, deck: 'ai', kind: 'like', ...over });
  const sellTx = (post0: number) => {
    const t = JSON.parse(JSON.stringify(freshMainnet()));
    t.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    t.meta.postBalances[0] = post0;
    return t;
  };
  it('sell into SPL (SOL delta = fees only) is stored negative, kind like, and not counted toward allowance', async () => {
    const res = await post(build({ mtx: sellTx(4999995000) }), mBody({ side: 'sell', kind: 'super' }), SW);
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j.match.usdAmount).toBeLessThan(0);
    expect(j.match.kind).toBe('like');
    expect((await e.DB.prepare('SELECT kind FROM swipes').first<any>()).kind).toBe('like');
    const { rightSwipesUsedToday } = await import('../src/swipes/usage');
    expect(await rightSwipesUsedToday(e, SW)).toBe(0);
  });
  it('buy that closes a token account (SOL gained) is clamped to >= 0 and still counts', async () => {
    const t = JSON.parse(JSON.stringify(freshMainnet()));
    t.meta.postBalances[0] = 5002000000;
    const res = await post(build({ mtx: t }), mBody(), SW);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).match.usdAmount).toBe(0);
    const { rightSwipesUsedToday } = await import('../src/swipes/usage');
    expect(await rightSwipesUsedToday(e, SW)).toBe(1);
  });
  it('400 tx_too_old for stale or null blockTime (devnet and mainnet)', async () => {
    const old = nowSec() - 1801;
    expect(await (await post(build({ dtx: { blockTime: old } }), devBody())).json()).toMatchObject({ detail: 'tx_too_old' });
    expect(await (await post(build({ dtx: { blockTime: null } }), devBody())).json()).toMatchObject({ detail: 'tx_too_old' });
    expect(await (await post(build({ mtx: freshMainnet({ blockTime: old }) }), mBody(), SW)).json()).toMatchObject({ detail: 'tx_too_old' });
    expect(await (await post(build({ mtx: freshMainnet({ blockTime: null }) }), mBody(), SW)).json()).toMatchObject({ detail: 'tx_too_old' });
    expect(await count()).toBe(0);
  });
  it('400 pda_not_in_tx when the like PDA is not among the tx accounts', async () => {
    const res = await post(build({ dtx: { accountKeys: [KW] } }), devBody());
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'pda_not_in_tx' });
  });
  it('race: two different-signature requests for the same devnet wallet+mint record exactly one', async () => {
    const a = build();
    const [r1, r2] = await Promise.all([post(a, devBody()), post(a, devBody({ signature: SIG2 }))]);
    const bodies = await Promise.all([r1.json(), r2.json()]);
    expect([r1.status, r2.status].sort()).toEqual([200, 400]);
    expect(bodies.some((b: any) => b.detail === 'already_recorded')).toBe(true);
    expect(await count()).toBe(1);
  });
});

describe('auth', () => {
  it('401 without token', async () => {
    const res = await build().request('/swipes', { method: 'POST' }, e);
    expect(res.status).toBe(401);
  });
});
