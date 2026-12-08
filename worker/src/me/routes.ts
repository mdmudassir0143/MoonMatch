import { DEFAULT_SPEND, type Me, type SpendSettings } from '@moonmatch/shared';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import { defaultFaucetChain, requestFaucet, type FaucetChain } from '../solana/faucet';
import { dailyAllowance, getPerks, type Perks } from '../solana/perks';

export interface MeDeps {
  faucetChain?: (env: Env) => FaucetChain;
  perks?: (env: Env, wallet: string) => Promise<Perks>;
}

export function makeMeRoutes(deps: MeDeps = {}) {
  const r = new Hono<AppEnv>();

  r.post('/faucet', async (c) => {
    const wallet = c.get('wallet');
    try {
      const chain = (deps.faucetChain ?? defaultFaucetChain)(c.env);
      return c.json(await requestFaucet(c.env, wallet, chain));
    } catch {
      return c.json({ error: 'faucet_unavailable' }, 503);
    }
  });

  r.get('/me', async (c) => {
    const wallet = c.get('wallet');
    const perks = await (deps.perks ?? ((e, w) => getPerks(e, w)))(c.env, wallet).catch(
      (): Perks => ({ verifiedSeeker: false, skrHolder: false }),
    );
    const user = await c.env.DB.prepare('SELECT alerts_enabled, spend_json FROM users WHERE wallet = ?')
      .bind(wallet)
      .first<{ alerts_enabled: number; spend_json: string | null }>();
    const startOfDaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
    const used = await c.env.DB.prepare(
      'SELECT COUNT(*) AS n FROM swipes WHERE wallet = ? AND block_time >= ? AND (usd_amount IS NULL OR usd_amount >= 0)',
    )
      .bind(wallet, startOfDaySec)
      .first<{ n: number }>();
    const me: Me = {
      wallet,
      ...perks,
      dailyAllowance: dailyAllowance(perks),
      rightSwipesUsedToday: used?.n ?? 0,
      spend: user?.spend_json ? (JSON.parse(user.spend_json) as SpendSettings) : DEFAULT_SPEND,
      alertsEnabled: user ? !!user.alerts_enabled : true,
    };
    return c.json(me);
  });

  return r;
}

export const meRoutes = makeMeRoutes();
