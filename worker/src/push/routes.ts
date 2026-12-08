import { Hono } from 'hono';
import type { AppEnv } from '../env';

const TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[.+\]$/;

export const pushRoutes = new Hono<AppEnv>();

pushRoutes.post('/register', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
  const token = body?.token;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return c.json({ error: 'invalid_request' }, 400);
  // Upsert: a device token re-registered by another wallet moves to that wallet.
  await c.env.DB.prepare(
    'INSERT INTO push_tokens (wallet, token) VALUES (?, ?) ON CONFLICT(token) DO UPDATE SET wallet = excluded.wallet',
  )
    .bind(c.get('wallet'), token)
    .run();
  return c.json({ ok: true });
});
