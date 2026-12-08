import type { Flag, FlagId, TokenCard } from '@moonmatch/shared'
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

const rankOf = (rank: FlagId[]) => (f: Flag) => {
  const i = rank.indexOf(f.id)
  return i === -1 ? rank.length : i
}

/** The flags page order: red flags (most dangerous first), then green (most reassuring first), then info. */
export function orderedFlags(card: Pick<TokenCard, 'flags'>): Flag[] {
  const byTone = (tone: Flag['tone'], rank: FlagId[]) => {
    const score = rankOf(rank)
    return card.flags.filter((f) => f.tone === tone).sort((a, b) => score(a) - score(b))
  }
  return [...byTone('red', RED_RANK), ...byTone('green', GREEN_RANK), ...byTone('info', [])]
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

/** The card's meta line before the 24h change: "11 mo old · $2.4M liquidity" ("age n/a", "liquidity n/a"). */
export function metaLead(card: Pick<TokenCard, 'poolCreatedAt' | 'liquidityUsd'>, now = Date.now()): string {
  const age = compactAge(card.poolCreatedAt, now)
  const liq = card.liquidityUsd === null || !Number.isFinite(card.liquidityUsd) ? null : card.liquidityUsd
  return `${age === null ? 'age n/a' : `${age} old`} · ${liq === null ? 'liquidity n/a' : `${formatCompact(liq, '$')} liquidity`}`
}

/** True when the card carries a red "top 10 wallets own too much" flag. */
export const top10IsRed = (card: Pick<TokenCard, 'flags'>) =>
  card.flags.some((f) => f.id === 'top10_concentration' && f.tone === 'red')
