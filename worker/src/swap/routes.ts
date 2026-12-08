import { validateSpendSettings, type SpendSettings } from '@moonmatch/shared';
import { Hono } from 'hono';
import { solPriceUsd, WSOL_MINT } from '../coingecko/endpoints';
import type { AppEnv, Env } from '../env';
import { rpc } from '../solana/rpc';
import {
  buildJupiterSwap,
  NoRouteError,
  quoteJupiter,
  type JupiterQuote,
  type JupiterSwap,
  type QuoteParams,
  type SwapParams,
} from './jupiter';
import { checkBuyAllowed, loadSpend, spentTodayUsd } from './limits';
import { kvPut } from '../kv';

export interface SwapDeps {
  solPrice?: (env: Env) => Promise<number>;
  /** Raw base-unit balance of `mint` across all of the wallet's token accounts. */
  tokenBalance?: (env: Env, wallet: string, mint: string) => Promise<bigint>;
  build?: (env: Env, p: SwapParams) => Promise<JupiterSwap>;
  quote?: (env: Env, p: QuoteParams) => Promise<JupiterQuote>;
}

const B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const LAMPORTS_PER_SOL = 1e9;
const TRADABLE_TTL = 300;
const validMint = (m: unknown): m is string =>
  typeof m === 'string' && m.length >= 32 && m.length <= 44 && B58.test(m);

/**
 * Sums balances for the mint across the wallet's token accounts. The RPC's mint filter matches accounts
 * under both the Token and Token-2022 programs.
 */
export async function defaultTokenBalance(env: Env, wallet: string, mint: string): Promise<bigint> {
  const { PublicKey } = await import('@solana/web3.js');
  const conn = await rpc(env, 'mainnet');
  const res = await conn.getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: new PublicKey(mint) });
  let total = 0n;
  for (const a of res.value) {
    const amt = (a.account.data as any)?.parsed?.info?.tokenAmount?.amount;
    if (typeof amt === 'string' && /^\d+$/.test(amt)) total += BigInt(amt);
  }
  return total;
}

async function sol(deps: SwapDeps, env: Env): Promise<number | null> {
  try {
    const p = await (deps.solPrice ?? solPriceUsd)(env);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

export function makeSwapRoutes(deps: SwapDeps = {}) {
  const r = new Hono<AppEnv>();
  const build = deps.build ?? ((env, p) => buildJupiterSwap(env, p));
  const quote = deps.quote ?? ((env, p) => quoteJupiter(env, p));

  r.post('/build', async (c) => {
    const wallet = c.get('wallet');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const invalid = () => c.json({ error: 'invalid_request' }, 400);
    if (!body || typeof body !== 'object') return invalid();
    const { mint, side, usd, percent } = body;
    if (!validMint(mint) || mint === WSOL_MINT) return invalid();
    if (side === 'buy') {
      if (typeof usd !== 'number' || !Number.isFinite(usd) || usd <= 0) return invalid();
    } else if (side === 'sell') {
      if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 0 || percent > 100) return invalid();
    } else return invalid();

    const settings = await loadSpend(c.env, wallet);
    const price = await sol(deps, c.env);
    if (price === null) return c.json({ error: 'price_unavailable' }, 502);

    let params: SwapParams;
    if (side === 'buy') {
      const allowed = checkBuyAllowed(settings, await spentTodayUsd(c.env, wallet), usd as number);
      if (!allowed.ok) return c.json({ error: allowed.error }, 400);
      const lamports = Math.floor(((usd as number) / price) * LAMPORTS_PER_SOL);
      if (!Number.isSafeInteger(lamports) || lamports <= 0) return invalid();
      params = {
        inputMint: WSOL_MINT,
        outputMint: mint,
        amount: String(lamports),
        slippageBps: settings.slippageBps,
        userPublicKey: wallet,
      };
    } else {
      let balance: bigint;
      try {
        balance = await (deps.tokenBalance ?? defaultTokenBalance)(c.env, wallet, mint);
      } catch {
        return c.json({ error: 'rpc_unavailable' }, 502);
      }
      // percent is a finite JS number; scale to integer ppm-style basis to keep BigInt math exact.
      const pctMicro = BigInt(Math.round((percent as number) * 1e6)); // percent * 1e6, up to 1e8
      const amount = (balance * pctMicro) / 100_000_000n;
      if (amount <= 0n) return c.json({ error: 'no_balance' }, 400);
      params = {
        inputMint: mint,
        outputMint: WSOL_MINT,
        amount: amount.toString(),
        slippageBps: settings.slippageBps,
        userPublicKey: wallet,
      };
    }

    try {
      const out = await build(c.env, params);
      const outUsd =
        side === 'buy' ? (usd as number) : (Number(out.outAmount) / LAMPORTS_PER_SOL) * price;
      return c.json({ ...out, usd: outUsd });
    } catch (err) {
      if (err instanceof NoRouteError) return c.json({ error: 'no_route' }, 422);
      return c.json({ error: 'jupiter_unavailable' }, 502);
    }
  });

  r.get('/tradable/:mint', async (c) => {
    const mint = c.req.param('mint');
    if (!validMint(mint) || mint === WSOL_MINT) return c.json({ error: 'invalid_request' }, 400);
    const key = `tradable:${mint}`;
    const hit = await c.env.CACHE.get(key);
    if (hit !== null) {
      try {
        return c.json({ tradable: !!(JSON.parse(hit) as { tradable: boolean }).tradable });
      } catch {
        /* fall through and re-quote */
      }
    }
    const price = await sol(deps, c.env);
    if (price === null) return c.json({ tradable: false });
    const lamports = Math.floor((1 / price) * LAMPORTS_PER_SOL);
    try {
      await quote(c.env, { inputMint: WSOL_MINT, outputMint: mint, amount: String(lamports), slippageBps: 500 });
      await kvPut(c.env.CACHE, key, JSON.stringify({ tradable: true }), { expirationTtl: TRADABLE_TTL });
      return c.json({ tradable: true });
    } catch (err) {
      if (err instanceof NoRouteError) {
        await kvPut(c.env.CACHE, key, JSON.stringify({ tradable: false }), { expirationTtl: TRADABLE_TTL });
      }
      // Any other failure (upstream 5xx, network) is reported as not tradable but never cached.
      return c.json({ tradable: false });
    }
  });

  return r;
}

export function makeSettingsRoutes() {
  const r = new Hono<AppEnv>();
  r.put('/', async (c) => {
    const wallet = c.get('wallet');
    const body = (await c.req.json().catch(() => null)) as { spend?: unknown; alertsEnabled?: unknown } | null;
    if (!body || typeof body !== 'object' || (body.spend === undefined && body.alertsEnabled === undefined)) {
      return c.json({ error: 'invalid_request' }, 400);
    }
    if (body.alertsEnabled !== undefined && typeof body.alertsEnabled !== 'boolean') {
      return c.json({ error: 'invalid_request' }, 400);
    }
    let spendJson: string | null = null;
    if (body.spend !== undefined) {
      const v = validateSpendSettings(body.spend as SpendSettings);
      if (!v.ok) return c.json({ error: v.error }, 400);
      const s = body.spend as SpendSettings;
      // Store only the known fields.
      spendJson = JSON.stringify({
        presetsUsd: s.presetsUsd,
        superMultiplier: s.superMultiplier,
        dailyCapUsd: s.dailyCapUsd,
        slippageBps: s.slippageBps,
      });
    }
    await c.env.DB.prepare('INSERT INTO users (wallet, created_at) VALUES (?, ?) ON CONFLICT(wallet) DO NOTHING')
      .bind(wallet, Date.now())
      .run();
    if (spendJson !== null) {
      await c.env.DB.prepare('UPDATE users SET spend_json = ? WHERE wallet = ?').bind(spendJson, wallet).run();
    }
    if (typeof body.alertsEnabled === 'boolean') {
      await c.env.DB.prepare('UPDATE users SET alerts_enabled = ? WHERE wallet = ?')
        .bind(body.alertsEnabled ? 1 : 0, wallet)
        .run();
    }
    return c.json({ ok: true });
  });
  return r;
}

export const swapRoutes = makeSwapRoutes();
export const settingsRoutes = makeSettingsRoutes();
