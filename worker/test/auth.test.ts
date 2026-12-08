import { env } from 'cloudflare:test';
import { ed25519 } from '@noble/curves/ed25519.js';
import { createSignInMessage } from '@solana/wallet-standard-util';
import bs58 from 'bs58';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { requireAuth } from '../src/auth/middleware';
import { signJwt } from '../src/auth/jwt';
import { NONCE_RATE_LIMIT, NONCE_TTL_MS, purgeExpiredNonces, SIWS_DOMAIN } from '../src/auth/siws';
import type { AppEnv, Env } from '../src/env';
import { app } from '../src/index';

const e = env as unknown as Env;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

function newKey() {
  const secret = ed25519.utils.randomSecretKey();
  return { secret, address: bs58.encode(ed25519.getPublicKey(secret)) };
}

async function getNonce(): Promise<string> {
  const res = await app.request('/auth/nonce', {}, e);
  expect(res.status).toBe(200);
  return ((await res.json()) as { nonce: string }).nonce;
}

function build(opts: { address: string; nonce: string; domain?: string; signWith?: Uint8Array }) {
  const msg = createSignInMessage({
    domain: opts.domain ?? SIWS_DOMAIN,
    address: opts.address,
    statement: 'Sign in to Moonmatch',
    nonce: opts.nonce,
    issuedAt: new Date().toISOString(),
  });
  const sig = ed25519.sign(msg, opts.signWith!);
  return { address: opts.address, signedMessage: b64(msg), signature: b64(sig) };
}

const verify = (body: unknown) =>
  app.request(
    '/auth/verify',
    { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } },
    e,
  );

describe('GET /auth/nonce', () => {
  it('returns 32-hex nonce and stores it', async () => {
    const nonce = await getNonce();
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    const row = await e.DB.prepare('SELECT nonce FROM nonces WHERE nonce = ?').bind(nonce).first();
    expect(row).not.toBeNull();
  });
});

describe('POST /auth/verify', () => {
  it('happy path returns token + wallet and upserts user', async () => {
    const k = newKey();
    const res = await verify(build({ address: k.address, nonce: await getNonce(), signWith: k.secret }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; wallet: string };
    expect(body.wallet).toBe(k.address);
    expect(body.token.split('.')).toHaveLength(3);
    const u = await e.DB.prepare('SELECT wallet FROM users WHERE wallet = ?').bind(k.address).first();
    expect(u).not.toBeNull();
  });

  it('rejects a reused nonce', async () => {
    const k = newKey();
    const body = build({ address: k.address, nonce: await getNonce(), signWith: k.secret });
    expect((await verify(body)).status).toBe(200);
    expect((await verify(body)).status).toBe(401);
  });

  it('rejects an expired nonce (11 min)', async () => {
    const k = newKey();
    const nonce = await getNonce();
    await e.DB.prepare('UPDATE nonces SET created_at = ? WHERE nonce = ?')
      .bind(Date.now() - 11 * 60 * 1000, nonce)
      .run();
    expect((await verify(build({ address: k.address, nonce, signWith: k.secret }))).status).toBe(401);
  });

  it('rejects a wrong domain', async () => {
    const k = newKey();
    const body = build({ address: k.address, nonce: await getNonce(), domain: 'evil.com', signWith: k.secret });
    expect((await verify(body)).status).toBe(401);
  });

  it('rejects a signature from another key', async () => {
    const k = newKey();
    const other = newKey();
    const body = build({ address: k.address, nonce: await getNonce(), signWith: other.secret });
    expect((await verify(body)).status).toBe(401);
  });

  it('rejects when body address differs from message address', async () => {
    const k = newKey();
    const other = newKey();
    const body = build({ address: k.address, nonce: await getNonce(), signWith: k.secret });
    expect((await verify({ ...body, address: other.address })).status).toBe(401);
  });

  it('rejects malformed body', async () => {
    expect((await verify({ nope: 1 })).status).toBe(401);
  });
});

describe('nonce hygiene', () => {
  it('rate limits /auth/nonce per IP with 429 rate_limited', async () => {
    const hit = (ip: string) => app.request('/auth/nonce', { headers: { 'cf-connecting-ip': ip } }, e);
    for (let i = 0; i < NONCE_RATE_LIMIT; i++) expect((await hit('203.0.113.7')).status).toBe(200);
    const res = await hit('203.0.113.7');
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect((await hit('203.0.113.8')).status).toBe(200);
  });

  it('still issues nonces when the rate-limit counter cannot be written', async () => {
    const kvDown = {
      ...e,
      CACHE: {
        get: ((k: string, t?: never) => e.CACHE.get(k, t)) as KVNamespace['get'],
        put: async () => {
          throw new Error('kv down');
        },
      } as unknown as KVNamespace,
    } as Env;
    expect((await app.request('/auth/nonce', { headers: { 'cf-connecting-ip': '198.51.100.1' } }, kvDown)).status).toBe(200);
  });

  it('purgeExpiredNonces deletes only nonces past the TTL', async () => {
    const now = Date.now();
    await e.DB.prepare('INSERT INTO nonces (nonce, created_at) VALUES (?, ?), (?, ?)')
      .bind('old-nonce', now - NONCE_TTL_MS - 1000, 'fresh-nonce', now - 1000)
      .run();
    await purgeExpiredNonces(e, now);
    const { results } = await e.DB.prepare("SELECT nonce FROM nonces WHERE nonce IN ('old-nonce', 'fresh-nonce')").all();
    expect(results.map((r) => r.nonce)).toEqual(['fresh-nonce']);
  });
});

describe('requireAuth', () => {
  const t = new Hono<AppEnv>();
  t.get('/me', requireAuth, (c) => c.json({ wallet: c.get('wallet') }));

  it('401 without header', async () => {
    expect((await t.request('/me', {}, e)).status).toBe(401);
  });
  it('401 with garbage token', async () => {
    expect((await t.request('/me', { headers: { authorization: 'Bearer abc' } }, e)).status).toBe(401);
  });
  it('passes wallet with valid token', async () => {
    const token = await signJwt(e, 'WalletXYZ');
    const res = await t.request('/me', { headers: { authorization: `Bearer ${token}` } }, e);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ wallet: 'WalletXYZ' });
  });
});
