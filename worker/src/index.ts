import { Hono } from 'hono';
import { authRoutes } from './auth/routes';
import type { AppEnv, Env } from './env';

const app = new Hono<AppEnv>();

app.get('/health', (c) => c.json({ ok: true }));
app.route('/auth', authRoutes);

export default {
  fetch: app.fetch,
  // Cron handler (every 2 minutes); filled in by later tasks.
  async scheduled(_event: ScheduledController, _env: Env, _ctx: ExecutionContext) {},
};
export { app };
