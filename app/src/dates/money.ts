/** Money, quantity and age formatting for the dating flow (ASCII minus, per the mockups). */

const NA = 'n/a'

const commas = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** "$1,038.40", "-$1.50". */
export function formatUsd(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NA
  const abs = Math.abs(Math.round(n * 100) / 100)
  const [int, dec] = abs.toFixed(2).split('.')
  return `${n < 0 && abs > 0 ? '-' : ''}$${commas(int)}.${dec}`
}

/** Tier amounts: whole dollars without cents ("$5", "$1,000"), otherwise cents ("$12.50"). */
export function formatTierUsd(n: number): string {
  if (!Number.isFinite(n)) return NA
  const r = Math.round(n * 100) / 100
  if (Number.isInteger(r)) return `${r < 0 ? '-' : ''}$${commas(String(Math.abs(r)))}`
  return formatUsd(r)
}

/** Whole dollars ("$738"), for the bankroll bar. */
export function formatWholeUsd(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NA
  return `${n < 0 ? '-' : ''}$${commas(String(Math.round(Math.abs(n))))}`
}

/** "+$0.21", "-$1.50", "$0.00". */
export function formatSignedUsd(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NA
  const r = Math.round(n * 100) / 100
  return `${r > 0 ? '+' : ''}${formatUsd(r)}`
}

/** "+4.2%", "-8.1%", "0.0%". */
export function formatSignedPct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NA
  const r = Math.round(n * 10) / 10
  return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r).toFixed(1)}%`
}

/** Entry / live prices: "$4,132" at four digits and up, otherwise significant digits ("$1.50", "$0.000123"). */
export function formatEntryPrice(p: number | null): string {
  if (p === null || !Number.isFinite(p) || p <= 0) return NA
  if (p >= 1000) return `$${commas(String(Math.round(p)))}`
  if (p >= 1) return `$${p.toFixed(2)}`
  const decimals = Math.min(12, 2 - Math.floor(Math.log10(p)))
  return `$${p.toFixed(decimals)}`
}

const trimZeros = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s)

/** Token quantities: three significant digits under 1, four decimals under 1,000, then two with commas. */
export function formatQty(q: number | null): string {
  if (q === null || !Number.isFinite(q) || q < 0) return NA
  if (q === 0) return '0'
  if (q >= 1000) {
    const [int, dec] = q.toFixed(2).split('.')
    return trimZeros(`${commas(int)}.${dec}`)
  }
  if (q >= 1) return trimZeros(q.toFixed(4))
  const decimals = Math.min(12, 2 - Math.floor(Math.log10(q)))
  return trimZeros(q.toFixed(decimals))
}

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`

/** "just now", "5 minutes ago", "1 hour ago", "2 days ago". */
export function longAge(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const mins = Math.max(0, Math.floor((now - t) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return ago(mins, 'minute')
  const hours = Math.floor(mins / 60)
  if (hours < 24) return ago(hours, 'hour')
  return ago(Math.floor(hours / 24), 'day')
}
