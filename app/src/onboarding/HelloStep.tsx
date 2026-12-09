import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { fonts, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

const t = copy.tutorial
const FLOAT = { duration: 1000, easing: Easing.inOut(Easing.ease) }

/** Step 1: the brand heart gently floating (still with reduced motion), the name, the pitch, and two ways on. */
export function HelloStep({ onNext, onSkip }: { onNext: () => void; onSkip: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)
  const reduced = useReducedMotion()
  const y = useSharedValue(0)

  useEffect(() => {
    if (reduced) return
    y.value = withRepeat(withSequence(withTiming(-14, FLOAT), withTiming(0, FLOAT)), -1)
    return () => cancelAnimation(y)
  }, [reduced, y])

  const float = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <Animated.View testID="hello-heart" style={[styles.tile, float]}>
          <Icon name="heart" size={56} color={colors.onBrand} weight="fill" />
        </Animated.View>
        <Text style={styles.brand}>{t.brand}</Text>
        <Text style={styles.body}>{t.helloBody}</Text>
      </View>
      <Button label={t.showMe} onPress={onNext} />
      <Pressable accessibilityRole="button" onPress={onSkip} hitSlop={8} style={styles.skip}>
        <Text style={styles.skipText}>{t.skip}</Text>
      </Pressable>
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1 },
    stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
    tile: {
      width: 112,
      height: 112,
      borderRadius: 32,
      backgroundColor: colors.brand,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    brand: { ...typography.display, fontSize: 42, lineHeight: 48 },
    body: { fontFamily: fonts.ui, color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
    skip: { alignItems: 'center', paddingVertical: 14 },
    skipText: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15 },
  })
