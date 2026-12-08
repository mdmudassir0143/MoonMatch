import type { Network } from '@moonmatch/shared'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, fonts } from '../theme'
import { confirm } from './Dialog'

const OPTIONS: { id: Network; label: string }[] = [
  { id: 'devnet', label: 'Practice · devnet' },
  { id: 'mainnet', label: 'Real · mainnet' },
]

export const REAL_MODE_WARNING =
  'Real mode uses your real SOL. Every right swipe buys the token with SOL from your wallet. You confirm each buy before it happens.'

export const REAL_MODE_DIALOG = {
  title: 'Switch to Real mode?',
  message: REAL_MODE_WARNING,
  confirmLabel: 'Use real SOL',
  cancelLabel: 'Cancel',
  tone: 'default',
  icon: 'wallet',
} as const

/**
 * Switches network; every switch from Practice to Real asks for confirmation in the Moonmatch dialog. Back to
 * Practice is immediate. Resolves once the choice is made (true when the network changed).
 */
export async function requestNetwork(next: Network): Promise<boolean> {
  if (next === useStore.getState().network) return false
  if (next === 'mainnet' && !(await confirm(REAL_MODE_DIALOG))) return false
  useStore.getState().setNetwork(next)
  return true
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
            onPress={() => void requestNetwork(o.id)}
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
