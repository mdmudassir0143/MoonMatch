import type { FlagId, TokenCard } from '@moonmatch/shared'
import { formatCompact } from './format'

/** Most reassuring first. */
const GREEN_RANK: FlagId[] = ['gt_score_high', 'no_mint_authority', 'healthy_spread']
/** Most dangerous first. */
const RED_RANK: FlagId[] = [
  'honeypot',
  'freeze_authority',
  'mint_authority',
  'top10_concentration',
  'dev_holding',
  'low_liquidity',
]

export type CardChip = { kind: 'green' | 'red' | 'liquidity'; label: string }

function pick(card: TokenCard, tone: 'green' | 'red', rank: FlagId[]) {
  const flags = card.flags.filter((f) => f.tone === tone)
  if (flags.length === 0) return null
  const score = (id: FlagId) => {
    const i = rank.indexOf(id)
    return i === -1 ? rank.length : i
  }
  return flags.reduce((best, f) => (score(f.id) < score(best.id) ? f : best))
}

/** The card's (max 3) chips: best green flag, worst red flag, liquidity. */
export function pickChips(card: TokenCard): CardChip[] {
  const chips: CardChip[] = []
  const green = pick(card, 'green', GREEN_RANK)
  const red = pick(card, 'red', RED_RANK)
  if (green) chips.push({ kind: 'green', label: green.label })
  if (red) chips.push({ kind: 'red', label: red.label })
  chips.push({ kind: 'liquidity', label: formatCompact(card.liquidityUsd, '$') })
  return chips
}

export const VERIFIED_MIN_GT_SCORE = 70

/** Verified seal: no red-tone flags and a GeckoTerminal score of 70 or more. */
export const isVerified = (card: TokenCard) =>
  !card.flags.some((f) => f.tone === 'red') && card.gtScore !== null && card.gtScore >= VERIFIED_MIN_GT_SCORE

/** "30m", "3h", "7d", "11 mo", "2 yr"; null when unknown. */
export function compactAge(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const mins = Math.max(0, Math.floor((now - t) / 60_000))
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d`
  if (days < 365) return `${Math.floor(days / 30)} mo`
  return `${Math.floor(days / 365)} yr`
}

/** "{age} · {holders} admirers" (the 24h change follows with a trend icon). */
export const bioLine = (card: TokenCard, now = Date.now()) =>
  `${compactAge(card.poolCreatedAt, now) ?? 'n/a'} · ${formatCompact(card.holders)} admirers`
