import { ed25519 } from '@noble/curves/ed25519.js';
import { parseSignInMessage } from '@solana/wallet-standard-util';
import bs58 from 'bs58';
import type { Env } from '../env';
import { kvPut } from '../kv';

export const SIWS_DOMAIN = 'moonmatch.app';
export const SIWS_STATEMENT = 'Sign in to Moonmatch';
export const NONCE_TTL_MS = 10 * 60 * 1000;
/** Max /auth/nonce requests per IP per minute. */
export const NONCE_RATE_LIMIT = 30;

/**
 * Fixed one-minute window counter in KV (approximate: KV is eventually consistent). Returns false when the IP is
 * over the limit. A KV failure never blocks sign-in.
 */
export async function allowNonceRequest(env: Env, ip: string, now = Date.now()): Promise<boolean> {
  const key = `rl:nonce:${ip}:${Math.floor(now / 60_000)}`;
  let count = 0;
  try {
    count = Number((await env.CACHE.get(key)) ?? 0) || 0;
  } catch {
    return true;
  }
  if (count >= NONCE_RATE_LIMIT) return false;
  await kvPut(env.CACHE, key, String(count + 1), { expirationTtl: 60 });
  return true;
}

/** Cron: drop nonces that can no longer be consumed. */
export async function purgeExpiredNonces(env: Env, now = Date.now()): Promise<void> {
  await env.DB.prepare('DELETE FROM nonces WHERE created_at <= ?').bind(now - NONCE_TTL_MS).run();
}

export async function createNonce(env: Env): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO nonces (nonce, created_at) VALUES (?, ?)').bind(nonce, Date.now()).run();
  return nonce;
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** Atomically consume a nonce; true only if it existed and was unexpired. */
async function consumeNonce(env: Env, nonce: string): Promise<boolean> {
  const res = await env.DB.prepare('DELETE FROM nonces WHERE nonce = ? AND created_at > ?')
    .bind(nonce, Date.now() - NONCE_TTL_MS)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

/** Verifies a SIWS sign-in. Returns the wallet address, or null if invalid. */
export async function verifySignIn(
  env: Env,
  input: { address: string; signedMessage: string; signature: string },
): Promise<string | null> {
  try {
    const message = fromBase64(input.signedMessage);
    const signature = fromBase64(input.signature);
    const publicKey = bs58.decode(input.address);
    if (publicKey.length !== 32 || signature.length !== 64) return null;
    if (!ed25519.verify(signature, message, publicKey)) return null;

    const parsed = parseSignInMessage(message);
    if (!parsed) return null;
    if (parsed.domain !== SIWS_DOMAIN) return null;
    if (parsed.address !== input.address) return null;
    if (!parsed.nonce) return null;
    if (!(await consumeNonce(env, parsed.nonce))) return null;
    return input.address;
  } catch {
    return null;
  }
}
