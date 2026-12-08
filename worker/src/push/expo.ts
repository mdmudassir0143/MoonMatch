import type { Env } from '../env';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_BATCH = 100;

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  sound?: 'default';
}
export interface PushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

/**
 * Sends messages in batches of up to 100 per request. Returns one ticket per message,
 * in order; a message whose batch failed (network/HTTP/shape error) gets a synthetic error ticket.
 */
export async function sendExpoPush(env: Env, messages: PushMessage[]): Promise<PushTicket[]> {
  const tickets: PushTicket[] = [];
  for (let i = 0; i < messages.length; i += EXPO_BATCH) {
    const batch = messages.slice(i, i + EXPO_BATCH);
    let res: PushTicket[] | null = null;
    try {
      const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
      if (env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
      const r = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
      if (r.ok) {
        const body = (await r.json()) as { data?: PushTicket[] };
        if (Array.isArray(body.data) && body.data.length === batch.length) res = body.data;
      }
    } catch (err) {
      console.error('expo push batch failed', err);
    }
    tickets.push(...(res ?? batch.map((): PushTicket => ({ status: 'error', message: 'batch_failed' }))));
  }
  return tickets;
}
