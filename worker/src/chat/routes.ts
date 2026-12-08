import { CHAT_DAILY_LIMIT, type ChatMessage } from '@moonmatch/shared';
import { Hono } from 'hono';
import { CoinGeckoError } from '../coingecko/client';
import type { AppEnv } from '../env';
import { ChatUnavailable, streamChat } from './llm';
import { buildDataPack, TokenNotFound } from './dataPack';
import { systemPrompt } from './prompt';

export const chatRoutes = new Hono<AppEnv>();

const MAX_CONTENT = 2000;
const KEEP = 10;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function parseMessages(body: unknown): ChatMessage[] | null {
  const list = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(list) || list.length === 0) return null;
  for (const m of list) {
    if (!m || typeof m !== 'object') return null;
    const { role, content } = m as ChatMessage;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || content.length > MAX_CONTENT) return null;
  }
  const msgs = (list as ChatMessage[]).map((m) => ({ role: m.role, content: m.content }));
  if (msgs[msgs.length - 1].role !== 'user') return null;
  const kept = msgs.slice(-KEEP);
  if (kept[0].role === 'assistant') kept.shift();
  return kept;
}

/** Atomic per-wallet per-UTC-day increment; returns the new count. */
async function bump(db: D1Database, wallet: string): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const row = await db
    .prepare(
      'INSERT INTO chat_usage (wallet, day, count) VALUES (?, ?, 1) ON CONFLICT(wallet, day) DO UPDATE SET count = count + 1 RETURNING count',
    )
    .bind(wallet, day)
    .first<{ count: number }>();
  return row?.count ?? CHAT_DAILY_LIMIT + 1;
}

chatRoutes.post('/:mint/chat', async (c) => {
  const mint = c.req.param('mint');
  if (!BASE58.test(mint)) return c.json({ error: 'invalid mint' }, 400);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid_request' }, 400);
  }
  const messages = parseMessages(body);
  if (!messages) return c.json({ error: 'invalid_request' }, 400);

  const matched = await c.env.DB.prepare(
    'SELECT 1 AS ok FROM swipes WHERE wallet = ? AND mint = ? AND hidden = 0 AND (usd_amount IS NULL OR usd_amount >= 0) LIMIT 1',
  )
    .bind(c.get('wallet'), mint)
    .first();
  if (!matched) return c.json({ error: 'not_matched' }, 403);

  if ((await bump(c.env.DB, c.get('wallet'))) > CHAT_DAILY_LIMIT) return c.json({ error: 'chat_limit' }, 429);

  try {
    const pack = await buildDataPack(c.env, mint);
    const stream = await streamChat(c.env, systemPrompt(pack), messages);
    return new Response(stream, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' },
    });
  } catch (err) {
    if (err instanceof TokenNotFound) return c.json({ error: 'token not found' }, 404);
    if (err instanceof ChatUnavailable || err instanceof CoinGeckoError) return c.json({ error: 'chat_unavailable' }, 502);
    throw err;
  }
});
