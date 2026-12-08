import type { Env } from '../src/env';

const isCacheWrite = (sql: string) => /^\s*INSERT INTO cache\b/i.test(sql);

/**
 * Env whose D1 behaves normally except writes to the `cache` table go through `onWrite(key)` first.
 * `onWrite` may throw (simulating a failing cache) or just record keys.
 */
export function withCacheWriteHook(e: Env, onWrite: (key: string) => void): Env {
  const db = {
    prepare(sql: string) {
      const stmt = e.DB.prepare(sql);
      if (!isCacheWrite(sql)) return stmt;
      return {
        bind(...args: unknown[]) {
          const bound = stmt.bind(...args);
          return {
            run: async () => {
              onWrite(String(args[0]));
              return bound.run();
            },
            first: async (...a: unknown[]) => {
              onWrite(String(args[0]));
              return (bound.first as (...x: unknown[]) => Promise<unknown>)(...a);
            },
          };
        },
      };
    },
    batch: (s: D1PreparedStatement[]) => e.DB.batch(s),
  };
  return { ...e, DB: db as unknown as D1Database };
}

/** Env whose cache writes always throw (e.g. D1 write error / quota exhausted). */
export const cacheWritesFail = (e: Env): Env =>
  withCacheWriteHook(e, () => {
    throw new Error('D1 cache write failed');
  });
