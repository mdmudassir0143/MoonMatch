import { cachePurgeExpired, flushCache, withCacheSession } from "./cache";
import { wellKnownRoutes } from "./wellknown/routes";
import { Hono } from "hono";
import { requireAuth } from "./auth/middleware";
import { authRoutes } from "./auth/routes";
import { purgeExpiredNonces } from "./auth/siws";
import { chatRoutes } from "./chat/routes";
import { deckRoutes } from "./deck/routes";
import type { AppEnv, Env } from "./env";
import { matchRoutes } from "./matches/routes";
import { meRoutes } from "./me/routes";
import { runGhostCron } from "./push/cron";
import { picksRoutes } from "./picks/routes";
import { practiceRoutes } from "./practice/routes";
import { purgePracticeRequests } from "./practice/positions";
import { pushRoutes } from "./push/routes";
import { settingsRoutes, swapRoutes } from "./swap/routes";
import { swipeRoutes } from "./swipes/routes";
import { tokenRoutes } from "./token/routes";

const app = new Hono<AppEnv>();

// Request-scoped cache session: memoised reads + one batched flush (D1 free plan: 50 queries per invocation).
app.use("*", async (c, next) => {
  c.env = withCacheSession(c.env);
  await next();
  const flush = flushCache(c.env);
  try {
    c.executionCtx.waitUntil(flush);
  } catch {
    await flush; // no ExecutionContext (e.g. app.request in tests)
  }
});

app.get("/health", (c) => c.json({ ok: true }));
app.route("/", wellKnownRoutes());
app.route("/auth", authRoutes);
app.use("/deck", requireAuth);
app.route("/deck", deckRoutes);
app.use("/token/*", requireAuth);
app.route("/token", chatRoutes);
app.route("/token", tokenRoutes);

app.use("/swipes", requireAuth);
app.route("/swipes", swipeRoutes);

app.use("/matches", requireAuth);
app.use("/matches/*", requireAuth);
app.use("/leaderboard", requireAuth);
app.use("/wallets/*", requireAuth);
app.route("/", matchRoutes);

app.use("/picks", requireAuth);
app.use("/trending", requireAuth);
app.route("/", picksRoutes);

app.use("/faucet", requireAuth);
app.use("/me", requireAuth);
app.use("/me/*", requireAuth);
app.route("/", meRoutes);

app.use("/practice/*", requireAuth);
app.route("/practice", practiceRoutes);

app.use("/swap/*", requireAuth);
app.route("/swap", swapRoutes);
app.use("/push/*", requireAuth);
app.route("/push", pushRoutes);
app.use("/settings", requireAuth);
app.route("/settings", settingsRoutes);

export default {
  fetch: app.fetch,
  // Cron handler (every 2 minutes): Ghosted push alerts, plus expired-nonce cleanup.
  async scheduled(
    _event: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ) {
    const session = withCacheSession(env);
    ctx.waitUntil(
      runGhostCron(session)
        .catch((err) => console.error("ghost cron failed", err))
        .then(() => flushCache(session)),
    );
    ctx.waitUntil(
      purgeExpiredNonces(env).catch((err) =>
        console.error("nonce purge failed", err),
      ),
    );
    ctx.waitUntil(cachePurgeExpired(env));
    ctx.waitUntil(
      purgePracticeRequests(env.DB).catch((err) =>
        console.error("practice request purge failed", err),
      ),
    );
  },
};
export { app };
