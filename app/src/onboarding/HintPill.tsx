import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { Icon } from '../components/Icon'
import { fonts, radii, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

export type HintKind = 'idle' | 'ok' | 'wrong'

/**
 * Floating hint under the practice card. Idle: plain text on a surface pill. Ok: brand fill, filled check, a
 * small pop. Wrong: amber tint, back arrow, a shake (`pulse` replays it on every wrong release).
 */
export function HintPill({ kind, text, pulse }: { kind: HintKind; text: string; pulse: number }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)
  const scale = useSharedValue(1)
  const shift = useSharedValue(0)
  const reduced = useReducedMotion()

  useEffect(() => {
    // Reduced motion: the colour and icon change alone carry the result.
    if (reduced) return
    if (kind === 'ok') {
      scale.value = withSequence(
        withTiming(0.85, { duration: 0 }),
        withTiming(1.06, { duration: 240 }),
        withTiming(1, { duration: 110 }),
      )
    } else if (kind === 'wrong') {
      shift.value = withSequence(
        withTiming(-6, { duration: 60 }),
        withTiming(6, { duration: 100 }),
        withTiming(-6, { duration: 100 }),
        withTiming(0, { duration: 60 }),
      )
    }
  }, [kind, pulse, reduced, scale, shift])

  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }, { scale: scale.value }] }))
  const fg = kind === 'ok' ? colors.onBrand : kind === 'wrong' ? colors.warn : colors.text

  return (
    <Animated.View
      testID="hint-pill"
      accessibilityLiveRegion="polite"
      style={[styles.pill, kind === 'ok' && styles.ok, kind === 'wrong' && styles.wrong, motion]}
    >
      {kind === 'wrong' ? <View style={styles.warnTint} pointerEvents="none" /> : null}
      {kind === 'ok' ? <Icon testID="hint-icon-ok" name="check-circle" size={18} color={fg} weight="fill" /> : null}
      {kind === 'wrong' ? <Icon testID="hint-icon-wrong" name="arrow-u-up-left" size={17} color={fg} /> : null}
      <Text style={[styles.text, { color: fg }]}>{text}</Text>
    </Animated.View>
  )
}

const makeStyles = ({ colors, mode }: Theme) =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      shadowColor: colors.shadow,
      shadowOpacity: mode === 'dark' ? 0.35 : 0.12,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    ok: { backgroundColor: colors.brand, borderColor: colors.brand },
    wrong: { borderColor: colors.warn },
    // The amber tint is see-through: laid over the surface fill so it reads the same on any background.
    warnTint: { ...(StyleSheet.absoluteFill as object), borderRadius: radii.pill, backgroundColor: colors.warnTint },
    text: { fontFamily: fonts.uiBold, fontSize: 15 },
  })
