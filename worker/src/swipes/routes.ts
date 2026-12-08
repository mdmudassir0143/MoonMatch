import type { DeckId, MatchRow, Network, SwipeKind } from "@moonmatch/shared";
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

interface Row {
  mint: string;
  network: Network;
  deck: DeckId;
  kind: SwipeKind;
  signature: string;
  block_time: number | null;
  entry_price_usd: number | null;
  usd_amount: number | null;
  symbol: string | null;
  image_url: string | null;
  wallet: string;
  upgrade_signature?: string | null;
}

const B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const DECKS = ["fresh", "ai", "rwa"];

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
    usdAmount: r.usd_amount,
  };
}

/** A recorded:true response must never leave a devnet row hidden (an unmatched like being re-confirmed). */
async function unhide(env: Env, wallet: string, mint: string, network: Network) {
  if (network !== "devnet") return;
  await env.DB.prepare(
    "UPDATE swipes SET hidden = 0 WHERE wallet = ? AND mint = ? AND network = 'devnet' AND hidden = 1",
  )
    .bind(wallet, mint)
    .run();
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
      !DECKS.includes(deck) ||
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
    const bad = (detail: string) =>
      c.json({ error: "verification_failed", detail }, 400);
    if (network === "devnet" && side === "sell")
      return bad("sell_not_supported");

    const select = "SELECT * FROM swipes WHERE signature = ?";
    const existing = await c.env.DB.prepare(select)
      .bind(signature)
      .first<Row>();
    if (existing) {
      if (existing.wallet !== wallet) return bad("already_recorded");
      await unhide(c.env, wallet, existing.mint, existing.network);
      return c.json({ recorded: true, match: toMatch(existing) });
    }
    if (network === "devnet") {
      const dup = await c.env.DB.prepare(
        "SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet'",
      )
        .bind(wallet, mint)
        .first<Row>();
      if (dup) {
        // A repeat of an upgrade we already applied is an idempotent success.
        if (
          kind === "super" &&
          dup.kind === "super" &&
          dup.upgrade_signature === signature
        ) {
          await unhide(c.env, wallet, mint, "devnet");
          return c.json({ recorded: true, match: toMatch(dup) });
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
        await c.env.DB.prepare(
          "UPDATE swipes SET kind = 'super', upgrade_signature = ?, hidden = 0 WHERE wallet = ? AND mint = ? AND network = 'devnet' AND kind = 'like'",
        )
          .bind(signature, wallet, mint)
          .run();
        const row = await c.env.DB.prepare(
          "SELECT * FROM swipes WHERE wallet = ? AND mint = ? AND network = 'devnet'",
        )
          .bind(wallet, mint)
          .first<Row>();
        if (!row || row.kind !== "super") return bad("already_recorded");
        return c.json({ recorded: true, match: toMatch(row) });
      }
    }

    if (side === "buy") {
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
    await c.env.DB.prepare(
      `INSERT INTO swipes (id, wallet, network, mint, deck, kind, signature, block_time, entry_price_usd, usd_amount, symbol, image_url, sell_percent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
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
      )
      .run();
    const row = await c.env.DB.prepare(select).bind(signature).first<Row>();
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
