import type { Env } from './env';

/**
 * Tiny KV-like cache backed by D1 (Workers KV's free plan allows only 1,000 writes/day; D1 allows 100k).
 * Writes are best-effort: a D1 error is logged and swallowed so a cache problem never turns a good response
 * into an error. Reads that throw behave as a miss.
 */

const MAX_PLAIN_KEY_BYTES = 400;

/** `prefix + plain`, or `prefix + sha256(plain)` when the plain key would exceed ~400 bytes. */
export async function boundedKey(prefix: string, plain: string): Promise<string> {
  if (new TextEncoder().encode(`${prefix}${plain}`).length <= MAX_PLAIN_KEY_BYTES) return `${prefix}${plain}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}${hex}`;
}

export async function cacheGet(env: Env, key: string, now = Date.now()): Promise<string | null> {
  try {
    const row = await env.DB.prepare('SELECT value FROM cache WHERE key = ? AND expires_at > ?')
      .bind(key, now)
      .first<{ value: string }>();
    return row?.value ?? null;
  } catch (err) {
    console.error('cache get failed', key, err);
    return null;
  }
}

export async function cachePut(env: Env, key: string, value: string, ttlSec: number, now = Date.now()): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO cache (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at',
    )
      .bind(key, value, now + ttlSec * 1000)
      .run();
  } catch (err) {
    console.error('cache put failed', key, err);
  }
}

export async function cacheGetJson<T>(env: Env, key: string): Promise<T | null> {
  const raw = await cacheGet(env, key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const cachePutJson = (env: Env, key: string, value: unknown, ttlSec: number) =>
  cachePut(env, key, JSON.stringify(value), ttlSec);

/** Atomic counter: returns the new count, or null on error (callers fail open). An expired row restarts at 1. */
export async function cacheIncr(env: Env, key: string, ttlSec: number, now = Date.now()): Promise<number | null> {
  try {
    const row = await env.DB.prepare(
      `INSERT INTO cache (key, value, expires_at) VALUES (?1, '1', ?2)
       ON CONFLICT(key) DO UPDATE SET
         value = CASE WHEN expires_at > ?3 THEN CAST(CAST(value AS INTEGER) + 1 AS TEXT) ELSE '1' END,
         expires_at = CASE WHEN expires_at > ?3 THEN expires_at ELSE excluded.expires_at END
       RETURNING CAST(value AS INTEGER) AS count`,
    )
      .bind(key, now + ttlSec * 1000, now)
      .first<{ count: number }>();
    return row?.count ?? null;
  } catch (err) {
    console.error('cache incr failed', key, err);
    return null;
  }
}

/** Cron: drop rows past their expiry (cgFetch rows live >= 24h so they double as stale fallback until then). */
export async function cachePurgeExpired(env: Env, now = Date.now()): Promise<void> {
  try {
    await env.DB.prepare('DELETE FROM cache WHERE expires_at < ?').bind(now).run();
  } catch (err) {
    console.error('cache purge failed', err);
  }
}
