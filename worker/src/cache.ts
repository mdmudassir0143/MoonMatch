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

/**
 * Request-scoped session. D1 on the free plan allows 50 queries per Worker invocation, so within a request we
 * memoise reads (including misses), buffer writes (last write per key wins) and flush them in ONE db.batch()
 * at the end. Code running without a session (direct calls, unit tests) talks to D1 directly.
 */
const SESSION = Symbol.for('moonmatch.cacheSession');
interface Entry {
  value: string | null;
  expiresAt: number;
}
interface Session {
  memo: Map<string, Entry>;
  writes: Map<string, Entry & { value: string }>;
}
const sessionOf = (env: Env): Session | undefined => (env as unknown as Record<symbol, Session | undefined>)[SESSION];

/** A copy of `env` carrying a fresh cache session (copy, so concurrent requests never share one). */
export function withCacheSession(env: Env): Env {
  const session: Session = { memo: new Map(), writes: new Map() };
  return { ...env, [SESSION]: session } as Env;
}

/** Writes all buffered cache rows in a single D1 batch. Guarded: never throws. */
export async function flushCache(env: Env): Promise<void> {
  const s = sessionOf(env);
  if (!s || s.writes.size === 0) return;
  const rows = [...s.writes.entries()];
  s.writes.clear();
  try {
    await env.DB.batch(rows.map(([key, w]) => upsertStmt(env, key, w.value, w.expiresAt)));
  } catch (err) {
    console.error('cache flush failed', rows.length, err);
  }
}

const upsertStmt = (env: Env, key: string, value: string, expiresAt: number) =>
  env.DB.prepare(
    'INSERT INTO cache (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at',
  ).bind(key, value, expiresAt);

const MAX_IN_PARAMS = 90; // D1 allows 100 bound parameters per query

/** Bulk-loads keys into the session memo with one SELECT (per 90 keys). No-op without a session. */
export async function cachePrefetch(env: Env, keys: string[], now = Date.now()): Promise<void> {
  const s = sessionOf(env);
  if (!s) return;
  const todo = [...new Set(keys)].filter((k) => !s.memo.has(k));
  for (let i = 0; i < todo.length; i += MAX_IN_PARAMS) {
    const part = todo.slice(i, i + MAX_IN_PARAMS);
    try {
      const { results } = await env.DB.prepare(
        `SELECT key, value, expires_at FROM cache WHERE key IN (${part.map(() => '?').join(',')}) AND expires_at > ?`,
      )
        .bind(...part, now)
        .all<{ key: string; value: string; expires_at: number }>();
      const found = new Map(results.map((r) => [r.key, r]));
      for (const k of part) {
        const r = found.get(k);
        s.memo.set(k, r ? { value: r.value, expiresAt: r.expires_at } : { value: null, expiresAt: 0 });
      }
    } catch (err) {
      console.error('cache prefetch failed', err);
    }
  }
}

export async function cacheGet(env: Env, key: string, now = Date.now()): Promise<string | null> {
  const s = sessionOf(env);
  const m = s?.memo.get(key);
  if (m) return m.value !== null && m.expiresAt > now ? m.value : null;
  try {
    const row = await env.DB.prepare('SELECT value, expires_at FROM cache WHERE key = ? AND expires_at > ?')
      .bind(key, now)
      .first<{ value: string; expires_at: number }>();
    s?.memo.set(key, row ? { value: row.value, expiresAt: row.expires_at } : { value: null, expiresAt: 0 });
    return row?.value ?? null;
  } catch (err) {
    console.error('cache get failed', key, err);
    return null;
  }
}

export async function cachePut(env: Env, key: string, value: string, ttlSec: number, now = Date.now()): Promise<void> {
  const expiresAt = now + ttlSec * 1000;
  const s = sessionOf(env);
  if (s) {
    s.memo.set(key, { value, expiresAt });
    s.writes.set(key, { value, expiresAt });
    return;
  }
  try {
    await upsertStmt(env, key, value, expiresAt).run();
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
