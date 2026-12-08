import { env } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import {
  cachePrefetch,
  flushCache,
  withCacheSession,
  boundedKey,
  cacheGet,
  cacheGetJson,
  cachePut,
  cachePutJson,
  cachePurgeExpired,
  cacheIncr,
} from '../src/cache';
import type { Env } from '../src/env';
import { countQueries } from './cache-env';

const e = env as unknown as Env;

describe('cache (D1)', () => {
  it('round-trips and upserts', async () => {
    expect(await cacheGet(e, 'c:a')).toBeNull();
    await cachePut(e, 'c:a', '1', 60);
    await cachePut(e, 'c:a', '2', 60);
    expect(await cacheGet(e, 'c:a')).toBe('2');
  });
  it('ignores expired rows and purges them', async () => {
    await cachePut(e, 'c:old', 'x', -5);
    expect(await cacheGet(e, 'c:old')).toBeNull();
    await cachePurgeExpired(e);
    const r = await e.DB.prepare("SELECT 1 FROM cache WHERE key = 'c:old'").first();
    expect(r).toBeNull();
  });
  it('json helpers', async () => {
    await cachePutJson(e, 'c:j', { a: 1 }, 60);
    expect(await cacheGetJson<{ a: number }>(e, 'c:j')).toEqual({ a: 1 });
    await cachePut(e, 'c:bad', '{nope', 60);
    expect(await cacheGetJson(e, 'c:bad')).toBeNull();
  });
  it('swallows write errors and returns null on read errors', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      DB: {
        prepare: () => {
          throw new Error('d1 down');
        },
      },
    } as unknown as Env;
    await expect(cachePut(broken, 'k', 'v', 60)).resolves.toBeUndefined();
    expect(await cacheGet(broken, 'k')).toBeNull();
    expect(await cacheIncr(broken, 'k', 60)).toBeNull();
    spy.mockRestore();
  });
  it('cacheIncr counts', async () => {
    expect(await cacheIncr(e, 'c:n', 60)).toBe(1);
    expect(await cacheIncr(e, 'c:n', 60)).toBe(2);
  });
  it('boundedKey hashes long keys only', async () => {
    expect(await boundedKey('cg:', 'short')).toBe('cg:short');
    expect(await boundedKey('cg:', 'x'.repeat(500))).toMatch(/^cg:[0-9a-f]{64}$/);
  });

  describe('request session', () => {
    it('buffers writes (last wins), serves them from memo, flushes in a single batch', async () => {
      const q = countQueries(e);
      const s = withCacheSession(q.env);
      await cachePut(s, 's:a', '1', 60);
      await cachePut(s, 's:a', '2', 60);
      await cachePut(s, 's:b', 'x', 60);
      expect(await cacheGet(s, 's:a')).toBe('2'); // from memo
      expect(q.count()).toBe(0);
      expect(await cacheGet(e, 's:a')).toBeNull(); // not yet in D1
      await flushCache(s);
      expect(q.count()).toBe(1);
      expect(await cacheGet(e, 's:a')).toBe('2');
      expect(await cacheGet(e, 's:b')).toBe('x');
    });
    it('prefetch loads many keys (and misses) with one SELECT', async () => {
      await cachePut(e, 'p:1', 'one', 60);
      const q = countQueries(e);
      const s = withCacheSession(q.env);
      await cachePrefetch(s, ['p:1', 'p:2', 'p:3']);
      expect(q.count()).toBe(1);
      expect(await cacheGet(s, 'p:1')).toBe('one');
      expect(await cacheGet(s, 'p:2')).toBeNull();
      expect(q.count()).toBe(1);
    });
    it('flush swallows batch errors', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const s = withCacheSession({
        DB: {
          prepare: () => ({ bind: () => ({}) }),
          batch: async () => {
            throw new Error('x');
          },
        },
      } as unknown as Env);
      await cachePut(s, 'k', 'v', 60);
      await expect(flushCache(s)).resolves.toBeUndefined();
      spy.mockRestore();
    });
  });
});
