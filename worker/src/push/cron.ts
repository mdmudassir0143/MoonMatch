import { GHOST } from '@moonmatch/shared';
import { tokenPricesDetailed } from '../coingecko/endpoints';
import type { Env } from '../env';
import { sendExpoPush, type PushMessage } from './expo';
import { ghostMessage, ghostPct, ghostReason } from './rules';

/** All timestamps in `snapshots.at` and `alerts_sent.at` are unix milliseconds (like `faucet_drops.at`). */
const MIN = 60_000;
const MAX_WATCHED_MINTS = 1000; // keeps price calls <= 10 (100 mints each) within the Workers Free subrequest cap
const SNAPSHOT_RETENTION_MS = 2 * 60 * MIN;

interface LikeRow {
  wallet: string;
  mint: string;
  network: string;
  symbol: string | null;
  entry_price_usd: number | null;
  t: number;
}
interface Snap {
  mint: string;
  at: number;
  price_usd: number | null;
  liquidity_usd: number | null;
}
interface Candidate {
  wallet: string;
  mint: string;
  network: string;
  symbol: string;
  entry: number | null;
}

// Mainnet (wallet, mint) positions the user has fully exited: net usd_amount <= 0 and the latest sell is
// no earlier than the latest buy. No ghost alerts for those; devnet likes are unaffected.
const SOLD_OUT = `
  sold_out AS (
    SELECT wallet, mint
    FROM swipes
    WHERE network = 'mainnet' AND usd_amount IS NOT NULL
    GROUP BY wallet, mint
    HAVING SUM(usd_amount) <= 0
      AND MAX(CASE WHEN usd_amount < 0 THEN COALESCE(block_time, 0) END)
        >= COALESCE(MAX(CASE WHEN usd_amount >= 0 THEN COALESCE(block_time, 0) END), 0)
  )`;

const ELIGIBLE = `
  eligible AS (
    SELECT s.wallet, s.mint, s.network, s.symbol, s.entry_price_usd, COALESCE(s.block_time, 0) AS t
    FROM swipes s
    LEFT JOIN users u ON u.wallet = s.wallet
    WHERE s.kind IN ('like', 'super')
      AND (s.usd_amount IS NULL OR s.usd_amount >= 0)
      AND s.hidden = 0
      AND (u.wallet IS NULL OR u.alerts_enabled = 1)
      AND EXISTS (SELECT 1 FROM push_tokens p WHERE p.wallet = s.wallet)
      AND NOT (s.network = 'mainnet' AND EXISTS (SELECT 1 FROM sold_out o WHERE o.wallet = s.wallet AND o.mint = s.mint))
  )`;

/** Per (wallet, mint): entry = earliest row's entry price; network/symbol = most recent row's. */
async function loadCandidates(env: Env): Promise<Candidate[]> {
  const { results } = await env.DB.prepare(
    `WITH ${SOLD_OUT}, ${ELIGIBLE}
     SELECT * FROM eligible
     WHERE mint IN (SELECT mint FROM eligible GROUP BY mint ORDER BY MAX(t) DESC LIMIT ${MAX_WATCHED_MINTS})
     ORDER BY t ASC`,
  ).all<LikeRow>();
  const byKey = new Map<string, Candidate>();
  for (const r of results) {
    const k = `${r.wallet}|${r.mint}`;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, { wallet: r.wallet, mint: r.mint, network: r.network, symbol: r.symbol ?? r.mint.slice(0, 4), entry: r.entry_price_usd });
    } else {
      prev.network = r.network;
      if (r.symbol) prev.symbol = r.symbol;
    }
  }
  return [...byKey.values()];
}

/** Snapshot closest to now-60min within [now-70min, now-50min], per mint. */
function pickHourAgo(snaps: Snap[], now: number): Map<string, Snap> {
  const target = now - 60 * MIN;
  const best = new Map<string, Snap>();
  for (const s of snaps) {
    if (s.at < now - 70 * MIN || s.at > now - 50 * MIN) continue;
    const cur = best.get(s.mint);
    if (!cur || Math.abs(s.at - target) < Math.abs(cur.at - target)) best.set(s.mint, s);
  }
  return best;
}

export async function runGhostCron(env: Env, now = Date.now()): Promise<{ sent: number }> {
  const candidates = await loadCandidates(env);
  if (candidates.length === 0) return { sent: 0 };
  const mints = [...new Set(candidates.map((c) => c.mint))];

  let prices;
  try {
    // cache:false: the cron runs every 2 minutes; caching its price batches would add needless D1 writes.
    prices = await tokenPricesDetailed(env, mints, { cache: false });
  } catch (err) {
    console.error('ghost cron: price fetch failed', err);
    return { sent: 0 };
  }

  const { results: snaps } = await env.DB.prepare(
    'SELECT mint, at, price_usd, liquidity_usd FROM snapshots WHERE at >= ? AND at <= ?',
  )
    .bind(now - 70 * MIN, now - 50 * MIN)
    .all<Snap>();
  const hourAgo = pickHourAgo(snaps, now);

  // Persist current readings, then prune.
  const writes = mints
    .filter((m) => prices[m])
    .map((m) =>
      env.DB.prepare('INSERT INTO snapshots (mint, at, price_usd, liquidity_usd) VALUES (?, ?, ?, ?)').bind(
        m,
        now,
        prices[m].priceUsd,
        prices[m].reserveUsd,
      ),
    );
  writes.push(env.DB.prepare('DELETE FROM snapshots WHERE at < ?').bind(now - SNAPSHOT_RETENTION_MS));
  try {
    await env.DB.batch(writes);
  } catch (err) {
    console.error('ghost cron: snapshot write failed', err);
  }

  const { results: recent } = await env.DB.prepare('SELECT wallet, mint FROM alerts_sent WHERE at > ?')
    .bind(now - GHOST.cooldownHours * 60 * MIN)
    .all<{ wallet: string; mint: string }>();
  const cooling = new Set(recent.map((r) => `${r.wallet}|${r.mint}`));

  const { results: tokenRows } = await env.DB.prepare('SELECT wallet, token FROM push_tokens').all<{ wallet: string; token: string }>();
  const tokensByWallet = new Map<string, string[]>();
  for (const t of tokenRows) tokensByWallet.set(t.wallet, [...(tokensByWallet.get(t.wallet) ?? []), t.token]);

  const messages: PushMessage[] = [];
  const owners: { key: string; wallet: string; mint: string; token: string }[] = [];
  for (const c of candidates) {
    try {
      const key = `${c.wallet}|${c.mint}`;
      if (cooling.has(key)) continue;
      const p = prices[c.mint];
      if (!p || p.priceUsd === null) continue;
      const h = hourAgo.get(c.mint);
      const input = {
        entryPriceUsd: c.entry ?? NaN,
        priceNow: p.priceUsd,
        price1hAgo: h?.price_usd ?? null,
        liq1hAgo: h?.liquidity_usd ?? null,
        liqNow: p.reserveUsd,
      };
      const reason = ghostReason(input);
      if (!reason) continue;
      const pct = ghostPct(reason, input);
      if (pct === null) continue;
      const { title, body } = ghostMessage(c.symbol, reason, pct);
      const url = `moonmatch://matches?mint=${encodeURIComponent(c.mint)}&network=${encodeURIComponent(c.network)}`;
      for (const token of tokensByWallet.get(c.wallet) ?? []) {
        messages.push({ to: token, title, body, data: { url }, sound: 'default' });
        owners.push({ key, wallet: c.wallet, mint: c.mint, token });
      }
    } catch (err) {
      console.error('ghost cron: candidate failed', c.wallet, c.mint, err);
    }
  }
  if (messages.length === 0) return { sent: 0 };

  const tickets = await sendExpoPush(env, messages);
  const delivered = new Map<string, { wallet: string; mint: string }>();
  const dead: string[] = [];
  tickets.forEach((t, i) => {
    const o = owners[i];
    if (t.status === 'ok') delivered.set(o.key, { wallet: o.wallet, mint: o.mint });
    else if (t.details?.error === 'DeviceNotRegistered') dead.push(o.token);
  });

  const after = [
    ...[...delivered.values()].map((d) =>
      env.DB.prepare('INSERT INTO alerts_sent (wallet, mint, at) VALUES (?, ?, ?)').bind(d.wallet, d.mint, now),
    ),
    ...[...new Set(dead)].map((tk) => env.DB.prepare('DELETE FROM push_tokens WHERE token = ?').bind(tk)),
  ];
  if (after.length) {
    try {
      await env.DB.batch(after);
    } catch (err) {
      console.error('ghost cron: bookkeeping failed', err);
    }
  }
  return { sent: delivered.size };
}
