import type { Network } from '@moonmatch/shared'
import type { PropsWithChildren } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useStore } from '../state/store'
import { colors, fonts } from '../theme'
import { Icon } from './Icon'

/** On devnet: dims and disables the child and shows a small badge. On mainnet: renders the child untouched. */
export function MainnetOnly({ children, network: override }: PropsWithChildren<{ network?: Network }>) {
  const stored = useStore((s) => s.network)
  const network = override ?? stored
  if (network === 'mainnet') return <>{children}</>
  return (
    <View>
      <View pointerEvents="none" style={styles.disabled}>
        {children}
      </View>
      <View style={styles.badge}>
        <Icon name="lock-simple" size={11} color={colors.muted} />
        <Text style={styles.badgeText}>Mainnet only</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  disabled: { opacity: 0.35 },
  badge: {
    position: 'absolute',
    top: -8,
    right: -4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surface2,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { color: colors.muted, fontFamily: fonts.uiBold, fontSize: 10, letterSpacing: 0.2 },
})
