import { Hono } from 'hono';
import type { Env } from './env';

const app = new Hono<{ Bindings: Env }>();

app.get('/health', (c) => c.json({ ok: true }));

export default {
  fetch: app.fetch,
  // Cron handler (every 2 minutes); filled in by later tasks.
  async scheduled(_event: ScheduledController, _env: Env, _ctx: ExecutionContext) {},
};
export { app };
