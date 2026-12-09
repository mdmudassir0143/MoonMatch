import type {
  Bankroll,
  ChatMessage,
  Dealbreakers,
  DeckId,
  DeckPage,
  LeaderRow,
  ExRow,
  MatchRow,
  Me,
  Network,
  PicksResponse,
  SpendSettings,
  SwipeKind,
  Tier,
  TokenCard,
  TrendingRow,
  WalletDatesResponse,
} from '@moonmatch/shared'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string,
  ) {
    super(`${status} ${code}`)
    this.name = 'ApiError'
  }
}

export type OhlcvTimeframe = string
export interface ChartPoint {
  t: number
  c: number
}
export interface Holder {
  address: string
  pct: number | null
  label: string | null
}
export interface Trade {
  t: string
  side: string
  usd: number | null
  wallet: string
}
export interface SmartMoney {
  verdict: 'in' | 'split' | 'exited' | 'unknown'
  provenIn: number
  provenTotal: number
  label: string
}
export interface SwapBuild {
  swapTransaction: string
  outAmount: string
  priceImpactPct: number
  lastValidBlockHeight: number
  usd: number
}
export type FaucetResult = { sent: true; signature: string } | { sent: false; reason: string }
export interface WalletPnlRow {
  mint: string
  symbol: string
  valueUsd: number | null
  unrealizedPnlUsd: number | null
  realizedPnlUsd: number | null
}
export interface SwipeBody {
  signature: string
  network: Network
  mint: string
  deck: DeckId
  kind: SwipeKind
  side?: 'buy' | 'sell'
  /** Real sells only: share of the position sold (100 = sold out, the match leaves /matches). */
  percent?: number
  /** Practice: dollars on this date, required on devnet (debited from the bankroll). */
  usdAmount?: number
  /** Dating tier of a buy / Practice date. */
  tier?: Tier
}

/** An open Practice paper position, as the swipe / date routes return it. */
export interface PositionSummary {
  investedUsd: number
  qty: number
  entryPriceUsd: number
  tier: Tier | null
}

export interface SwipeResult {
  recorded: boolean
  match: MatchRow
  /** devnet only: the paper position after this date; null when none opened. */
  position?: PositionSummary | null
  /** devnet only: the like is recorded but the bankroll could not pay for the date. */
  bankrollShort?: boolean
  /** devnet only: free cash after this date. */
  cashUsd?: number
}

export interface DateAmount {
  usdAmount: number
  tier?: Tier
}

export interface ApiOptions {
  /** JSON requests (defaults to global fetch). */
  fetch?: typeof fetch
  /** Streaming chat request (defaults to `expo/fetch`, which supports response streaming). */
  streamFetch?: typeof fetch
}

function b64url(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function toError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; detail?: unknown } | null
  return new ApiError(
    res.status,
    typeof body?.error === 'string' ? body.error : 'unknown',
    typeof body?.detail === 'string' ? body.detail : undefined,
  )
}

export function createApi(baseUrl: string, getJwt: () => string | null, opts: ApiOptions = {}) {
  const doFetch = (...a: Parameters<typeof fetch>) => (opts.fetch ?? fetch)(...a)

  function headers(json: boolean): Record<string, string> {
    const h: Record<string, string> = {}
    if (json) h['content-type'] = 'application/json'
    const jwt = getJwt()
    if (jwt) h.authorization = `Bearer ${jwt}`
    return h
  }

  async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await doFetch(`${baseUrl}${path}`, {
      method,
      headers: headers(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) throw await toError(res)
    return (await res.json()) as T
  }

  const q = (params: Record<string, string | undefined>) => {
    const e = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]
    return e.length ? `?${new URLSearchParams(e).toString()}` : ''
  }
  const m = (mint: string) => encodeURIComponent(mint)

  async function* chat(mint: string, messages: ChatMessage[]): AsyncGenerator<string> {
    let streamFetch = opts.streamFetch
    if (!streamFetch) streamFetch = (await import('expo/fetch')).fetch as unknown as typeof fetch
    const res = await streamFetch(`${baseUrl}/token/${m(mint)}/chat`, {
      method: 'POST',
      headers: { ...headers(true), accept: 'text/event-stream' },
      body: JSON.stringify({ messages }),
    })
    if (!res.ok) throw await toError(res)
    if (!res.body) throw new ApiError(res.status, 'no_stream')
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (value) buf += decoder.decode(value, { stream: true })
        let idx: number
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const event = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          for (const line of event.split('\n')) {
            if (!line.startsWith('data:')) continue
            const data = line.slice(5).trim()
            if (data === '[DONE]') return
            let parsed: { text?: string; error?: string }
            try {
              parsed = JSON.parse(data)
            } catch {
              continue
            }
            if (parsed.error) throw new ApiError(200, parsed.error)
            if (parsed.text) yield parsed.text
          }
        }
        if (done) return
      }
    } finally {
      reader.cancel().catch(() => {})
    }
  }

  return {
    nonce: () => req<{ nonce: string }>('GET', '/auth/nonce'),
    verify: (body: { address: string; signedMessage: string; signature: string }) =>
      req<{ token: string; wallet: string }>('POST', '/auth/verify', body),
    me: () => req<Me>('GET', '/me'),
    deck: (deck: DeckId, cursor?: string | null, filters?: Dealbreakers) =>
      req<DeckPage>(
        'GET',
        `/deck${q({ deck, cursor: cursor || undefined, filters: filters ? b64url(JSON.stringify(filters)) : undefined })}`,
      ),
    token: (mint: string) => req<TokenCard>('GET', `/token/${m(mint)}`),
    chart: (mint: string, pool: string, tf: OhlcvTimeframe) =>
      req<{ points: ChartPoint[] }>('GET', `/token/${m(mint)}/chart${q({ pool, tf })}`),
    holders: (mint: string) => req<{ holders: Holder[] }>('GET', `/token/${m(mint)}/holders`),
    trades: (mint: string) => req<{ trades: Trade[] }>('GET', `/token/${m(mint)}/trades`),
    smartMoney: (mint: string) => req<SmartMoney>('GET', `/token/${m(mint)}/smart-money`),
    chat,
    faucet: () => req<FaucetResult>('POST', '/faucet'),
    swapBuild: (body: { mint: string; side: 'buy'; usd: number } | { mint: string; side: 'sell'; percent: number }) =>
      req<SwapBuild>('POST', '/swap/build', body),
    tradable: (mint: string) => req<{ tradable: boolean }>('GET', `/swap/tradable/${m(mint)}`),
    recordSwipe: (body: SwipeBody) => req<SwipeResult>('POST', '/swipes', body),
    /** `exes` (closed dates, newest first) is missing from older workers: read it as empty. */
    matches: (network: Network) => req<{ matches: MatchRow[]; exes?: ExRow[] }>('GET', `/matches${q({ network })}`),
    /**
     * Practice break-up: closes the paper position at the live price, credits the bankroll and hides the match
     * (the on-chain like stays).
     */
    unmatch: (mint: string, network: 'devnet') =>
      req<{ ok: true; creditedUsd?: number; cashUsd?: number }>('POST', `/matches/${m(mint)}/unmatch`, { network }),
    /**
     * Re-dates a broken-up Practice match whose on-chain like still exists, opening a new paper position.
     * 400 insufficient_bankroll / 404 not_liked / 503 verification_unavailable / 502 price_unavailable.
     */
    rematch: (mint: string, network: 'devnet', date: DateAmount) =>
      req<{ ok: true; match: MatchRow; position: PositionSummary | null; cashUsd: number }>(
        'POST',
        `/matches/${m(mint)}/rematch`,
        { network, ...date },
      ),
    /** Practice bankroll of the current run. */
    bankroll: () => req<Bankroll>('GET', '/me/bankroll'),
    /** Closes every open Practice date without credit and starts over with $1,000. */
    resetBankroll: () => req<Bankroll>('POST', '/me/bankroll/reset'),
    /** Practice "Another date": adds to the paper position. `requestId` is one per tap, reused on retries. */
    addPracticeDate: (mint: string, body: DateAmount & { requestId: string }) =>
      req<{ ok: true; match: MatchRow; position: PositionSummary | null; cashUsd: number; replayed: boolean }>(
        'POST',
        `/practice/positions/${m(mint)}/add`,
        body,
      ),
    picks: () => req<PicksResponse>('GET', '/picks'),
    trending: (network: Network) => req<{ rows: TrendingRow[] }>('GET', `/trending${q({ network })}`),
    walletPnl: () => req<WalletPnlRow[]>('GET', '/matches/wallet-pnl'),
    leaderboard: (network: Network, deck?: DeckId) =>
      req<{ rows: LeaderRow[] }>('GET', `/leaderboard${q({ network, deck })}`),
    /** A wallet's public dates (Hall of Flames sheet) on one network. */
    walletDates: (wallet: string, network: Network) =>
      req<WalletDatesResponse>('GET', `/wallets/${m(wallet)}/dates${q({ network })}`),
    registerPush: (token: string) => req<{ ok: boolean }>('POST', '/push/register', { token }),
    putSettings: (body: { spend?: SpendSettings; alertsEnabled?: boolean }) =>
      req<{ ok: boolean }>('PUT', '/settings', body),
  }
}

export type Api = ReturnType<typeof createApi>
