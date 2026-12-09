import { isTier, type MatchRow, type Tier } from '@moonmatch/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { tokenPrices } from '../coingecko/endpoints';
import { NOT_SELL } from '../swipes/soldOut';
import {
  addToPosition,
  appliedRequest,
  cashOf,
  isRequestId,
  isOpen,
  livePrice,
  parseUsd,
  positionFields,
  positionOf,
  practiceTier,
  reopenPosition,
  type PositionRow,
  type PriceFetcher,
} from './positions';

export interface PracticeDeps {
  prices?: PriceFetcher;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** MatchRow of a devnet row valued at `cur`. */
export function practiceMatch(x: PositionRow, cur: number | null): MatchRow {
  const entry = x.entry_price_usd ?? 0;
  return {
    mint: x.mint,
    symbol: x.symbol ?? x.mint.slice(0, 4),
    imageUrl: x.image_url,
    network: x.network,
    deck: x.deck,
    kind: x.kind,
    signature: x.signature,
    swipedAt: new Date((x.block_time ?? 0) * 1000).toISOString(),
    entryPriceUsd: entry,
    currentPriceUsd: cur,
    changePct: cur !== null && entry > 0 ? Math.round((cur / entry - 1) * 10000) / 100 : null,
    usdAmount: isOpen(x) ? x.usd_amount : null,
    ...positionFields(x),
  };
}

export function makePracticeRoutes(deps: PracticeDeps = {}) {
  const prices = deps.prices ?? tokenPrices;
  const r = new Hono<AppEnv>();

  /**
   * Another date: adds `usdAmount` to the open paper position at the live price (entry = weighted average).
   * A visible match without an open position (an older like, or closed by a bankroll reset) opens a new one.
   * Not a first date: no transaction, no swipe allowance.
   */
  r.post('/positions/:mint/add', async (c) => {
    const wallet = c.get('wallet');
    const mint = c.req.param('mint');
    const body = (await c.req.json().catch(() => null)) as { usdAmount?: unknown; tier?: unknown; requestId?: unknown } | null;
    if (!BASE58.test(mint) || !isRequestId(body?.requestId)) return c.json({ error: 'invalid_request' }, 400);
    const requestId = body.requestId;
    let tier: Tier | null = null;
    if (body?.tier !== undefined && body?.tier !== null) {
      if (!isTier(body?.tier)) return c.json({ error: 'invalid_request' }, 400);
      tier = body.tier;
    }
    const usd = parseUsd(body?.usdAmount);
    if (usd === null) return c.json({ error: 'invalid_amount' }, 400);
    tier = practiceTier(tier, usd);

    const db = c.env.DB;
    const select = () =>
      db
        .prepare(`SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet' AND hidden = 0 AND ${NOT_SELL}`)
        .bind(wallet, mint)
        .first<PositionRow>();
    const answer = async (x: PositionRow, price: number | null, replayed: boolean) =>
      c.json({ ok: true, match: practiceMatch(x, price), position: positionOf(x), cashUsd: await cashOf(db, wallet), replayed });
    // A retry of an applied request (lost response) answers with the current state and never debits again.
    const replay = async () => {
      const x = await db
        .prepare(`SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet' AND ${NOT_SELL}`)
        .bind(wallet, mint)
        .first<PositionRow>();
      return x ? answer(x, await livePrice(c.env, prices, mint), true) : c.json({ error: 'not_matched' }, 404);
    };
    if (await appliedRequest(db, wallet, requestId)) return replay();
    const row = await select();
    if (!row) return c.json({ error: 'not_matched' }, 404);
    const price = await livePrice(c.env, prices, mint);
    if (price === null) return c.json({ error: 'price_unavailable' }, 502);
    const o = { usd, price, tier, requestId };
    const res = isOpen(row) ? await addToPosition(db, row, o) : await reopenPosition(db, row, o);
    if (!res.ok && res.error === 'replayed') return replay();
    if (!res.ok) {
      return res.error === 'insufficient_bankroll'
        ? c.json({ error: 'insufficient_bankroll' }, 400)
        : c.json({ error: 'conflict' }, 409);
    }
    const fresh = await select();
    if (!fresh) return c.json({ error: 'conflict' }, 409);
    return answer(fresh, price, false);
  });

  return r;
}

export const practiceRoutes = makePracticeRoutes();
