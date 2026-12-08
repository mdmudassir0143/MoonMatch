import { sign, verify } from 'hono/jwt';
import type { Env } from '../env';

const WEEK_SECONDS = 7 * 24 * 60 * 60;

export function signJwt(env: Env, wallet: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + WEEK_SECONDS;
  return sign({ sub: wallet, exp }, env.JWT_SECRET, 'HS256');
}

/** Returns the wallet (sub) or null if invalid/expired. */
export async function verifyJwt(env: Env, token: string): Promise<string | null> {
  try {
    const p = await verify(token, env.JWT_SECRET, 'HS256');
    return typeof p.sub === 'string' ? p.sub : null;
  } catch {
    return null;
  }
}
