import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { Image, Linking, Pressable, StyleSheet, Text } from 'react-native'
import { colors } from '../theme'

// Official CoinGecko lockup (white wordmark, for dark backgrounds) from the CoinGecko Brand Kit:
// https://brand.coingecko.com/resources/brand-kit — resized only, never altered.
const LOGO = require('../../assets/images/coingecko-logo.png')
const LOGO_HEIGHT = 12
const LOGO_ASPECT = 330 / 72
export const ATTRIBUTION_URL = 'https://www.coingecko.com/en/api?utm_source=moonmatch&utm_medium=referral'

export function Attribution() {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${ATTRIBUTION_TEXT} (CoinGecko)`}
      hitSlop={6}
      onPress={() => {
        Linking.openURL(ATTRIBUTION_URL).catch(() => {})
      }}
      style={styles.row}
    >
      <Text style={styles.text}>{ATTRIBUTION_TEXT}</Text>
      <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  text: { color: colors.textDim, fontSize: 10, letterSpacing: 0.4, opacity: 0.8 },
  logo: { height: LOGO_HEIGHT, width: LOGO_HEIGHT * LOGO_ASPECT, opacity: 0.9 },
})
