import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import * as Haptics from 'expo-haptics'
import { memo, useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { ChartPoint } from '../api/client'
import { Attribution } from '../components/Attribution'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { fonts, spacing, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { createCommitGuard, type CommitGuard } from './commitGuard'
import { PendingOverlay } from './PendingOverlay'
import { TokenCard } from './TokenCard'

export type SwipeDir = 'left' | 'right' | 'up'
export type SwipeOutcome = 'advance' | 'return'

const THRESH = 120
const MAX_VISIBLE = 3
const NEED_MORE_AT = 3
const SCALE = [1, 0.95, 0.9]
/** Where a Like / Crush card holds (tilted, on screen) while its transaction is in flight. */
const HOLD = { right: { x: 18, tilt: 6 }, up: { y: -28, tilt: -3 } } as const

interface Props {
  cards: TokenCardData[]
  charts?: Record<string, ChartPoint[]>
  onSwipe: (card: TokenCardData, dir: SwipeDir) => Promise<SwipeOutcome>
  /** Tap on the card's name / meta line → token profile. */
  onTap: (card: TokenCardData) => void
  onNeedMore: () => void
  /** Rewind button (same as shake): bring back the last passed card. */
  onRewind?: () => void
  /** Mints already matched on this network (marked on the card). */
  matched?: Record<string, unknown>
  /** Fired when a swipe commits (start of the fling) and when its onSwipe settles. */
  onCommitStart?: () => void
  onCommitEnd?: () => void
}

interface CardHandle {
  fling: (dir: SwipeDir) => void
}

interface StackCardProps {
  card: TokenCardData
  chart: ChartPoint[]
  position: number
  matched: boolean
  progress: SharedValue<number>
  commit: (card: TokenCardData, dir: SwipeDir) => Promise<SwipeOutcome>
  guard: CommitGuard
  onCommitStart: () => void
  onCommitEnd: () => void
  onTap: (card: TokenCardData) => void
  ref?: Ref<CardHandle>
}

const StackCard = memo(function StackCard({
  card,
  chart,
  position,
  matched,
  progress,
  commit,
  guard,
  onCommitStart,
  onCommitEnd,
  onTap,
  ref,
}: StackCardProps) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const { width } = useWindowDimensions()
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  /** Extra tilt while a Like / Crush holds on screen. */
  const tilt = useSharedValue(0)
  /** 0 = free, 1 = holding a Like, 2 = holding a Crush (keeps that stamp shown). */
  const held = useSharedValue(0)
  // Set the moment a swipe commits (before the fling) so exactly one onSwipe fires per card per commit.
  const committed = useSharedValue(false)
  const active = position === 0

  // JS-thread guard (single source of truth); the shared value above is only the animation fast path.
  const pending = useRef(false)
  useEffect(() => {
    // A freshly mounted card (first load or shake-undo restore) may be swiped again.
    guard.release(card.mint)
  }, [guard, card.mint])

  const begin = useCallback(() => {
    if (!guard.tryBegin(card.mint)) return
    pending.current = true
    onCommitStart()
  }, [guard, card.mint, onCommitStart])

  const finish = useCallback(
    async (dir: SwipeDir) => {
      if (!pending.current) return
      pending.current = false
      let outcome: SwipeOutcome
      try {
        outcome = await commit(card, dir).catch((): SwipeOutcome => 'return')
      } finally {
        onCommitEnd()
      }
      if (outcome === 'return') {
        guard.release(card.mint)
        tx.value = withSpring(0, { damping: 14, stiffness: 160 })
        ty.value = withSpring(0, { damping: 14, stiffness: 160 })
        tilt.value = withSpring(0)
        held.value = 0
        progress.value = withSpring(0)
        committed.value = false
      }
    },
    [card, commit, tx, ty, tilt, held, progress, committed, guard, onCommitEnd],
  )

  const flingTo = (dir: SwipeDir) => {
    'worklet'
    if (committed.value) return
    committed.value = true
    scheduleOnRN(begin)
    const dur = { duration: 220 }
    if (dir === 'left') {
      // A pass needs no wallet: fling straight off screen.
      tx.value = withTiming(-width * 1.3, dur, (done) => {
        if (done) scheduleOnRN(finish, dir)
      })
    } else {
      // Like / Crush: hold the card on screen, tilted, under the pending overlay until onSwipe settles.
      held.value = dir === 'right' ? 1 : 2
      tilt.value = withTiming(dir === 'right' ? HOLD.right.tilt : HOLD.up.tilt, dur)
      ty.value = withTiming(dir === 'up' ? HOLD.up.y : 0, dur)
      tx.value = withTiming(dir === 'right' ? HOLD.right.x : 0, dur, (done) => {
        if (done) scheduleOnRN(finish, dir)
      })
    }
    progress.value = withTiming(1, dur)
  }

  useImperativeHandle(ref, () => ({ fling: flingTo }))

  const pan = usePanGesture({
    enabled: active,
    activeOffsetX: [-12, 12],
    activeOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet'
      if (committed.value) return
      tx.value = e.translationX
      ty.value = e.translationY
      progress.value = Math.min(1, Math.hypot(e.translationX, e.translationY) / THRESH)
    },
    onDeactivate: (e) => {
      'worklet'
      if (committed.value) return
      const dx = e.translationX
      const dy = e.translationY
      if (e.canceled) {
        tx.value = withSpring(0)
        ty.value = withSpring(0)
        progress.value = withSpring(0)
      } else if (dy < -THRESH && Math.abs(dy) >= Math.abs(dx)) flingTo('up')
      else if (Math.abs(dx) > THRESH) flingTo(dx > 0 ? 'right' : 'left')
      else {
        tx.value = withSpring(0)
        ty.value = withSpring(0)
        progress.value = withSpring(0)
      }
    },
  })

  const style = useAnimatedStyle(() => {
    if (active) {
      return {
        transform: [
          { translateX: tx.value },
          { translateY: ty.value },
          { rotate: `${interpolate(tx.value, [-width, 0, width], [-14, 0, 14]) + tilt.value}deg` },
        ],
      }
    }
    const from = SCALE[position] ?? 0.85
    const to = SCALE[position - 1] ?? 1
    return {
      transform: [
        { translateY: interpolate(progress.value, [0, 1], [position * 12, (position - 1) * 12]) },
        { scale: interpolate(progress.value, [0, 1], [from, to]) },
      ],
    }
  })
  const likeStyle = useAnimatedStyle(() => ({
    opacity: held.value === 1 ? 1 : interpolate(tx.value, [20, THRESH], [0, 1], 'clamp'),
  }))
  const nopeStyle = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [-THRESH, -20], [1, 0], 'clamp') }))
  const crushStyle = useAnimatedStyle(() => ({
    opacity: held.value === 2 ? 1 : interpolate(ty.value, [-THRESH, -20], [1, 0], 'clamp'),
  }))
  const open = useCallback(() => onTap(card), [onTap, card])

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(180)}
        style={[styles.cardWrap, { zIndex: MAX_VISIBLE - position }, style]}
        pointerEvents={active ? 'auto' : 'none'}
      >
        <TokenCard card={card} chart={chart} matched={matched} onOpen={active ? open : undefined} />
        {active ? (
          <>
            <Animated.View style={[styles.stamp, styles.stampLike, likeStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.up }]}>{copy.stamps.like}</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampNope, nopeStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.down }]}>{copy.stamps.nope}</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampCrush, crushStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.crush }]}>{copy.stamps.crush}</Text>
            </Animated.View>
            <PendingOverlay mint={card.mint} symbol={card.symbol} />
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  )
})

const EMPTY: ChartPoint[] = []

const noop = () => {}

export function SwipeDeck({
  cards,
  charts,
  onSwipe,
  onTap,
  onNeedMore,
  onRewind = noop,
  matched,
  onCommitStart = noop,
  onCommitEnd = noop,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const guard = useRef(createCommitGuard()).current
  const progress = useSharedValue(0)
  const busy = useRef(false)
  const top = useRef<CardHandle>(null)
  const topMint = cards[0]?.mint

  // A new top card means the previous swipe resolved; start the next card's progress from rest.
  useEffect(() => {
    progress.value = 0
  }, [topMint, progress])

  useEffect(() => {
    if (cards.length > 0 && cards.length <= NEED_MORE_AT) onNeedMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length])

  const commit = useCallback(
    async (card: TokenCardData, dir: SwipeDir): Promise<SwipeOutcome> => {
      if (busy.current) return 'return'
      busy.current = true
      Haptics.impactAsync(dir === 'up' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(
        () => {},
      )
      try {
        return await onSwipe(card, dir)
      } finally {
        busy.current = false
      }
    },
    [onSwipe],
  )

  const press = (dir: SwipeDir) => {
    if (!busy.current) top.current?.fling(dir)
  }

  const visible = cards.slice(0, MAX_VISIBLE)
  return (
    <View style={styles.root}>
      <View style={styles.stack}>
        {visible
          .map((card, position) => (
            <StackCard
              key={card.mint}
              ref={position === 0 ? top : undefined}
              card={card}
              chart={charts?.[card.mint] ?? EMPTY}
              position={position}
              matched={!!matched?.[card.mint]}
              progress={progress}
              commit={commit}
              guard={guard}
              onCommitStart={onCommitStart}
              onCommitEnd={onCommitEnd}
              onTap={onTap}
            />
          ))
          .reverse()}
      </View>
      <View style={styles.buttons}>
        <RoundButton
          label={copy.rewind}
          icon="arrow-counter-clockwise"
          color={colors.warn}
          size={48}
          onPress={() => {
            if (!busy.current) onRewind()
          }}
        />
        <RoundButton label={copy.pass} icon="x" color={colors.down} size={66} onPress={() => press('left')} />
        <RoundButton label={copy.crush} icon="star" color={colors.crush} size={48} onPress={() => press('up')} />
        <RoundButton
          label={copy.like}
          icon="heart"
          color={colors.onBrand}
          size={66}
          fill
          onPress={() => press('right')}
        />
      </View>
      <Attribution compact />
    </View>
  )
}

/** Action-bar button; `fill` = the Like button (brand fill, filled heart). */
function RoundButton({
  label,
  icon,
  color,
  size,
  fill,
  onPress,
}: {
  label: string
  icon: IconName
  color: string
  size: number
  fill?: boolean
  onPress: () => void
}) {
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        fill && styles.roundFill,
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.44)} color={color} weight={fill ? 'fill' : 'bold'} />
    </Pressable>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1 },
    stack: { flex: 1, marginHorizontal: spacing.md, marginBottom: spacing.sm },
    cardWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    buttons: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 18,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    round: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
    roundFill: { backgroundColor: colors.brand },
    pressed: { opacity: 0.75, transform: [{ scale: 0.94 }] },
    stamp: {
      position: 'absolute',
      zIndex: 2,
      borderWidth: 4,
      borderRadius: 8,
      paddingHorizontal: 10,
    },
    stampLike: { top: 44, left: 22, transform: [{ rotate: '-14deg' }], borderColor: colors.up },
    stampNope: { top: 44, right: 22, transform: [{ rotate: '14deg' }], borderColor: colors.down },
    stampCrush: { top: 150, alignSelf: 'center', transform: [{ rotate: '-8deg' }], borderColor: colors.crush },
    stampText: { fontFamily: fonts.display, fontSize: 40, lineHeight: 48, letterSpacing: 1 },
  })
