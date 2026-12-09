import type { DeckId } from '@moonmatch/shared'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, type IconName } from '../components/Icon'
import { Segmented } from '../components/Segmented'
import { copy } from '../copy'
import { type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

export const DECK_LABELS: Record<DeckId, string> = { fresh: 'Fresh', ai: 'AI', rwa: 'RWAs', pq: 'PQ' }
/** Deck icons (empty states); the tabs themselves are text only. */
export const DECK_ICONS: Record<DeckId, IconName> = { fresh: 'sparkle', ai: 'robot', rwa: 'bank', pq: 'atom' }
/** Passport order: Fresh, PQ (post-quantum), AI, RWAs. */
export const DECK_ORDER: DeckId[] = ['fresh', 'pq', 'ai', 'rwa']

/** Copy when a deck has nothing left; PQ is a small single-page deck with its own message. */
export const deckEmptyCopy = (deck: DeckId): string => (deck === 'pq' ? copy.deckEmpty.pq : copy.deckEmpty.default)

/** Passport tabs: plain text pills (Fresh / PQ / AI / RWAs) plus the Dealbreakers (filters) button. */
export function PassportTabs({
  value,
  onChange,
  onFilters,
}: {
  value: DeckId
  onChange: (d: DeckId) => void
  onFilters?: () => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.row}>
      {/* The pills scroll on narrow phones (4 decks on 360dp) while the filters button stays pinned. */}
      <View style={styles.tabs}>
        <Segmented
          options={DECK_ORDER.map((id) => ({ id, label: DECK_LABELS[id] }))}
          value={value}
          onChange={onChange}
        />
      </View>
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

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    tabs: { flex: 1, minWidth: 0 },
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
