import type { Flag } from '@moonmatch/shared'
import { memo } from 'react'
import { Chip, type ChipTone } from '../components/Chip'
import type { IconName } from '../components/Icon'

function icon(flag: Flag): IconName {
  if (flag.id === 'bonding_curve') return 'hourglass'
  if (flag.tone === 'red') return 'flag'
  if (flag.tone === 'green') return 'shield-check'
  return 'info'
}

const tone: Record<Flag['tone'], ChipTone> = { red: 'red', green: 'green', info: 'neutral' }

/** A red / green / info flag as a Cherry chip (Phosphor Bold icon, no emoji). */
export const FlagChip = memo(function FlagChip({ flag }: { flag: Flag }) {
  return <Chip label={flag.label} tone={tone[flag.tone]} icon={icon(flag)} />
})
