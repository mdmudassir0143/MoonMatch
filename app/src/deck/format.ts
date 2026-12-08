const NA = 'n/a'

export function formatCompact(n: number | null, prefix = ''): string {
  if (n === null || !Number.isFinite(n)) return NA
  const abs = Math.abs(n)
  const trim = (v: number) => String(Math.round(v * 10) / 10)
  if (abs >= 1e9) return `${prefix}${trim(n / 1e9)}B`
  if (abs >= 1e6) return `${prefix}${trim(n / 1e6)}M`
  if (abs >= 1e3) return `${prefix}${trim(n / 1e3)}K`
  return `${prefix}${Math.round(n)}`
}

export function formatPrice(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return NA
  if (p >= 1) return `$${p.toFixed(2)}`
  if (p <= 0) return '$0'
  const decimals = Math.min(12, 2 - Math.floor(Math.log10(p)))
  return `$${p.toFixed(decimals)}`
}

export function formatPct(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return NA
  return `${p > 0 ? '+' : ''}${p.toFixed(2)}%`
}

export function relativeAge(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const mins = Math.max(0, Math.floor((now - t) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 48) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

/** `Ab12…9xYz` */
export const shortWallet = (a: string) => (a.length > 9 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a)

/** U+2212, the typographic minus (never an en dash). */
const MINUS = '\u2212'

/**
 * A "since you matched" (or 24h) move: one decimal, `+` for gains, U+2212 for losses, `n/a` when unknown
 * ("+8.2%", "\u22120.2%", "0.0%"). `unsigned` drops the sign for lines where a trend icon shows direction.
 */
export function formatSincePct(p: number | null, opts: { unsigned?: boolean } = {}): string {
  if (p === null || !Number.isFinite(p)) return NA
  const v = Math.round(p * 10) / 10
  const abs = `${Math.abs(v).toFixed(1)}%`
  if (opts.unsigned || v === 0) return abs
  return `${v > 0 ? '+' : MINUS}${abs}`
}

/** A whole count with thousands separators ("41,203"); `n/a` when unknown. */
export function formatCount(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NA
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
