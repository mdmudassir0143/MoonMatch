import { boundedKey, cacheGet, cachePut } from '../cache';
import type { Env } from '../env';

export const CG_BASE = 'https://pro-api.coingecko.com/api/v3';

export class CoinGeckoError extends Error {
  constructor(
    public status: number,
    message?: string,
  ) {
    super(message ?? `CoinGecko request failed with status ${status}`);
    this.name = 'CoinGeckoError';
  }
}

interface CacheEntry<T> {
  at: number;
  body: T;
}

export async function cgKey(path: string, query: Record<string, string>): Promise<string> {
  const sorted = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
    .join('&');
  return boundedKey('cg:', `${path}?${sorted}`);
}

export interface CgFetchOptions {
  /** false: read the cache but never write it (high-frequency callers such as the cron). Default true. */
  cache?: boolean;
}

/**
 * Cached GET against the CoinGecko Pro API. Fresh cache (younger than ttlSec) is
 * returned without fetching; on upstream failure the stale body is served if any.
 */
export async function cgFetch<T>(
  env: Env,
  path: string,
  query: Record<string, string>,
  ttlSec: number,
  opts: CgFetchOptions = {},
): Promise<T> {
  const key = await cgKey(path, query);
  const raw = await cacheGet(env, key);
  let cached: CacheEntry<T> | null = null;
  if (raw) {
    try {
      cached = JSON.parse(raw) as CacheEntry<T>;
    } catch {
      cached = null;
    }
  }
  if (cached && Date.now() - cached.at < ttlSec * 1000) return cached.body;

  const qs = new URLSearchParams(query);
  qs.sort();
  const url = `${CG_BASE}${path}${qs.size ? `?${qs}` : ''}`;
  let status = 0;
  try {
    const res = await fetch(url, {
      headers: { 'x-cg-pro-api-key': env.COINGECKO_API_KEY, accept: 'application/json' },
    });
    status = res.status;
    if (res.ok) {
      const body = (await res.json()) as T;
      const entry: CacheEntry<T> = { at: Date.now(), body };
      if (opts.cache === false) return body;
      // Rows outlive the TTL (freshness is entry.at) so they can serve as stale fallback; cachePut never throws.
      await cachePut(env, key, JSON.stringify(entry), Math.max(ttlSec * 10, 86_400));
      return body;
    }
  } catch {
    status = status || 502;
  }
  if (cached) return cached.body;
  throw new CoinGeckoError(status);
}
