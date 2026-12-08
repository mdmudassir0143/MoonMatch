import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { signJwt } from './jwt';
import { allowNonceRequest, createNonce, verifySignIn } from './siws';

export const authRoutes = new Hono<AppEnv>();

authRoutes.get('/nonce', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
  if (!(await allowNonceRequest(c.env, ip))) return c.json({ error: 'rate_limited' }, 429);
  return c.json({ nonce: await createNonce(c.env) });
});

authRoutes.post('/verify', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body.address !== 'string' ||
    typeof body.signedMessage !== 'string' ||
    typeof body.signature !== 'string'
  ) {
    return c.json({ error: 'invalid sign-in' }, 401);
  }
  const wallet = await verifySignIn(c.env, body);
  if (!wallet) return c.json({ error: 'invalid sign-in' }, 401);
  await c.env.DB.prepare('INSERT INTO users (wallet, created_at) VALUES (?, ?) ON CONFLICT(wallet) DO NOTHING')
    .bind(wallet, Date.now())
    .run();
  return c.json({ token: await signJwt(c.env, wallet), wallet });
});
