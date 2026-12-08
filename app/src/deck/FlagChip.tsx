import type { Flag } from '@moonmatch/shared'
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { colors, fontSizes, radii, spacing } from '../theme'

function emoji(flag: Flag): string {
  if (flag.id === 'bonding_curve') return '⏳'
  if (flag.tone === 'red') return '🚩'
  if (flag.tone === 'green') return '✅'
  return 'ℹ️'
}

const tint = { red: colors.red, green: colors.green, info: colors.info } as const

export const FlagChip = memo(function FlagChip({ flag }: { flag: Flag }) {
  const c = tint[flag.tone]
  return (
    <View style={[styles.chip, { borderColor: c + '66', backgroundColor: c + '1A' }]}>
      <Text style={styles.emoji}>{emoji(flag)}</Text>
      <Text style={[styles.label, { color: c }]} numberOfLines={1}>
        {flag.label}
      </Text>
    </View>
  )
})

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  emoji: { fontSize: 20 },
  label: { fontSize: fontSizes.sm, fontWeight: '700', flexShrink: 1 },
})
