import { env } from 'cloudflare:test';
import { MOONMATCH_PROGRAM_ID } from '@moonmatch/shared';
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
const W = 'LikeWallet11111111111111111111111111111111';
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
// bs58.decode of these placeholder strings may not be 32 bytes; build wallets/mints from real 32-byte keys instead.
const key = (n: number) => bs58.encode(new Uint8Array(32).fill(n));
const KW = key(7);
const KM = key(9);

interface Opts {
  like?: Uint8Array | null;
  dtx?: Partial<DevnetTx> | null;
  mtx?: unknown;
}
function chain(o: Opts = {}): SwipeChain {
  return {
    getLikeAccount: async () => (o.like === undefined ? likeData(KW, KM, 0) : o.like),
    getDevnetTx: async () =>
      o.dtx === null ? null : { ...(devnetTx as DevnetTx), signers: [KW], ...(o.dtx ?? {}) },
    getMainnetTx: async () => (o.mtx === undefined ? (mainnetTx as unknown as ParsedTx) : (o.mtx as ParsedTx | null)),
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
const devBody = (over: object = {}) => ({ signature: SIG, network: 'devnet', mint: KM, deck: 'fresh', kind: 'like', ...over });
const count = async () => (await e.DB.prepare('SELECT COUNT(*) AS n FROM swipes').first<{ n: number }>())!.n;

beforeEach(async () => {
  await e.DB.exec('DELETE FROM swipes;');
});

describe('POST /swipes devnet', () => {
  it('records a verified like with price and token info', async () => {
    const res = await post(build(), devBody());
    expect(res.status).toBe(200);
    const j = (await res.json()) as any;
    expect(j.recorded).toBe(true);
    expect(j.match).toMatchObject({ mint: KM, symbol: 'MOON', imageUrl: 'http://img', entryPriceUsd: 0.5, kind: 'like', usdAmount: null });
    const row = await e.DB.prepare('SELECT block_time FROM swipes').first<{ block_time: number }>();
    expect(row!.block_time).toBe(1765200000);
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
    for (let i = 0; i < 50; i++) {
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

describe('verifyMainnetSwap', () => {
  it('buy with correct lamportsSpent', () => {
    expect(verifyMainnetSwap(mainnetTx as unknown as ParsedTx, SW, BUY_MINT)).toEqual({ ok: true, side: 'buy', lamportsSpent: 100005000 });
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
    const sell = JSON.parse(JSON.stringify(mainnetTx));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    const res = await post(build({ mtx: sell }), mBody(), SW);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'side_mismatch' });
  });
  it('records a sell only with side sell: negative usd, exempt from allowance', async () => {
    const sell = JSON.parse(JSON.stringify(mainnetTx));
    sell.meta.preTokenBalances[0].uiTokenAmount.amount = '900000';
    sell.meta.postBalances[0] = 5100000000;
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < 50; i++) {
      await e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time) VALUES (?, ?, 'devnet', ?, 'fresh', 'like', ?, ?)",
      ).bind(`id${i}`, SW, `m${i}`, `s${i}`, now).run();
    }
    const res = await post(build({ mtx: sell }), mBody({ side: 'sell' }), SW);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).match.usdAmount).toBeCloseTo(-20, 6);
  });
  it('400 on wrong mint', async () => {
    const res = await post(build(), mBody({ mint: KM }), SW);
    expect(await res.json()).toMatchObject({ detail: 'swap_not_verified' });
  });
});

describe('auth', () => {
  it('401 without token', async () => {
    const res = await build().request('/swipes', { method: 'POST' }, e);
    expect(res.status).toBe(401);
  });
});
void MOONMATCH_PROGRAM_ID;
void W;
