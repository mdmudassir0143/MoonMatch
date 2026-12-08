import type { PropsWithChildren } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, radii } from '../theme'

/** On devnet: dims and disables the child and shows a small badge. On mainnet: renders the child untouched. */
export function MainnetOnly({ children }: PropsWithChildren) {
  const network = useStore((s) => s.network)
  if (network === 'mainnet') return <>{children}</>
  return (
    <View>
      <View pointerEvents="none" style={styles.disabled}>
        {children}
      </View>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>Mainnet only</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  disabled: { opacity: 0.35 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: { color: colors.textDim, fontSize: 9, fontWeight: '700' },
})
