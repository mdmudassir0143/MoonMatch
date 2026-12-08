import type { DeckId } from '@moonmatch/shared'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, type IconName } from '../components/Icon'
import { Segmented } from '../components/Segmented'
import { copy } from '../copy'
import { colors } from '../theme'

export const DECK_LABELS: Record<DeckId, string> = { fresh: 'Fresh', ai: 'AI', rwa: 'RWAs', pq: 'PQ' }
const ICONS: Record<DeckId, IconName> = { fresh: 'sparkle', ai: 'robot', rwa: 'bank', pq: 'shield-check' }
const ORDER: DeckId[] = ['fresh', 'ai', 'rwa']

/** Passport tabs (Fresh / AI / RWAs) plus the Dealbreakers (filters) button. */
export function PassportTabs({
  value,
  onChange,
  onFilters,
}: {
  value: DeckId
  onChange: (d: DeckId) => void
  onFilters?: () => void
}) {
  return (
    <View style={styles.row}>
      <Segmented
        options={ORDER.map((id) => ({ id, label: DECK_LABELS[id], icon: ICONS[id] }))}
        value={value}
        onChange={onChange}
      />
      {onFilters ? (
        <Pressable
          onPress={onFilters}
          accessibilityRole="button"
          accessibilityLabel={copy.dealbreakers}
          hitSlop={6}
          style={styles.filters}
        >
          <Icon name="sliders-horizontal" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filters: {
    minHeight: 36,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
