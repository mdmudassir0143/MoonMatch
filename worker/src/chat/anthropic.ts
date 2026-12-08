import type { ChatMessage } from '@moonmatch/shared';
import type { Env } from '../env';

export const CHAT_MODEL = 'claude-sonnet-5-5';

export class ChatUnavailable extends Error {}

const enc = new TextEncoder();
const frame = (o: unknown) => enc.encode(`data: ${typeof o === 'string' ? o : JSON.stringify(o)}\n\n`);

/** Opens the upstream stream; throws ChatUnavailable if it can't start. Returns our SSE stream. */
export async function streamChat(env: Env, system: string, messages: ChatMessage[]): Promise<ReadableStream<Uint8Array>> {
  let res: Response;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: CHAT_MODEL, max_tokens: 400, system, messages, stream: true }),
    });
  } catch {
    throw new ChatUnavailable();
  }
  if (!res.ok || !res.body) throw new ChatUnavailable();
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';

  const handle = (block: string, ctrl: ReadableStreamDefaultController<Uint8Array>) => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue;
      let ev: { type?: string; delta?: { type?: string; text?: string } };
      try {
        ev = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') ctrl.enqueue(frame({ text: ev.delta.text }));
      else if (ev.type === 'error') throw new ChatUnavailable();
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          if (buf.trim()) handle(buf, ctrl);
          ctrl.enqueue(frame('[DONE]'));
          ctrl.close();
          return;
        }
        buf += dec.decode(value, { stream: true });
        const parts = buf.split(/\r?\n\r?\n/);
        buf = parts.pop() ?? '';
        for (const p of parts) handle(p, ctrl);
      } catch {
        ctrl.enqueue(frame({ error: 'chat_unavailable' }));
        ctrl.close();
        reader.cancel().catch(() => undefined);
      }
    },
    cancel() {
      return reader.cancel();
    },
  });
}
