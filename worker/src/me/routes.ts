import type { Me } from "@moonmatch/shared";
import { Hono } from "hono";
import type { AppEnv, Env } from "../env";
import {
  defaultFaucetChain,
  requestFaucet,
  type FaucetChain,
} from "../solana/faucet";
import { parseSpend, spentTodayUsd } from "../swap/limits";
import { rightSwipesUsedToday } from "../swipes/usage";
import { dailyAllowance, getPerks, type Perks } from "../solana/perks";
import { tokenPrices } from "../coingecko/endpoints";
import { loadBankroll, resetBankroll, type PriceFetcher } from "../practice/positions";

export interface MeDeps {
  faucetChain?: (env: Env) => FaucetChain;
  perks?: (env: Env, wallet: string) => Promise<Perks>;
  prices?: PriceFetcher;
}

export function makeMeRoutes(deps: MeDeps = {}) {
  const r = new Hono<AppEnv>();

  r.post("/faucet", async (c) => {
    const wallet = c.get("wallet");
    try {
      const chain = (deps.faucetChain ?? defaultFaucetChain)(c.env);
      return c.json(await requestFaucet(c.env, wallet, chain));
    } catch (err) {
      console.error(
        "[faucet] failed",
        err instanceof Error ? `${err.name}: ${err.message}` : err,
      );
      return c.json({ error: "faucet_unavailable" }, 503);
    }
  });

  r.get("/me", async (c) => {
    const wallet = c.get("wallet");
    const perks = await (deps.perks ?? ((e, w) => getPerks(e, w)))(
      c.env,
      wallet,
    ).catch((): Perks => ({ verifiedSeeker: false, skrHolder: false }));
    const user = await c.env.DB.prepare(
      "SELECT alerts_enabled, spend_json FROM users WHERE wallet = ?",
    )
      .bind(wallet)
      .first<{ alerts_enabled: number; spend_json: string | null }>();
    const me: Me = {
      wallet,
      ...perks,
      dailyAllowance: dailyAllowance(perks),
      rightSwipesUsedToday: await rightSwipesUsedToday(c.env, wallet),
      spentTodayUsd: Math.round((await spentTodayUsd(c.env, wallet)) * 100) / 100,
      spend: parseSpend(user?.spend_json),
      alertsEnabled: user ? !!user.alerts_enabled : true,
    };
    return c.json(me);
  });

  // Practice bankroll of the current run: free cash plus open paper positions at live prices.
  r.get("/me/bankroll", async (c) =>
    c.json(await loadBankroll(c.env, c.get("wallet"), deps.prices ?? tokenPrices)),
  );

  // Reset: closes open paper positions without credit, cash back to $1,000, starts a new run.
  r.post("/me/bankroll/reset", async (c) => {
    const wallet = c.get("wallet");
    await resetBankroll(c.env.DB, wallet);
    return c.json(await loadBankroll(c.env, wallet, deps.prices ?? tokenPrices));
  });

  return r;
}

export const meRoutes = makeMeRoutes();
