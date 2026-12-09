import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { Image, Linking, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, type Theme } from '../theme'
import { useThemedStyles } from '../useTheme'

// The gecko mark, cropped (no other change) from the official CoinGecko lockup in assets/images/coingecko-logo.png,
// taken from the CoinGecko Brand Kit: https://brand.coingecko.com/resources/brand-kit
const MARK = require('../../assets/images/coingecko-mark.png')
const MARK_SIZE = 16
export const ATTRIBUTION_URL = 'https://www.coingecko.com/en/api?utm_source=moonmatch&utm_medium=referral'

/** "Data by [gecko] CoinGecko", tappable, opens the CoinGecko API page. `compact` = one small line (under the deck). */
export function Attribution({
  align = 'center',
  compact,
  style,
}: {
  align?: 'center' | 'start'
  compact?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={ATTRIBUTION_TEXT}
      hitSlop={8}
      onPress={() => {
        Linking.openURL(ATTRIBUTION_URL).catch(() => {})
      }}
      style={[styles.row, compact && styles.compactRow, align === 'start' && styles.start, style]}
    >
      <Text style={[styles.by, compact && styles.compactText]}>Data by</Text>
      <Image
        testID="coingecko-logo"
        source={MARK}
        style={compact ? styles.compactMark : styles.mark}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      <Text style={[styles.name, compact && styles.compactText]}>CoinGecko</Text>
    </Pressable>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
    start: { justifyContent: 'flex-start' },
    by: { color: colors.muted, fontFamily: fonts.ui, fontSize: 13 },
    mark: { width: MARK_SIZE, height: MARK_SIZE },
    name: { color: colors.text, fontFamily: fonts.uiBold, fontSize: 13 },
    compactRow: { gap: 4, paddingTop: 2, paddingBottom: 6 },
    compactText: { fontSize: 11 },
    compactMark: { width: 12, height: 12 },
  })
