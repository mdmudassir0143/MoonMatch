import { env } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { boundedKey, cacheGet, cacheGetJson, cachePut, cachePutJson, cachePurgeExpired, cacheIncr } from '../src/cache';
import type { Env } from '../src/env';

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
});
