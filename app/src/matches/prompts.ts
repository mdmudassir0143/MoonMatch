import type { TokenCard } from '@moonmatch/shared'
import type { Holder, SmartMoney } from '../api/client'
import { copy } from '../copy'
import { shortWallet } from '../deck/format'

export type PromptTone = 'red' | 'green' | 'crush' | 'neutral'

/** Red / green flag card: one row per label; the GT score (green only) is a whole-number header pill. */
export interface FlagsDetail {
  kind: 'flags'
  items: string[]
  gtScore: number | null
}
/** Smart money card: verdict pill, one explanation line and in/out dots when the counts are small and known. */
export interface SmartDetail {
  kind: 'smart'
  verdict: SmartMoney['verdict']
  pill: string
  line: string
  dots: { in: number; total: number } | null
}
export interface AdmirerRow {
  rank: number
  address: string
  short: string
  pctText: string
  /** Bar length, 0..1, relative to the biggest admirer shown. */
  share: number
  label: string | null
}
export interface AdmirersDetail {
  kind: 'admirers'
  rows: AdmirerRow[]
}

export interface Prompt {
  id: 'red' | 'green' | 'smart' | 'admirers'
  title: string
  /** One-line summary (screen readers, share text). */
  body: string
  tone: PromptTone
  /** Structured data the profile cards render. */
  detail: FlagsDetail | SmartDetail | AdmirersDetail
}

/** Most admirers listed (the card shows 5, "Show all" the rest). */
export const MAX_ADMIRERS = 10
/** Dots are drawn only for this many traders or fewer. */
const MAX_DOTS = 5

const pct = (p: number | null) => (p === null || !Number.isFinite(p) ? 'n/a' : `${p.toFixed(1)}%`)

function smartBody(s: SmartMoney | null): string {
  switch (s?.verdict) {
    case 'in':
      return copy.prompts.keeper(s.label)
    case 'exited':
      return copy.prompts.oldNews(s.label)
    case 'split':
      return copy.prompts.complicated(s.label)
    default:
      return copy.prompts.notSure
  }
}

function smartDetail(s: SmartMoney | null): SmartDetail {
  const verdict = s?.verdict ?? 'unknown'
  const counts = s !== null && s.provenTotal > 0 && s.provenIn >= 0 && s.provenIn <= s.provenTotal
  return {
    kind: 'smart',
    verdict,
    pill: copy.prompts.verdict[verdict],
    line: counts ? copy.prompts.stillHolding(s.provenIn, s.provenTotal) : (s?.label ?? copy.prompts.notSure),
    dots: counts && s.provenTotal <= MAX_DOTS ? { in: s.provenIn, total: s.provenTotal } : null,
  }
}

function admirerRows(holders: Holder[] | null): AdmirerRow[] {
  const list = (holders ?? []).slice(0, MAX_ADMIRERS)
  const max = Math.max(0, ...list.map((h) => (h.pct !== null && Number.isFinite(h.pct) ? h.pct : 0)))
  return list.map((h, i) => {
    const p = h.pct !== null && Number.isFinite(h.pct) ? h.pct : null
    return {
      rank: i + 1,
      address: h.address,
      short: shortWallet(h.address),
      pctText: pct(h.pct),
      share: p === null || max <= 0 ? 0 : Math.max(0, Math.min(1, p / max)),
      label: h.label,
    }
  })
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** The profile's "prompts", written first-person from data the app already has. Pure and null-safe. */
export function buildPrompts(
  card: Pick<TokenCard, 'flags' | 'gtScore'> | null,
  smartMoney: SmartMoney | null,
  holders: Holder[] | null,
): Prompt[] {
  const flags = card?.flags ?? []
  const reds = flags.filter((f) => f.tone === 'red').map((f) => f.label)
  const greens = flags.filter((f) => f.tone === 'green').map((f) => f.label)
  const gt = card?.gtScore
  if (isNum(gt) && !flags.some((f) => f.id === 'gt_score_high')) {
    greens.push(copy.prompts.gtScore(Math.round(gt)))
  }
  // Cards: the GT score is a header pill, so its flag leaves the rows (kept when there is no number to show).
  const gtPill = isNum(gt) ? Math.round(gt) : null
  const greenItems = flags
    .filter((f) => f.tone === 'green' && !(gtPill !== null && f.id === 'gt_score_high'))
    .map((f) => f.label)
  const top = (holders ?? []).slice(0, 3)
  return [
    {
      id: 'red',
      title: copy.prompts.redFlags,
      body: reds.length ? reds.join(' · ') : copy.prompts.noRedFlags,
      tone: 'red',
      detail: { kind: 'flags', items: reds, gtScore: null },
    },
    {
      id: 'green',
      title: copy.prompts.greenFlags,
      body: greens.length ? greens.join(' · ') : copy.prompts.noGreenFlags,
      tone: 'green',
      detail: { kind: 'flags', items: greenItems, gtScore: gtPill },
    },
    {
      id: 'smart',
      title: copy.prompts.smartMoney,
      body: smartBody(smartMoney),
      tone: 'crush',
      detail: smartDetail(smartMoney),
    },
    {
      id: 'admirers',
      title: copy.prompts.topAdmirersAre,
      body: top.length ? top.map((h) => `${shortWallet(h.address)} ${pct(h.pct)}`).join(' · ') : copy.prompts.notPublic,
      tone: 'neutral',
      detail: { kind: 'admirers', rows: admirerRows(holders) },
    },
  ]
}
