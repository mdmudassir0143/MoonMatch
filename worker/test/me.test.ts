import { env } from 'cloudflare:test';
import { DEFAULT_SPEND } from '@moonmatch/shared';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import { signJwt } from '../src/auth/jwt';
import { requireAuth } from '../src/auth/middleware';
import type { AppEnv, Env } from '../src/env';
import { makeMeRoutes } from '../src/me/routes';
import { FAUCET_DAILY_CAP, parseFaucetSecretKey, type FaucetChain } from '../src/solana/faucet';
import { dailyAllowance, getPerks, isSgtMintData, SGT_COLLECTION, type PerksChain } from '../src/solana/perks';
import bs58 from 'bs58';
import { cacheWritesFail } from './cache-env';

const e = env as unknown as Env;
const WALLET = 'FaucetWallet1111111111111111111111111111111';

const failCacheWrites = (): Env => cacheWritesFail(e);

function build(chain: FaucetChain, perks = { verifiedSeeker: false, skrHolder: false }) {
  const a = new Hono<AppEnv>();
  a.use('*', requireAuth);
  a.route('/', makeMeRoutes({ faucetChain: () => chain, perks: async () => perks }));
  return a;
}
async function call(a: Hono<AppEnv>, path: string, method = 'GET', wallet = WALLET) {
  const token = await signJwt(e, wallet);
  return a.request(path, { method, headers: { authorization: `Bearer ${token}` } }, e);
}
function fakeChain(lamports: number, fail = false, confirm: Awaited<ReturnType<FaucetChain['confirm']>> = 'confirmed') {
  const sent: number[] = [];
  const chain: FaucetChain = {
    getBalance: async () => lamports,
    sendTransfer: async (_w, l) => {
      if (fail) throw new Error('rpc down');
      sent.push(l);
      return 'sig123';
    },
    confirm: async () => confirm,
  };
  return { chain, sent };
}
const drops = async () => (await e.DB.prepare('SELECT COUNT(*) AS n FROM faucet_drops').first<{ n: number }>())!.n;

beforeEach(async () => {
  await e.DB.exec('DELETE FROM faucet_drops; DELETE FROM swipes; DELETE FROM users;');
});

describe('POST /faucet', () => {
  it('sends when balance is low, then cooldown', async () => {
    const { chain, sent } = fakeChain(0.01 * 1e9);
    const a = build(chain);
    const r1 = await call(a, '/faucet', 'POST');
    expect(await r1.json()).toEqual({ sent: true, signature: 'sig123' });
    expect(sent).toEqual([0.05 * 1e9]);
    const r2 = await call(a, '/faucet', 'POST');
    expect(await r2.json()).toEqual({ sent: false, reason: 'cooldown' });
  });
  it('balance_ok when funded, records nothing', async () => {
    const a = build(fakeChain(0.5 * 1e9).chain);
    expect(await (await call(a, '/faucet', 'POST')).json()).toEqual({ sent: false, reason: 'balance_ok' });
    const n = await e.DB.prepare('SELECT COUNT(*) AS n FROM faucet_drops').first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
  it('503 faucet_unavailable when transfer throws, no drop recorded', async () => {
    const a = build(fakeChain(0, true).chain);
    const r = await call(a, '/faucet', 'POST');
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: 'faucet_unavailable' });
    const n = await e.DB.prepare('SELECT COUNT(*) AS n FROM faucet_drops').first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
  it('concurrent requests send exactly once', async () => {
    const { chain, sent } = fakeChain(0);
    const slow: FaucetChain = { ...chain, sendTransfer: async (w, l) => { await new Promise((r) => setTimeout(r, 20)); return chain.sendTransfer(w, l); } };
    const a = build(slow);
    const rs = await Promise.all([call(a, '/faucet', 'POST'), call(a, '/faucet', 'POST')]);
    const bodies = (await Promise.all(rs.map((r) => r.json()))) as { sent: boolean; reason?: string }[];
    expect(sent.length).toBe(1);
    expect(bodies.filter((b) => b.sent).length).toBe(1);
    expect(bodies.find((b) => !b.sent)?.reason).toBe('cooldown');
  });
  it('keeps the drop (and answers sent) when the send succeeded but confirmation timed out', async () => {
    const a = build(fakeChain(0, false, 'timeout').chain);
    expect(await (await call(a, '/faucet', 'POST')).json()).toEqual({ sent: true, signature: 'sig123' });
    expect(await drops()).toBe(1);
    expect(await (await call(a, '/faucet', 'POST')).json()).toEqual({ sent: false, reason: 'cooldown' });
  });
  it('releases the claim when the transfer lands but fails on-chain', async () => {
    const r = await call(build(fakeChain(0, false, 'failed').chain), '/faucet', 'POST');
    expect(r.status).toBe(503);
    expect(await drops()).toBe(0);
  });
  it('global cap: 503 faucet_unavailable once 200 drops went out today (UTC)', async () => {
    const midnight = new Date().setUTCHours(0, 0, 0, 0);
    const stmts = [];
    for (let i = 0; i < FAUCET_DAILY_CAP - 1; i++) {
      stmts.push(e.DB.prepare('INSERT INTO faucet_drops (wallet, at) VALUES (?, ?)').bind(`other${i}`, midnight + i));
    }
    stmts.push(e.DB.prepare('INSERT INTO faucet_drops (wallet, at) VALUES (?, ?)').bind('yesterday', midnight - 1000));
    await e.DB.batch(stmts);
    const { chain, sent } = fakeChain(0);
    expect(await (await call(build(chain), '/faucet', 'POST', 'CapWalletA')).json()).toEqual({ sent: true, signature: 'sig123' });
    const r = await call(build(chain), '/faucet', 'POST', 'CapWalletB');
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: 'faucet_unavailable' });
    expect(sent.length).toBe(1);
    const b = await e.DB.prepare('SELECT COUNT(*) AS n FROM faucet_drops WHERE wallet = ?').bind('CapWalletB').first<{ n: number }>();
    expect(b!.n).toBe(0);
  });
  it('requires auth', async () => {
    const r = await build(fakeChain(0).chain).request('/faucet', { method: 'POST' }, e);
    expect(r.status).toBe(401);
  });
});

describe('parseFaucetSecretKey', () => {
  const bytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 7 + 3) % 256);
  it('accepts base58', () => {
    expect(parseFaucetSecretKey(bs58.encode(bytes))).toEqual(bytes);
    expect(parseFaucetSecretKey(`  ${bs58.encode(bytes)}\n`)).toEqual(bytes);
  });
  it('accepts a solana-keygen JSON byte array', () => {
    expect(parseFaucetSecretKey(JSON.stringify([...bytes]))).toEqual(bytes);
    expect(parseFaucetSecretKey(`[${[...bytes].join(', ')}]\n`)).toEqual(bytes);
  });
  it('rejects anything else', () => {
    expect(() => parseFaucetSecretKey('')).toThrow();
    expect(() => parseFaucetSecretKey('[1,2,3]')).toThrow();
    expect(() => parseFaucetSecretKey(JSON.stringify([...bytes.slice(0, 63), 256]))).toThrow();
    expect(() => parseFaucetSecretKey(bs58.encode(bytes.slice(0, 32)))).toThrow();
    expect(() => parseFaucetSecretKey('not-base58-0OIl')).toThrow();
  });
});

describe('dailyAllowance', () => {
  it('10 / 35 / 20 / 45', () => {
    expect(dailyAllowance({ verifiedSeeker: false, skrHolder: false })).toBe(10);
    expect(dailyAllowance({ verifiedSeeker: false, skrHolder: true })).toBe(35);
    expect(dailyAllowance({ verifiedSeeker: true, skrHolder: false })).toBe(20);
    expect(dailyAllowance({ verifiedSeeker: true, skrHolder: true })).toBe(45);
  });
});

describe('getPerks', () => {
  it('applies SKR threshold and caches for reuse', async () => {
    let calls = 0;
    const chain: PerksChain = {
      getSkrBalance: async () => (calls++, 100),
      hasSgt: async () => true,
    };
    const w = 'PerksWallet' + Math.random();
    expect(await getPerks(e, w, chain)).toEqual({ verifiedSeeker: true, skrHolder: true });
    expect(await getPerks(e, w, chain)).toEqual({ verifiedSeeker: true, skrHolder: true });
    expect(calls).toBe(1);
    const low: PerksChain = { getSkrBalance: async () => 99.9, hasSgt: async () => false };
    expect(await getPerks(e, 'other' + Math.random(), low)).toEqual({ verifiedSeeker: false, skrHolder: false });
  });
  it('returns perks even when they cannot be cached', async () => {
    const chain: PerksChain = { getSkrBalance: async () => 100, hasSgt: async () => false };
    expect(await getPerks(failCacheWrites(), 'kv' + Math.random(), chain)).toEqual({ verifiedSeeker: false, skrHolder: true });
  });
});

describe('isSgtMintData', () => {
  it('accepts a mint with group + metadata pointer = SGT group, rejects others', () => {
    const mk = (group: Uint8Array) => {
      const d = new Uint8Array(166 + 4 + 64 + 4 + 72);
      d[165] = 1;
      const dv = new DataView(d.buffer);
      dv.setUint16(166, 18, true);
      dv.setUint16(168, 64, true);
      d.set(bs58.decode(SGT_COLLECTION), 170 + 32);
      dv.setUint16(234, 23, true);
      dv.setUint16(236, 72, true);
      d.set(group, 238 + 32);
      return d;
    };
    expect(isSgtMintData(mk(bs58.decode(SGT_COLLECTION)))).toBe(true);
    expect(isSgtMintData(mk(new Uint8Array(32).fill(7)))).toBe(false);
    expect(isSgtMintData(new Uint8Array(10))).toBe(false);
  });
});

describe('GET /me', () => {
  it('defaults spend and reports allowance/usage (excluding sells)', async () => {
    const midnight = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
    const ins = (id: string, net: string, t: number, usd: number) =>
      e.DB.prepare(
        "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, usd_amount) VALUES (?,?,?,?,?,?,?,?,?)",
      ).bind(id, WALLET, net, 'm', 'trending', 'like', 'sig' + id, t, usd).run();
    await ins('1', 'devnet', midnight + 5, 5);
    await ins('2', 'mainnet', midnight + 6, 1);
    await ins('3', 'mainnet', midnight + 7, -4); // sell, excluded
    await ins('4', 'mainnet', midnight - 100, 5); // yesterday
    const a = build(fakeChain(0).chain, { verifiedSeeker: true, skrHolder: false });
    const r = await call(a, '/me');
    expect(await r.json()).toEqual({
      wallet: WALLET,
      verifiedSeeker: true,
      skrHolder: false,
      dailyAllowance: 20,
      rightSwipesUsedToday: 2,
      spentTodayUsd: 1,
      spend: DEFAULT_SPEND,
      alertsEnabled: true,
    });
  });

  it('a Real "Another date" buy is not a right swipe', async () => {
    const midnight = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
    await e.DB.prepare(
      "INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, usd_amount, another_date) VALUES ('a', ?, 'mainnet', 'm', 'fresh', 'like', 'sa', ?, 5, 1)",
    ).bind(WALLET, midnight + 5).run();
    const r = await call(build(fakeChain(0).chain, { verifiedSeeker: false, skrHolder: false }), '/me');
    expect(await r.json()).toMatchObject({ rightSwipesUsedToday: 0, spentTodayUsd: 5 });
  });
  it('returns stored spend_json', async () => {
    const spend = { ...DEFAULT_SPEND, dailyCapUsd: 7 };
    await e.DB.prepare('INSERT INTO users (wallet, created_at, spend_json) VALUES (?,?,?)')
      .bind(WALLET, 1, JSON.stringify(spend)).run();
    const body = (await (await call(build(fakeChain(0).chain), '/me')).json()) as { spend: unknown };
    expect(body.spend).toEqual(spend);
  });
});
