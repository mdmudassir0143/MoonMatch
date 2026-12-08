import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';
import { verifyJwt } from './jwt';

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const m = /^Bearer (.+)$/i.exec(header);
  const wallet = m ? await verifyJwt(c.env, m[1]) : null;
  if (!wallet) return c.json({ error: 'unauthorized' }, 401);
  c.set('wallet', wallet);
  await next();
});
