import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import * as Haptics from 'expo-haptics'
import { memo, useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { ChartPoint } from '../api/client'
import { colors, radii, spacing } from '../theme'
import { createCommitGuard, type CommitGuard } from './commitGuard'
import { TokenCard } from './TokenCard'

export type SwipeDir = 'left' | 'right' | 'up'
export type SwipeOutcome = 'advance' | 'return'

const THRESH = 120
const MAX_VISIBLE = 3
const NEED_MORE_AT = 3
const SCALE = [1, 0.95, 0.9]

interface Props {
  cards: TokenCardData[]
  charts?: Record<string, ChartPoint[]>
  onSwipe: (card: TokenCardData, dir: SwipeDir) => Promise<SwipeOutcome>
  onTap: (card: TokenCardData) => void
  onNeedMore: () => void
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
  progress,
  commit,
  guard,
  onCommitStart,
  onCommitEnd,
  onTap,
  ref,
}: StackCardProps) {
  const { width, height } = useWindowDimensions()
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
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
        progress.value = withSpring(0)
        committed.value = false
      }
    },
    [card, commit, tx, ty, progress, committed, guard, onCommitEnd],
  )

  const flingTo = (dir: SwipeDir) => {
    'worklet'
    if (committed.value) return
    committed.value = true
    scheduleOnRN(begin)
    const dur = { duration: 220 }
    if (dir === 'up') {
      ty.value = withTiming(-height, dur, (done) => {
        if (done) scheduleOnRN(finish, dir)
      })
    } else {
      const sign = dir === 'right' ? 1 : -1
      tx.value = withTiming(sign * width * 1.3, dur, (done) => {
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
          { rotate: `${interpolate(tx.value, [-width, 0, width], [-14, 0, 14])}deg` },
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
  const likeStyle = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [20, THRESH], [0, 1], 'clamp') }))
  const passStyle = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [-THRESH, -20], [1, 0], 'clamp') }))
  const superStyle = useAnimatedStyle(() => ({ opacity: interpolate(ty.value, [-THRESH, -20], [1, 0], 'clamp') }))

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={FadeIn.duration(180)}
        style={[styles.cardWrap, { zIndex: MAX_VISIBLE - position }, style]}
        pointerEvents={active ? 'auto' : 'none'}
      >
        <Pressable style={styles.fill} onPress={() => onTap(card)} disabled={!active}>
          <TokenCard card={card} chart={chart} />
        </Pressable>
        {active ? (
          <>
            <Animated.View style={[styles.stamp, styles.stampLike, likeStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.green }]}>LIKE</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampPass, passStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.red }]}>PASS</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampSuper, superStyle]} pointerEvents="none">
              <Text style={[styles.stampText, { color: colors.info }]}>SUPER</Text>
            </Animated.View>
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
  onCommitStart = noop,
  onCommitEnd = noop,
}: Props) {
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
        <RoundButton label="✕" color={colors.red} size={60} onPress={() => press('left')} />
        <RoundButton label="⭐" color={colors.info} size={48} onPress={() => press('up')} />
        <RoundButton label="♥" color={colors.green} size={60} onPress={() => press('right')} />
      </View>
    </View>
  )
}

function RoundButton({
  label,
  color,
  size,
  onPress,
}: {
  label: string
  color: string
  size: number
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2, borderColor: color, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text style={{ color, fontSize: size * 0.42, fontWeight: '900' }}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stack: { flex: 1, marginHorizontal: spacing.md, marginBottom: spacing.sm },
  cardWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fill: { flex: 1 },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
  },
  round: { alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, backgroundColor: colors.surface },
  stamp: {
    position: 'absolute',
    borderWidth: 4,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  stampLike: { top: 36, left: 24, transform: [{ rotate: '-14deg' }], borderColor: colors.green },
  stampPass: { top: 36, right: 24, transform: [{ rotate: '14deg' }], borderColor: colors.red },
  stampSuper: { top: 120, alignSelf: 'center', borderColor: colors.info },
  stampText: { fontSize: 32, fontWeight: '900', letterSpacing: 2 },
})
