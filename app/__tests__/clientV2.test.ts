import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApi } from '../src/api/client'

function mockFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))
}
const make = (f: ReturnType<typeof mockFetch>) =>
  createApi('http://x', () => 'tok', { fetch: f as unknown as typeof fetch, streamFetch: f as unknown as typeof fetch })

describe('createApi v2 routes', () => {
  it('unmatch POSTs the devnet network for the mint', async () => {
    const f = mockFetch(200, { ok: true })
    expect(await make(f).unmatch('Mi/nt', 'devnet')).toEqual({ ok: true })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('http://x/matches/Mi%2Fnt/unmatch')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ network: 'devnet' })
  })

  it('rematch returns the match row; 404 not_liked surfaces as ApiError', async () => {
    const ok = mockFetch(200, { ok: true, match: { mint: 'M' } })
    expect((await make(ok).rematch('M', 'devnet', { usdAmount: 50, tier: 'dinner' })).match).toEqual({ mint: 'M' })
    expect(ok.mock.calls[0][0]).toBe('http://x/matches/M/rematch')
    expect(JSON.parse(String(ok.mock.calls[0][1]?.body))).toEqual({ network: 'devnet', usdAmount: 50, tier: 'dinner' })
    const nf = mockFetch(404, { error: 'not_liked' })
    const err = await make(nf)
      .rematch('M', 'devnet', { usdAmount: 10 })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('not_liked')
  })

  it('picks and trending hit their routes', async () => {
    const f = mockFetch(200, { picks: [], refreshesAt: 1 })
    await make(f).picks()
    expect(f.mock.calls[0][0]).toBe('http://x/picks')
    const t = mockFetch(200, { rows: [] })
    expect(await make(t).trending('mainnet')).toEqual({ rows: [] })
    expect(t.mock.calls[0][0]).toBe('http://x/trending?network=mainnet')
  })

  it('a 403 not_matched from chat throws ApiError(403, not_matched)', async () => {
    const f = mockFetch(403, { error: 'not_matched' })
    const err = await (async () => {
      for await (const _ of make(f).chat('M', [{ role: 'user', content: 'hi' }])) void _
    })().catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(403)
    expect(err.code).toBe('not_matched')
  })

  it("walletDates reads a wallet's public dates for a network", async () => {
    const f = mockFetch(200, { wallet: 'W/1', dates: [] })
    expect(await make(f).walletDates('W/1', 'mainnet')).toEqual({ wallet: 'W/1', dates: [] })
    expect(f.mock.calls[0][0]).toBe('http://x/wallets/W%2F1/dates?network=mainnet')
  })

  it('bankroll and reset hit /me/bankroll', async () => {
    const f = mockFetch(200, { cashUsd: 1000 })
    expect(await make(f).bankroll()).toEqual({ cashUsd: 1000 })
    expect(f.mock.calls[0][0]).toBe('http://x/me/bankroll')
    expect(f.mock.calls[0][1]?.method).toBe('GET')
    const r = mockFetch(200, { cashUsd: 1000 })
    await make(r).resetBankroll()
    expect(r.mock.calls[0][0]).toBe('http://x/me/bankroll/reset')
    expect(r.mock.calls[0][1]?.method).toBe('POST')
  })

  it('addPracticeDate POSTs the amount, tier and requestId', async () => {
    const f = mockFetch(200, { ok: true, replayed: false })
    await make(f).addPracticeDate('Mi/nt', { usdAmount: 50, tier: 'dinner', requestId: 'abcdefgh12' })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('http://x/practice/positions/Mi%2Fnt/add')
    expect(JSON.parse(String(init?.body))).toEqual({ usdAmount: 50, tier: 'dinner', requestId: 'abcdefgh12' })
  })
})
