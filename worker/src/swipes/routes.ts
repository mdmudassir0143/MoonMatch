import { isDeckId, isTier, SPEND_LIMITS, type DeckId, MatchRow, Network, SwipeKind, type Tier } from "@moonmatch/shared";
import { Hono } from "hono";
import type { AppEnv, Env } from "../env";
import { solPriceUsd, tokenInfo, tokenPrices } from "../coingecko/endpoints";
import { dailyAllowance, getPerks, type Perks } from "../solana/perks";
import {
  defaultSwipeChain,
  isTooOld,
  verifyDevnetLike,
  verifyMainnetSwap,
  type SwipeChain,
} from "../solana/verifySwipe";
import { rightSwipesUsedToday } from "./usage";
import { holdsRealPosition } from "./realPosition";
import {
  addToPosition,
  cashOf,
  insertFirstDate,
  insertLikeOnly,
  isOpen,
  livePrice,
  parseUsd,
  positionFields,
  positionOf,
  practiceTier,
  reopenPosition,
  upgradeWithoutDate,
  type PositionRow,
  type SpendResult,
} from "../practice/positions";

export interface SwipeDeps {
  chain?: (env: Env) => SwipeChain;
  perks?: (env: Env, wallet: string) => Promise<Perks>;
  prices?: (env: Env, mints: string[]) => Promise<Record<string, string>>;
  solPrice?: (env: Env) => Promise<number>;
  info?: (
    env: Env,
    mint: string,
  ) => Promise<{ symbol: string | null; imageUrl: string | null }>;
}

type Row = PositionRow;

const B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

function toMatch(r: Row): MatchRow {
  const price = r.entry_price_usd ?? 0;
  return {
    mint: r.mint,
    symbol: r.symbol ?? r.mint.slice(0, 4),
    imageUrl: r.image_url,
    network: r.network,
    deck: r.deck,
    kind: r.kind,
    signature: r.signature,
    swipedAt: new Date((r.block_time ?? 0) * 1000).toISOString(),
    entryPriceUsd: price,
    currentPriceUsd: price,
    changePct: 0,
    usdAmount: r.network === "devnet" ? (isOpen(r) ? r.usd_amount : null) : r.usd_amount,
    ...positionFields(r),
  };
}

export function makeSwipeRoutes(deps: SwipeDeps = {}) {
  const r = new Hono<AppEnv>();

  r.post("/", async (c) => {
    const wallet = c.get("wallet");
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const { signature, network, mint, deck, kind } = (body ?? {}) as Record<
      string,
      string
    >;
    const side = (body?.side ?? "buy") as string;
    if (
      typeof signature !== "string" ||
      !B58.test(signature) ||
      signature.length < 64 ||
      signature.length > 100 ||
      (network !== "devnet" && network !== "mainnet") ||
      typeof mint !== "string" ||
      !B58.test(mint) ||
      mint.length < 32 ||
      mint.length > 44 ||
      !isDeckId(deck) ||
      (kind !== "like" && kind !== "super") ||
      (side !== "buy" && side !== "sell")
    ) {
      return c.json({ error: "bad_request" }, 400);
    }
    // Optional on Real sells: how much of the position this sell sold (sold out = latest sell at 100%).
    let sellPercent: number | null = null;
    if (body && "percent" in body) {
      const p = body.percent;
      if (
        side !== "sell" ||
        typeof p !== "number" ||
        !Number.isFinite(p) ||
        p <= 0 ||
        p > 100
      ) {
        return c.json({ error: "invalid_request" }, 400);
      }
      sellPercent = p;
    }
    // Dating tier (Real buys and Practice dates); optional, validated when present.
    let tier: Tier | null = null;
    if (body && body.tier !== undefined && body.tier !== null) {
      if (side !== "buy" || !isTier(body.tier))
        return c.json({ error: "invalid_request" }, 400);
      tier = body.tier;
    }
    const bad = (detail: string) =>
      c.json({ error: "verification_failed", detail }, 400);
    if (network === "devnet" && side === "sell")
      return bad("sell_not_supported");
    // Practice: dollars from the bankroll on this date (required, > 0, finite; capped by free cash).
    const usdAmount = network === "devnet" ? parseUsd(body?.usdAmount) : null;
    if (network === "devnet" && usdAmount === null)
      return c.json({ error: "invalid_amount" }, 400);
    if (network === "devnet") tier = practiceTier(tier, usdAmount as number);
    // Real buys: the dollars chosen for the date (the cost basis shown on the profile). Optional; ignored when
    // it is not a sane per-buy amount (the daily cap keeps counting the verified SOL spent).
    const realDateUsd =
      network === "mainnet" && side === "buy"
        ? (() => {
            const v = parseUsd(body?.usdAmount);
            return v !== null && v <= SPEND_LIMITS.maxPerBuyUsd ? v : null;
          })()
        : null;

    const db = c.env.DB;
    const select = "SELECT * FROM swipes WHERE signature = ?";
    const devRow = () =>
      db
        .prepare(
          "SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet'",
        )
        .bind(wallet, mint)
        .first<Row>();
    /**
     * Devnet answers carry the open paper position (null = a match with no date yet) and the free cash.
     * `bankrollShort`: the like is recorded but the bankroll could not pay for the date; "Another date"
     * opens the position later.
     */
    const recorded = async (row: Row, bankrollShort = false) =>
      c.json({
        recorded: true,
        match: toMatch(row),
        ...(row.network === "devnet"
          ? { position: positionOf(row), bankrollShort, cashUsd: await cashOf(db, wallet) }
          : {}),
      });
    const spendFailed = (res: Exclude<SpendResult, { ok: true }>) =>
      res.error === "insufficient_bankroll"
        ? c.json({ error: "insufficient_bankroll" }, 400)
        : c.json({ error: "conflict" }, 409);
    const price = () =>
      livePrice(c.env, deps.prices ?? tokenPrices, mint);
    /** A replayed signature never re-dates (that is the rematch route): a broken-up row stays broken up. */
    const replay = (row: Row) =>
      row.hidden === 1 ? bad("already_recorded") : recorded(row);

    const existing = await db.prepare(select).bind(signature).first<Row>();
    if (existing) {
      if (existing.wallet !== wallet) return bad("already_recorded");
      if (existing.network === "devnet") return replay(existing);
      return c.json({ recorded: true, match: toMatch(existing) });
    }
    if (network === "devnet") {
      const dup = await devRow();
      if (dup) {
        // A repeat of an upgrade we already applied is an idempotent success.
        if (
          kind === "super" &&
          dup.kind === "super" &&
          dup.upgrade_signature === signature
        ) {
          return replay(dup);
        }
        if (kind !== "super" || dup.kind !== "like")
          return bad("already_recorded");
        // like -> super upgrade (upgrade_to_super tx): verify the new signature against the PDA, which must now
        // be kind 1. Updates the existing row in place; not a new right swipe, so no allowance check.
        try {
          const v = await verifyDevnetLike(
            c.env,
            wallet,
            mint,
            "super",
            signature,
            (deps.chain ?? defaultSwipeChain)(c.env),
          );
          if (!v.ok) return bad(v.detail);
        } catch {
          return c.json({ error: "verification_unavailable" }, 503);
        }
        // A Crush is a date: it adds to an open position, or opens a new one on a broken-up / older row.
        const p = await price();
        if (p === null) return c.json({ error: "price_unavailable" }, 502);
        const o = { usd: usdAmount as number, price: p, tier, upgradeSignature: signature };
        const res = isOpen(dup)
          ? await addToPosition(db, dup, o)
          : await reopenPosition(db, dup, o);
        let short = false;
        if (!res.ok) {
          if (res.error !== "insufficient_bankroll") return spendFailed(res);
          // The Crush is on-chain: keep it as a Crush match even though the bankroll cannot pay for the date.
          if (!(await upgradeWithoutDate(db, dup, signature)))
            return c.json({ error: "conflict" }, 409);
          short = true;
        }
        const fresh = await devRow();
        return fresh ? recorded(fresh, short) : bad("already_recorded");
      }
    }

    // The like allowance is for first dates only: a Real buy into a position the wallet already holds
    // ("Another date") is neither blocked by it nor counted against it.
    const anotherDate =
      network === "mainnet" && side === "buy" && (await holdsRealPosition(c.env, wallet, mint));
    if (side === "buy" && !anotherDate) {
      const perks = await (deps.perks ?? ((e, w) => getPerks(e, w)))(
        c.env,
        wallet,
      ).catch((): Perks => ({ verifiedSeeker: false, skrHolder: false }));
      if (
        (await rightSwipesUsedToday(c.env, wallet)) >= dailyAllowance(perks)
      ) {
        return c.json({ error: "allowance_exceeded" }, 429);
      }
    }

    const chain = (deps.chain ?? defaultSwipeChain)(c.env);
    let blockTime: number | null;
    let lamportsSpent = 0;
    let tokens: number | null = null;
    try {
      if (network === "devnet") {
        const v = await verifyDevnetLike(
          c.env,
          wallet,
          mint,
          kind,
          signature,
          chain,
        );
        if (!v.ok) return bad(v.detail);
        blockTime = v.blockTime;
      } else {
        const tx = await chain.getMainnetTx(signature);
        if (!tx) return bad("tx_not_found");
        const v = verifyMainnetSwap(tx, wallet, mint);
        if (!v.ok) return bad("swap_not_verified");
        if (v.side !== side) return bad("side_mismatch");
        if (isTooOld(tx.blockTime)) return bad("tx_too_old");
        lamportsSpent = v.lamportsSpent;
        tokens = v.tokens ?? null;
        blockTime = tx.blockTime ?? null;
      }
    } catch {
      return c.json({ error: "verification_unavailable" }, 503);
    }

    let entry: number;
    let usd: number | null = null;
    try {
      entry = Number((await (deps.prices ?? tokenPrices)(c.env, [mint]))[mint]);
      if (network === "mainnet") {
        // Sign comes from the verified side, never from the SOL delta (sells into SPL cost only fees;
        // buys that close token accounts can show a positive SOL delta).
        const magnitude =
          side === "sell"
            ? Math.abs(lamportsSpent)
            : Math.max(0, lamportsSpent);
        usd =
          (side === "sell" ? -1 : 1) *
          (magnitude / 1e9) *
          (await (deps.solPrice ?? solPriceUsd)(c.env));
        if (!Number.isFinite(usd)) throw new Error("sol price");
      }
    } catch {
      return c.json({ error: "price_unavailable" }, 502);
    }
    if (!Number.isFinite(entry) || entry <= 0)
      return c.json({ error: "price_unavailable" }, 502);

    const storedKind: SwipeKind = side === "sell" ? "like" : kind;
    const info = await (deps.info ?? defaultInfo)(c.env, mint).catch(() => ({
      symbol: null,
      imageUrl: null,
    }));
    const bt = blockTime ?? Math.floor(Date.now() / 1000);

    if (network === "devnet") {
      // First date: the like row and its paper position land together with the bankroll debit.
      const res = await insertFirstDate(db, {
        wallet,
        mint,
        deck,
        kind: storedKind,
        signature,
        blockTime: bt,
        usd: usdAmount as number,
        price: entry,
        tier,
        symbol: info.symbol,
        imageUrl: info.imageUrl,
      });
      const row = await db.prepare(select).bind(signature).first<Row>();
      if (row && row.wallet === wallet) return recorded(row); // ours (or a concurrent duplicate of it)
      if (row || (await devRow())) return bad("already_recorded");
      if (res.ok || res.error !== "insufficient_bankroll") return res.ok ? bad("already_recorded") : spendFailed(res);
      // The like is on-chain (its PDA exists): never leave it without a row. Record the match with no date yet.
      await insertLikeOnly(db, { wallet, mint, deck, kind: storedKind, signature, blockTime: bt, price: entry, symbol: info.symbol, imageUrl: info.imageUrl });
      const liked = await db.prepare(select).bind(signature).first<Row>();
      if (liked && liked.wallet === wallet) return recorded(liked, true);
      return bad("already_recorded");
    }

    await db
      .prepare(
        `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, symbol, image_url, sell_percent, tier, date_usd, qty, another_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .bind(
        crypto.randomUUID(),
        wallet,
        network,
        mint,
        deck,
        storedKind,
        signature,
        bt,
        entry,
        usd,
        info.symbol,
        info.imageUrl,
        side === "sell" ? sellPercent : null,
        tier,
        realDateUsd,
        tokens !== null && tokens > 0 ? tokens : null,
        anotherDate ? 1 : 0,
      )
      .run();
    const row = await db.prepare(select).bind(signature).first<Row>();
    if (!row || row.wallet !== wallet) return bad("already_recorded");
    return c.json({ recorded: true, match: toMatch(row) });
  });

  return r;
}

async function defaultInfo(env: Env, mint: string) {
  const res = await tokenInfo(env, mint);
  return {
    symbol: res.data?.attributes?.symbol ?? null,
    imageUrl: res.data?.attributes?.image_url ?? null,
  };
}

export const swipeRoutes = makeSwipeRoutes();
