import { relationshipStatus } from '../copy'
import type { ChartPoint } from '../api/client'
import { formatSincePct } from '../deck/format'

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
 * The Messages-row status line, short enough for one line on a 360dp phone:
 * "Still dating · +8.2%", "Situationship · \u22120.2%", "Ghosted you · \u221241.0%".
 */
export function statusLine(changePct: number | null): string {
  const status = relationshipStatus(changePct)
  if (status === null || changePct === null) return 'Change since you matched n/a'
  return `${status === 'Ghosted' ? 'Ghosted you' : status} · ${formatSincePct(changePct)}`
}
