import type { DeckId } from '@moonmatch/shared'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, deckAccent, fontSizes, radii, spacing } from '../theme'

export const DECK_LABELS: Record<DeckId, string> = {
  fresh: 'Solana Fresh',
  ai: 'AI Tokens',
  rwa: 'Stocks & RWAs',
}
const ORDER: DeckId[] = ['fresh', 'ai', 'rwa']

export function PassportTabs({ value, onChange }: { value: DeckId; onChange: (d: DeckId) => void }) {
  return (
    <View style={styles.row}>
      {ORDER.map((id) => {
        const active = id === value
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.tab, active && { backgroundColor: deckAccent[id] + '26', borderColor: deckAccent[id] }]}
          >
            <Text style={[styles.label, active && { color: deckAccent[id] }]}>{DECK_LABELS[id]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.textDim, fontSize: fontSizes.sm, fontWeight: '700' },
})
