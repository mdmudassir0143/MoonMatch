import type { Network } from '@moonmatch/shared'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, fontSizes, radii, spacing } from '../theme'

const OPTIONS: { id: Network; label: string }[] = [
  { id: 'devnet', label: 'Devnet' },
  { id: 'mainnet', label: 'Mainnet' },
]

export function NetworkToggle() {
  const network = useStore((s) => s.network)
  const setNetwork = useStore((s) => s.setNetwork)
  return (
    <View style={styles.row}>
      {OPTIONS.map((o) => {
        const active = o.id === network
        return (
          <Pressable key={o.id} onPress={() => setNetwork(o.id)} style={[styles.pill, active && styles.active]}>
            <Text style={[styles.label, active && styles.labelActive]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.pill, padding: 3 },
  pill: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radii.pill },
  active: { backgroundColor: colors.primary },
  label: { color: colors.textDim, fontSize: fontSizes.sm },
  labelActive: { color: colors.primaryText, fontWeight: '600' },
})
