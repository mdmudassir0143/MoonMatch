import type { Env } from '../env';

/**
 * Jupiter Swap API v1 (Metis): GET {JUPITER_API_URL}/swap/v1/quote and POST {JUPITER_API_URL}/swap/v1/swap.
 * Docs: https://developers.jup.ag/docs/swap/v1/get-quote and .../build-swap-transaction.
 * The `x-api-key` header is sent only when JUPITER_API_KEY is set.
 */
export class NoRouteError extends Error {
  constructor() {
    super('no_route');
  }
}
export class JupiterError extends Error {}

const NO_ROUTE_CODES = new Set(['COULD_NOT_FIND_ANY_ROUTE', 'TOKEN_NOT_TRADABLE', 'ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT']);

export interface QuoteParams {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
}
export interface SwapParams extends QuoteParams {
  userPublicKey: string;
}
export interface JupiterSwap {
  swapTransaction: string;
  outAmount: string;
  priceImpactPct: number;
  lastValidBlockHeight: number;
}
export interface JupiterQuote {
  outAmount: string;
  priceImpactPct: number;
  raw?: unknown;
}

function headers(env: Env, json = false): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['content-type'] = 'application/json';
  if (env.JUPITER_API_KEY) h['x-api-key'] = env.JUPITER_API_KEY;
  return h;
}

async function parse(res: Response): Promise<any> {
  if (res.ok) {
    try {
      return await res.json();
    } catch {
      throw new JupiterError('invalid json');
    }
  }
  const body = (await res.json().catch(() => null)) as { errorCode?: string } | null;
  if (res.status === 400 && body?.errorCode && NO_ROUTE_CODES.has(body.errorCode)) throw new NoRouteError();
  throw new JupiterError(`jupiter ${res.status}`);
}

async function rawQuote(env: Env, p: QuoteParams, f: typeof fetch): Promise<any> {
  const qs = new URLSearchParams({
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    amount: p.amount,
    slippageBps: String(p.slippageBps),
  });
  let res: Response;
  try {
    res = await f(`${env.JUPITER_API_URL}/swap/v1/quote?${qs}`, { headers: headers(env) });
  } catch {
    throw new JupiterError('network');
  }
  const q = await parse(res);
  if (!q || typeof q.outAmount !== 'string') throw new JupiterError('bad quote');
  return q;
}

/** Jupiter reports price impact as a fraction (0.0123 = 1.23%); the API exposes percent. */
function impactPercent(v: unknown): number {
  return (Number(v) || 0) * 100;
}

export async function quoteJupiter(env: Env, p: QuoteParams, f: typeof fetch = fetch): Promise<JupiterQuote> {
  const q = await rawQuote(env, p, f);
  return { outAmount: q.outAmount, priceImpactPct: impactPercent(q.priceImpactPct) };
}

export async function buildJupiterSwap(env: Env, p: SwapParams, f: typeof fetch = fetch): Promise<JupiterSwap> {
  const quote = await rawQuote(env, p, f);
  let res: Response;
  try {
    res = await f(`${env.JUPITER_API_URL}/swap/v1/swap`, {
      method: 'POST',
      headers: headers(env, true),
      body: JSON.stringify({
        quoteResponse: quote,
        userPublicKey: p.userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
      }),
    });
  } catch {
    throw new JupiterError('network');
  }
  const s = await parse(res);
  if (!s || typeof s.swapTransaction !== 'string' || !s.swapTransaction) throw new JupiterError('bad swap');
  return {
    swapTransaction: s.swapTransaction,
    outAmount: quote.outAmount,
    priceImpactPct: impactPercent(quote.priceImpactPct),
    lastValidBlockHeight: Number(s.lastValidBlockHeight) || 0,
  };
}
