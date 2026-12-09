import type { Network } from '@moonmatch/shared'
import { StyleSheet, Text, View } from 'react-native'
import { copy } from '../copy'
import { useSwipeProgress } from '../deck/swipeProgress'
import { fonts, radii, spacing, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { Button } from './Button'
import { Icon } from './Icon'
import { requestNetwork } from './NetworkToggle'

/**
 * Shown instead of every action on a profile / chat opened for the other mode's match (e.g. a Real
 * Ghosted alert while in Practice). Switching goes through `requestNetwork`, so the one-time Real
 * acknowledgement still applies.
 */
export function CrossModeBanner({ network }: { network: Network }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const mode = network === 'devnet' ? copy.practice : copy.real
  const swipeInFlight = useSwipeProgress((s) => s.mint !== null)
  return (
    <View testID="cross-mode-banner" style={styles.wrap}>
      <View style={styles.row}>
        <Icon name="warning-circle" size={18} color={colors.warn} />
        <Text style={styles.text}>{copy.crossMode.banner(mode)}</Text>
      </View>
      <Button
        label={copy.crossMode.switchTo(mode)}
        variant="secondary"
        disabled={swipeInFlight}
        onPress={() => void requestNetwork(network)}
      />
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: {
      gap: 10,
      padding: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      backgroundColor: colors.ink,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    text: { flex: 1, fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 14 },
  })
