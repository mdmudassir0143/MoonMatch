import type { Env } from '../src/env';

const isCacheWrite = (sql: string) => /^\s*INSERT INTO cache\b/i.test(sql);

interface Hooks {
  /** Called with the key before every cache-table write (single run or inside a batch); may throw. */
  onCacheWrite?: (key: string) => void;
  /** Called once per D1 query reaching the database (each run/first/all = 1, each batch = 1). */
  onQuery?: (sql: string) => void;
}

/** Env whose D1 is instrumented: observe/fail cache writes and count queries. */
export function instrumentDb(e: Env, hooks: Hooks): Env {
  const cacheKeys = new WeakMap<object, string>();
  const wrapBound = (sql: string, bound: D1PreparedStatement, key: string | null) => {
    const run = bound.run.bind(bound);
    const first = bound.first.bind(bound) as (...a: unknown[]) => Promise<unknown>;
    const all = bound.all.bind(bound);
    const guard = () => {
      hooks.onQuery?.(sql);
      if (key !== null) hooks.onCacheWrite?.(key);
    };
    bound.run = (async () => (guard(), run())) as typeof bound.run;
    bound.first = (async (...a: unknown[]) => (guard(), first(...a))) as typeof bound.first;
    bound.all = (async () => (guard(), all())) as typeof bound.all;
    if (key !== null) cacheKeys.set(bound, key);
    return bound;
  };
  const db = {
    prepare(sql: string) {
      const stmt = e.DB.prepare(sql);
      return {
        bind: (...args: unknown[]) => wrapBound(sql, stmt.bind(...args), isCacheWrite(sql) ? String(args[0]) : null),
        run: () => (hooks.onQuery?.(sql), stmt.run()),
        first: (...a: unknown[]) => (hooks.onQuery?.(sql), (stmt.first as (...x: unknown[]) => unknown)(...a)),
        all: () => (hooks.onQuery?.(sql), stmt.all()),
      };
    },
    batch(stmts: D1PreparedStatement[]) {
      hooks.onQuery?.(`batch(${stmts.length})`);
      for (const s of stmts) {
        const k = cacheKeys.get(s);
        if (k !== undefined) hooks.onCacheWrite?.(k);
      }
      return e.DB.batch(stmts);
    },
    exec: (q: string) => e.DB.exec(q),
  };
  return { ...e, DB: db as unknown as D1Database };
}

export const withCacheWriteHook = (e: Env, onWrite: (key: string) => void): Env =>
  instrumentDb(e, { onCacheWrite: onWrite });

/** Env whose cache writes always throw (e.g. D1 write error / quota exhausted). */
export const cacheWritesFail = (e: Env): Env =>
  withCacheWriteHook(e, () => {
    throw new Error('D1 cache write failed');
  });

/** Env plus a live count of D1 queries. */
export function countQueries(e: Env): { env: Env; count: () => number; sqls: string[] } {
  const sqls: string[] = [];
  const env = instrumentDb(e, { onQuery: (sql) => sqls.push(sql) });
  return { env, count: () => sqls.length, sqls };
}
