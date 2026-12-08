import type { Network } from '@moonmatch/shared'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, fontSizes, radii, spacing } from '../theme'

const OPTIONS: { id: Network; label: string }[] = [
  { id: 'devnet', label: 'Devnet' },
  { id: 'mainnet', label: 'Mainnet' },
]

export const REAL_MODE_WARNING = 'Real mode spends real SOL. Every buy asks you to confirm first.'

/** Switches network; the first switch to mainnet asks for a one-time acknowledgement (persisted). */
export function requestNetwork(next: Network) {
  const { network, realAcknowledged, setNetwork, acknowledgeReal } = useStore.getState()
  if (next === network) return
  if (next === 'mainnet' && !realAcknowledged) {
    Alert.alert('Switch to Real mode?', REAL_MODE_WARNING, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        onPress: () => {
          acknowledgeReal()
          setNetwork('mainnet')
        },
      },
    ])
    return
  }
  setNetwork(next)
}

export function NetworkToggle() {
  const network = useStore((s) => s.network)
  return (
    <View style={styles.row}>
      {OPTIONS.map((o) => {
        const active = o.id === network
        return (
          <Pressable key={o.id} onPress={() => requestNetwork(o.id)} style={[styles.pill, active && styles.active]}>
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
