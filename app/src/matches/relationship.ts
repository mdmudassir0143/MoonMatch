import { relationshipStatus } from '../copy'
import type { ChartPoint } from '../api/client'

/** % change from the match (entry) price to `current`; null when either is unknown. */
export function changeSinceMatch(entryPriceUsd: number | null, current: number | null): number | null {
  if (entryPriceUsd === null || current === null) return null
  if (!Number.isFinite(entryPriceUsd) || !Number.isFinite(current) || entryPriceUsd <= 0) return null
  return (current / entryPriceUsd - 1) * 100
}

/**
 * X of the match time `tSec` (unix seconds) on a chart drawn with evenly spaced candles over `width`,
 * or null when the match is outside the chart window.
 */
export function markerX(points: ChartPoint[], tSec: number, width: number): number | null {
  if (points.length < 2 || !Number.isFinite(tSec)) return null
  const first = points[0].t
  const last = points[points.length - 1].t
  if (tSec < first || tSec > last) return null
  const step = width / (points.length - 1)
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i].t
    const b = points[i + 1].t
    if (tSec >= a && tSec <= b) return (i + (b === a ? 0 : (tSec - a) / (b - a))) * step
  }
  return null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Dec 6" in local time; "n/a" for an unparseable date. */
export function formatMatchDate(iso: string): string {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return 'n/a'
  const d = new Date(t)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

/**
 * The Messages-row status line: "Still dating · up 8% since you matched",
 * "Situationship · down 14% since you matched", "Ghosted you · −41%".
 */
export function statusLine(changePct: number | null): string {
  const status = relationshipStatus(changePct)
  if (status === null || changePct === null) return 'Change since you matched n/a'
  const abs = Math.round(Math.abs(changePct))
  if (status === 'Ghosted') return `Ghosted you · −${abs}%`
  return `${status} · ${changePct >= 0 ? 'up' : 'down'} ${abs}% since you matched`
}
