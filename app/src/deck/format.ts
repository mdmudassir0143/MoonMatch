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
