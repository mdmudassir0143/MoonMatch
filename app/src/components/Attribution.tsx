import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { StyleSheet, Text } from 'react-native'
import { colors } from '../theme'

export function Attribution() {
  return <Text style={styles.text}>{ATTRIBUTION_TEXT}</Text>
}

const styles = StyleSheet.create({ text: { color: colors.textDim, fontSize: 10, letterSpacing: 0.4, opacity: 0.8 } })
