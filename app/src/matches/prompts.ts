import type { TokenCard } from '@moonmatch/shared'
import type { Holder, SmartMoney } from '../api/client'
import { copy } from '../copy'
import { shortWallet } from '../deck/format'

export type PromptTone = 'red' | 'green' | 'crush' | 'neutral'
export interface Prompt {
  id: 'red' | 'green' | 'smart' | 'admirers'
  title: string
  body: string
  tone: PromptTone
}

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
  if (typeof gt === 'number' && Number.isFinite(gt) && !flags.some((f) => f.id === 'gt_score_high')) {
    greens.push(copy.prompts.gtScore(Math.round(gt)))
  }
  const top = (holders ?? []).slice(0, 3)
  return [
    {
      id: 'red',
      title: copy.prompts.redFlags,
      body: reds.length ? reds.join(' · ') : copy.prompts.noRedFlags,
      tone: 'red',
    },
    {
      id: 'green',
      title: copy.prompts.greenFlags,
      body: greens.length ? greens.join(' · ') : copy.prompts.noGreenFlags,
      tone: 'green',
    },
    { id: 'smart', title: copy.prompts.smartMoney, body: smartBody(smartMoney), tone: 'crush' },
    {
      id: 'admirers',
      title: copy.prompts.topAdmirersAre,
      body: top.length ? top.map((h) => `${shortWallet(h.address)} ${pct(h.pct)}`).join(' · ') : copy.prompts.notPublic,
      tone: 'neutral',
    },
  ]
}
