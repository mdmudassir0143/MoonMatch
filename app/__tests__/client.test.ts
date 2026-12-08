import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApi } from '../src/api/client'

function mockFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))
}

describe('createApi', () => {
  it('adds the Bearer token', async () => {
    const f = mockFetch(200, { wallet: 'W' })
    const api = createApi('http://x', () => 'tok', { fetch: f as unknown as typeof fetch })
    await api.me()
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('http://x/me')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer tok')
  })

  it('omits Authorization without a jwt', async () => {
    const f = mockFetch(200, { nonce: 'n' })
    const api = createApi('http://x', () => null, { fetch: f as unknown as typeof fetch })
    await api.nonce()
    expect(new Headers(f.mock.calls[0][1]?.headers).get('authorization')).toBeNull()
  })

  it('maps a 429 body to ApiError with the code', async () => {
    const f = mockFetch(429, { error: 'allowance_exceeded' })
    const api = createApi('http://x', () => 'tok', { fetch: f as unknown as typeof fetch })
    const err = await api
      .recordSwipe({ signature: 's', network: 'devnet', mint: 'm', deck: 'fresh', kind: 'like' })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(429)
    expect(err.code).toBe('allowance_exceeded')
  })

  it('streams chat text from SSE chunks', async () => {
    const enc = new TextEncoder()
    const chunks = ['data: {"text":"Hel', 'lo"}\n\ndata: {"text":" there"}\n\n', 'data: [DONE]\n\n']
    const body = new ReadableStream({
      start(c) {
        chunks.forEach((x) => c.enqueue(enc.encode(x)))
        c.close()
      },
    })
    const f = vi.fn(async () => new Response(body, { status: 200 }))
    const api = createApi('http://x', () => 'tok', { streamFetch: f as unknown as typeof fetch })
    let out = ''
    for await (const t of api.chat('mint', [{ role: 'user', content: 'hi' }])) out += t
    expect(out).toBe('Hello there')
  })
})
