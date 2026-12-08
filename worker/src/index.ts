import { Hono } from 'hono';
import { requireAuth } from './auth/middleware';
import { authRoutes } from './auth/routes';
import { chatRoutes } from './chat/routes';
import { deckRoutes } from './deck/routes';
import type { AppEnv, Env } from './env';
import { matchRoutes } from './matches/routes';
import { meRoutes } from './me/routes';
import { settingsRoutes, swapRoutes } from './swap/routes';
import { swipeRoutes } from './swipes/routes';
import { tokenRoutes } from './token/routes';

const app = new Hono<AppEnv>();

app.get('/health', (c) => c.json({ ok: true }));
app.route('/auth', authRoutes);
app.use('/deck', requireAuth);
app.route('/deck', deckRoutes);
app.use('/token/*', requireAuth);
app.route('/token', chatRoutes);
app.route('/token', tokenRoutes);

app.use('/swipes', requireAuth);
app.route('/swipes', swipeRoutes);

app.use('/matches', requireAuth);
app.use('/matches/*', requireAuth);
app.use('/leaderboard', requireAuth);
app.route('/', matchRoutes);

app.use('/faucet', requireAuth);
app.use('/me', requireAuth);
app.route('/', meRoutes);

app.use('/swap/*', requireAuth);
app.route('/swap', swapRoutes);
app.use('/settings', requireAuth);
app.route('/settings', settingsRoutes);

export default {
  fetch: app.fetch,
  // Cron handler (every 2 minutes); filled in by later tasks.
  async scheduled(_event: ScheduledController, _env: Env, _ctx: ExecutionContext) {},
};
export { app };
