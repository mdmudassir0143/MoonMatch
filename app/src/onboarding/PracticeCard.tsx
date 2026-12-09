import { Image } from 'expo-image'
import { useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { copy } from '../copy'
import { fonts, radii, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { SUCCESS_DISTANCE, swipeOutcome, type PracticeTarget, type SwipeOutcome } from './flow'

/** The hero (photo) share of the card, and the round image's share of the card width, as in the deck mockup. */
const HERO_SHARE = 0.69
const ROUND_SHARE = 0.62

interface Props {
  target: PracticeTarget
  name: string
  meta: string
  /** A bundled image (require) so it renders on the first frame. */
  image: number
  /** Theme token for the flat fill behind the logo. */
  fill: 'ethFill' | 'solFill'
  /** A release that counted ('success') or went the other way ('wrong'); a short drag just springs back. */
  onResult: (outcome: Exclude<SwipeOutcome, 'none'>) => void
}

/** Synthetic releases for the screen-reader actions (a drag is not possible there). */
const A11Y_RELEASE: Record<string, [number, number]> = {
  swipeLeft: [-(SUCCESS_DISTANCE + 1), 0],
  swipeRight: [SUCCESS_DISTANCE + 1, 0],
  swipeUp: [0, -(SUCCESS_DISTANCE + 1)],
}

/**
 * One practice card in the deck's visual language (token logo on a flat fill, name, one meta line) that the user
 * really drags. DATE / NOPE / CRUSH stamps fade in by direction like the deck. Only `target` counts: a success
 * flings the card away, anything else springs it back.
 */
export function PracticeCard({ target, name, meta, image, fill, onResult }: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)
  const { width: screen } = useWindowDimensions()
  const width = Math.min(Math.round(screen * 0.74), 300)
  const height = Math.round(width * 1.27)

  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const done = useSharedValue(false)
  // Reduced motion: the card jumps off instead of flying.
  const fling = { duration: useReducedMotion() ? 0 : 260 }

  /** Animates the release; runs on the UI thread (gesture) or the JS thread (accessibility action). */
  const settle = (outcome: SwipeOutcome, dx: number, dy: number) => {
    'worklet'
    if (outcome === 'success') {
      done.value = true
      const dist = Math.max(Math.hypot(dx, dy), 1)
      const k = (screen * 1.4) / dist
      tx.value = withTiming(dx * k, fling)
      ty.value = withTiming(dy * k, fling)
    } else {
      tx.value = withSpring(0, { damping: 14, stiffness: 160 })
      ty.value = withSpring(0, { damping: 14, stiffness: 160 })
    }
  }

  const pan = usePanGesture({
    onUpdate: (e) => {
      'worklet'
      if (done.value) return
      tx.value = e.translationX
      ty.value = e.translationY
    },
    onDeactivate: (e) => {
      'worklet'
      if (done.value) return
      const outcome = e.canceled ? 'none' : swipeOutcome(target, e.translationX, e.translationY)
      settle(outcome, e.translationX, e.translationY)
      if (outcome !== 'none') scheduleOnRN(onResult, outcome)
    },
  })

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    const release = A11Y_RELEASE[e.nativeEvent.actionName]
    if (!release || done.value) return
    const outcome = swipeOutcome(target, release[0], release[1])
    settle(outcome, release[0], release[1])
    if (outcome !== 'none') onResult(outcome)
  }

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { rotate: `${interpolate(tx.value, [-screen, 0, screen], [-14, 0, 14])}deg` },
    ],
  }))

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID="practice-card"
        accessible
        accessibilityLabel={`${name}, ${meta}`}
        accessibilityActions={[
          { name: 'swipeLeft', label: copy.tutorial.a11yPass },
          { name: 'swipeRight', label: copy.tutorial.a11yDate },
          { name: 'swipeUp', label: copy.tutorial.a11yCrush },
        ]}
        onAccessibilityAction={onAccessibilityAction}
        style={[styles.card, { width, height }, cardStyle]}
      >
        <Hero name={name} image={image} fill={fill} width={width} height={Math.round(height * HERO_SHARE)} />
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <Stamp kind="date" tx={tx} ty={ty} color={colors.up} />
        <Stamp kind="nope" tx={tx} ty={ty} color={colors.down} />
        <Stamp kind="crush" tx={tx} ty={ty} color={colors.crush} heroHeight={Math.round(height * HERO_SHARE)} />
      </Animated.View>
    </GestureDetector>
  )
}

/** The token logo, whole and centred on a flat surface 2 fill (no blurred copy behind it); offline it falls back to an initial. */
function Hero({
  name,
  image,
  fill,
  width,
  height,
}: {
  name: string
  image: number
  fill: 'ethFill' | 'solFill'
  width: number
  height: number
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)
  const [failed, setFailed] = useState(false)
  const size = Math.round(width * ROUND_SHARE)
  const round = { width: size, height: size, borderRadius: size / 2 }
  const logoSize = Math.round(size * 0.7)
  const logo = { width: logoSize, height: logoSize }
  return (
    <View style={[styles.hero, { height, backgroundColor: colors[fill] }]} pointerEvents="none">
      {failed ? (
        <View testID="practice-initial" style={[styles.initialCircle, round]}>
          <Text style={[styles.initial, { fontSize: Math.round(size * 0.4) }]}>{name.charAt(0)}</Text>
        </View>
      ) : (
        <Image
          testID="practice-photo"
          source={image}
          style={logo}
          contentFit="contain"
          accessible={false}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  )
}

function Stamp({
  kind,
  tx,
  ty,
  color,
  heroHeight = 0,
}: {
  kind: 'date' | 'nope' | 'crush'
  tx: SharedValue<number>
  ty: SharedValue<number>
  color: string
  heroHeight?: number
}) {
  const styles = useThemedStyles(makeStyles)
  const fade = useAnimatedStyle(() => {
    if (kind === 'date') return { opacity: interpolate(tx.value, [20, SUCCESS_DISTANCE], [0, 1], 'clamp') }
    if (kind === 'nope') return { opacity: interpolate(tx.value, [-SUCCESS_DISTANCE, -20], [1, 0], 'clamp') }
    return { opacity: interpolate(ty.value, [-SUCCESS_DISTANCE, -20], [1, 0], 'clamp') }
  })
  const place =
    kind === 'date'
      ? styles.stampDate
      : kind === 'nope'
        ? styles.stampNope
        : [styles.stampCrush, { top: heroHeight - 60 }]
  return (
    <Animated.View pointerEvents="none" style={[styles.stamp, { borderColor: color }, place, fade]}>
      <Text style={[styles.stampText, { color }]}>{copy.stamps[kind]}</Text>
    </Animated.View>
  )
}

const makeStyles = ({ colors, typography, mode }: Theme) =>
  StyleSheet.create({
    card: {
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      shadowColor: colors.shadow,
      shadowOpacity: mode === 'dark' ? 0.4 : 0.14,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 10 },
      elevation: 10,
    },
    hero: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surface2 },
    initialCircle: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    initial: { fontFamily: fonts.display, color: colors.text, includeFontPadding: false },
    body: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    name: { ...typography.display, fontSize: 26, lineHeight: 30 },
    meta: { fontFamily: fonts.ui, fontSize: 13, color: colors.muted, marginTop: 4 },
    stamp: { position: 'absolute', zIndex: 3, borderWidth: 3, borderRadius: 8, paddingHorizontal: 8 },
    stampDate: { top: 24, left: 16, transform: [{ rotate: '-14deg' }] },
    stampNope: { top: 24, right: 16, transform: [{ rotate: '14deg' }] },
    stampCrush: { alignSelf: 'center' },
    stampText: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: 1 },
  })
