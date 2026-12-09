import type { PracticePosition, Tier } from '@moonmatch/shared'
import type { MatchEntry } from '../matches/matchesStore'

/** The profile's "Your position" block. */
export interface PositionView {
  valueUsd: number | null
  investedUsd: number
  pnlUsd: number | null
  pnlPct: number | null
  /** Tokens held; null when unknown (Real buys recorded before token amounts were stored). */
  qty: number | null
  entryPriceUsd: number | null
  tier: Tier | null
  /** When this date started (age line). */
  since: string
  paper: boolean
}

const live = (p: number | null | undefined): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0

function withPrice(investedUsd: number, qty: number, price: number | null) {
  if (!live(price)) return { valueUsd: null, pnlUsd: null, pnlPct: null }
  const valueUsd = Math.round(qty * price * 100) / 100
  const pnlUsd = Math.round((valueUsd - investedUsd) * 100) / 100
  return { valueUsd, pnlUsd, pnlPct: investedUsd > 0 ? (pnlUsd / investedUsd) * 100 : null }
}

/**
 * Practice: the bankroll's open position for the mint (server numbers at a live price) when known, else the
 * match row's open position at `priceUsd`. Null when the match has no open position ("No date yet").
 */
export function practicePosition(
  entry: MatchEntry,
  open: PracticePosition | undefined,
  priceUsd: number | null,
): PositionView | null {
  if (open && open.qty > 0) {
    const fallback = withPrice(open.investedUsd, open.qty, priceUsd)
    return {
      valueUsd: open.valueUsd ?? fallback.valueUsd,
      investedUsd: open.investedUsd,
      pnlUsd: open.pnlUsd ?? fallback.pnlUsd,
      pnlPct: open.pnlPct ?? fallback.pnlPct,
      qty: open.qty,
      entryPriceUsd: open.entryPriceUsd,
      tier: open.tier,
      since: open.openedAt,
      paper: true,
    }
  }
  const qty = entry.qty ?? 0
  const invested = entry.investedUsd ?? entry.usdAmount ?? 0
  if (!(qty > 0) || !(invested > 0)) return null
  return {
    ...withPrice(invested, qty, priceUsd ?? entry.currentPriceUsd),
    investedUsd: invested,
    qty,
    entryPriceUsd: entry.entryPriceUsd ?? invested / qty,
    tier: entry.tier ?? null,
    since: entry.swipedAt,
    paper: true,
  }
}

/**
 * Real: the Worker's position for the mint (chosen amounts and tokens received since the last full sell, scaled
 * by partial sells), valued at `priceUsd`. Null without one ("No date yet"). With unknown tokens only the invested
 * amount is shown: value, P&L, holding and entry stay null rather than guessed.
 */
export function realPosition(entry: MatchEntry, priceUsd: number | null): PositionView | null {
  const invested = entry.investedUsd ?? null
  if (invested === null || !(invested > 0)) return null
  const qty = entry.qty !== null && entry.qty !== undefined && entry.qty > 0 ? entry.qty : null
  return {
    ...(qty === null
      ? { valueUsd: null, pnlUsd: null, pnlPct: null }
      : withPrice(invested, qty, priceUsd ?? entry.currentPriceUsd)),
    investedUsd: invested,
    qty,
    entryPriceUsd: qty === null ? null : invested / qty,
    tier: entry.tier ?? null,
    since: entry.swipedAt,
    paper: false,
  }
}
