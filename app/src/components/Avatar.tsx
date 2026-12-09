import { Image } from 'expo-image'
import { useState } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, type Theme } from '../theme'
import { useThemedStyles } from '../useTheme'

interface Props {
  /** Token symbol / wallet; its first character is the fallback initial. */
  name: string
  uri?: string | null
  size?: number
  /** Brand-coloured ring (matched / highlighted). */
  ring?: boolean
  /** Replaces the initial, e.g. "+3" or "ME". */
  label?: string
  style?: StyleProp<ViewStyle>
}

/** Round avatar: image when available (and loadable), otherwise the initial on surface-2. */
export function Avatar({ name, uri, size = 48, ring, label, style }: Props) {
  const styles = useThemedStyles(makeStyles)

  const [failedUri, setFailedUri] = useState<string | null>(null)
  const showImage = !!uri && uri !== failedUri
  const text = label ?? (name.trim().charAt(0).toUpperCase() || '?')
  const border = Math.max(2, Math.round(size / 24))
  return (
    <View
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2, borderWidth: border },
        ring && styles.ring,
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri }}
          style={{ width: size - border * 2, height: size - border * 2, borderRadius: size / 2 }}
          contentFit="cover"
          accessibilityLabel={name}
          onError={() => setFailedUri(uri ?? null)}
        />
      ) : (
        <Text style={[styles.initial, { fontSize: Math.round(size * (text.length > 1 ? 0.32 : 0.4)) }]}>{text}</Text>
      )}
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    base: {
      backgroundColor: colors.surface2,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    ring: { borderColor: colors.brand },
    initial: { color: colors.text, fontFamily: fonts.display, includeFontPadding: false },
  })
