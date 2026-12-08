import type { Network } from '@moonmatch/shared'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, fonts } from '../theme'

const OPTIONS: { id: Network; label: string }[] = [
  { id: 'devnet', label: 'Practice · devnet' },
  { id: 'mainnet', label: 'Real · mainnet' },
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

/** Practice / Real pills; `disabled` while a swipe is being made official. */
export function NetworkToggle({ disabled = false }: { disabled?: boolean }) {
  const network = useStore((s) => s.network)
  return (
    <View style={styles.row}>
      {OPTIONS.map((o) => {
        const active = o.id === network
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => requestNetwork(o.id)}
            style={[styles.pill, active && styles.active, disabled && styles.locked]}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface2,
  },
  active: { backgroundColor: colors.text },
  locked: { opacity: 0.45 },
  label: { color: colors.muted, fontFamily: fonts.uiSemiBold, fontSize: 14 },
  labelActive: { color: colors.ink },
})
