import type { ChatMessage } from '@moonmatch/shared';
import type { Env } from '../env';

export class ChatUnavailable extends Error {}

const enc = new TextEncoder();
const frame = (o: unknown) => enc.encode(`data: ${typeof o === 'string' ? o : JSON.stringify(o)}\n\n`);

/** Text delta from one Workers AI stream event: `{"response":"..."}` (OpenAI-style choices[0].delta.content tolerated). */
function deltaText(ev: unknown): string {
  const e = ev as { response?: unknown; choices?: { delta?: { content?: unknown } }[] } | null;
  if (typeof e?.response === 'string') return e.response;
  const c = e?.choices?.[0]?.delta?.content;
  return typeof c === 'string' ? c : '';
}

/** Opens the Workers AI stream; throws ChatUnavailable if it can't start. Returns our SSE stream. */
export async function streamChat(env: Env, system: string, messages: ChatMessage[]): Promise<ReadableStream<Uint8Array>> {
  let upstream: unknown;
  try {
    upstream = await env.AI.run(env.CHAT_MODEL, {
      messages: [{ role: 'system', content: system }, ...messages],
      max_tokens: 400,
      stream: true,
    });
  } catch {
    throw new ChatUnavailable();
  }
  if (!(upstream instanceof ReadableStream)) throw new ChatUnavailable();
  const reader = (upstream as ReadableStream<Uint8Array>).getReader();
  const dec = new TextDecoder();
  let buf = '';
  let finished = false;

  /** Processes complete lines; returns true once `data: [DONE]` is seen. */
  const handle = (block: string, ctrl: ReadableStreamDefaultController<Uint8Array>): boolean => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return true;
      let ev: unknown;
      try {
        ev = JSON.parse(payload);
      } catch {
        continue;
      }
      const text = deltaText(ev);
      if (text) ctrl.enqueue(frame({ text }));
    }
    return false;
  };

  const finish = (ctrl: ReadableStreamDefaultController<Uint8Array>) => {
    finished = true;
    ctrl.enqueue(frame('[DONE]'));
    ctrl.close();
    void reader.cancel().catch(() => undefined);
  };

  return new ReadableStream<Uint8Array>({
    // A pull that enqueues nothing (e.g. a usage-only event) would never be re-invoked, so loop until output or end.
    async pull(ctrl) {
      try {
        while (!finished) {
          const before = ctrl.desiredSize;
          const { done, value } = await reader.read();
          if (done) {
            if (buf.trim()) handle(buf, ctrl);
            finish(ctrl);
            return;
          }
          buf += dec.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? '';
          if (handle(lines.join('\n'), ctrl)) {
            finish(ctrl);
            return;
          }
          if (ctrl.desiredSize !== before) return;
        }
      } catch {
        finished = true;
        ctrl.enqueue(frame({ error: 'chat_unavailable' }));
        ctrl.close();
        void reader.cancel().catch(() => undefined);
      }
    },
    cancel() {
      return reader.cancel();
    },
  });
}
