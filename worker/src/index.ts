import { Hono } from 'hono';
import { requireAuth } from './auth/middleware';
import { authRoutes } from './auth/routes';
import { deckRoutes } from './deck/routes';
import type { AppEnv, Env } from './env';
import { tokenRoutes } from './token/routes';

const app = new Hono<AppEnv>();

app.get('/health', (c) => c.json({ ok: true }));
app.route('/auth', authRoutes);
app.use('/deck', requireAuth);
app.route('/deck', deckRoutes);
app.use('/token/*', requireAuth);
app.route('/token', tokenRoutes);

export default {
  fetch: app.fetch,
  // Cron handler (every 2 minutes); filled in by later tasks.
  async scheduled(_event: ScheduledController, _env: Env, _ctx: ExecutionContext) {},
};
export { app };
