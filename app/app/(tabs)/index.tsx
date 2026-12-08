import type { TokenCard } from '@moonmatch/shared'
import * as Haptics from 'expo-haptics'
import { router, useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { NetworkToggle } from '../../src/components/NetworkToggle'
import { toast } from '../../src/components/Toast'
import { cacheCard, useDismissed } from '../../src/deck/cardCache'
import { MatchOverlayHost } from '../../src/deck/MatchOverlay'
import { flushPendingSwipes } from '../../src/deck/pendingSwipes'
import { useSwipeActions } from '../../src/deck/useSwipeActions'
import { PassportTabs } from '../../src/deck/PassportTabs'
import { SwipeDeck, type SwipeDir, type SwipeOutcome } from '../../src/deck/SwipeDeck'
import { useDeck } from '../../src/deck/useDeck'
import { useShakeUndo } from '../../src/deck/useShakeUndo'
import { useUndoStack } from '../../src/deck/useUndoStack'
import { useStore } from '../../src/state/store'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

export default function DeckScreen() {
  const activeDeck = useStore((s) => s.activeDeck)
  const setDeck = useStore((s) => s.setDeck)
  const dealbreakers = useStore((s) => s.dealbreakers)
  const { cards, charts, status, done, loadMore, retry, removeTop, restore } = useDeck(activeDeck, dealbreakers)
  const undo = useUndoStack(`${activeDeck}:${JSON.stringify(dealbreakers)}`)
  const focused = useIsFocused()
  const inFlight = useRef(false)
  const { onSwipe: onLikeSwipe } = useSwipeActions()

  useEffect(() => {
    if (focused) flushPendingSwipes().catch(() => {})
  }, [focused])

  useEffect(() => {
    if (status === 'error') toast("Couldn't load tokens. Check your connection.", 'error')
  }, [status])

  const onSwipe = useCallback(
    async (card: TokenCard, dir: SwipeDir): Promise<SwipeOutcome> => {
      const outcome = dir === 'left' ? 'advance' : await onLikeSwipe(card, dir)
      if (outcome === 'advance') {
        if (dir === 'left') undo.pushLeft(card)
        removeTop(card.mint)
      }
      return outcome
    },
    [undo, removeTop, onLikeSwipe],
  )

  const onShake = useCallback(() => {
    if (inFlight.current) return
    const card = undo.popLeft()
    if (!card) return
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    restore(card)
    toast(`Brought back $${card.symbol}`, 'info')
  }, [undo, restore])
  useShakeUndo(onShake, { enabled: focused })

  const dismissed = useDismissed((s) => s.mints)
  useEffect(() => {
    if (dismissed.length === 0) return
    for (const mint of useDismissed.getState().consume()) removeTop(mint)
  }, [dismissed, removeTop])

  const onTap = useCallback((card: TokenCard) => {
    cacheCard(card)
    router.push(`/token/${card.mint}`)
  }, [])

  let body: ReactNode
  if (cards.length > 0) {
    body = (
      <SwipeDeck
        cards={cards}
        charts={charts}
        onSwipe={onSwipe}
        onTap={onTap}
        onNeedMore={loadMore}
        onCommitStart={() => (inFlight.current = true)}
        onCommitEnd={() => (inFlight.current = false)}
      />
    )
  } else if (status === 'error') {
    body = (
      <Centered>
        <Text style={styles.title}>Something went wrong</Text>
        <ActionButton label="Retry" onPress={retry} />
      </Centered>
    )
  } else if (done && status === 'ready') {
    body = (
      <Centered>
        <Text style={styles.emoji}>🌑</Text>
        <Text style={styles.title}>No more tokens match your dealbreakers</Text>
        <ActionButton label="Open filters" onPress={() => router.push('/filters' as never)} />
      </Centered>
    )
  } else if (status === 'ready') {
    // Empty but the server still has pages: don't spin forever, let the user continue or adjust filters.
    body = (
      <Centered>
        <Text style={styles.emoji}>🔭</Text>
        <Text style={styles.title}>Nothing new here yet</Text>
        <ActionButton label="Load more" onPress={loadMore} />
        <ActionButton label="Open filters" onPress={() => router.push('/filters' as never)} />
      </Centered>
    )
  } else {
    body = <SkeletonCard />
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.brand}>moonmatch</Text>
        <View style={styles.headerRight}>
          <NetworkToggle />
          <Pressable onPress={() => router.push('/settings' as never)} hitSlop={8} accessibilityLabel="Settings">
            <Text style={styles.gear}>⚙️</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.passport}>
        <PassportTabs value={activeDeck} onChange={setDeck} />
      </View>
      <View style={styles.body}>{body}</View>
      <MatchOverlayHost />
    </SafeAreaView>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.action}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  )
}

function SkeletonCard() {
  return (
    <View style={styles.skeleton}>
      <View style={styles.skAvatar} />
      <View style={[styles.skLine, { width: '50%' }]} />
      <View style={[styles.skLine, { width: '30%' }]} />
      <View style={[styles.skLine, { width: '100%', height: 56 }]} />
      <View style={[styles.skLine, { width: '70%' }]} />
      <ActivityIndicator color={colors.primary} style={{ marginTop: 'auto' }} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gear: { fontSize: 22 },
  brand: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '900', letterSpacing: 1 },
  passport: { paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  body: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  emoji: { fontSize: 56 },
  title: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '800', textAlign: 'center' },
  action: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  actionText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  skeleton: {
    flex: 1,
    margin: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  skAvatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: colors.surfaceAlt },
  skLine: { height: 20, borderRadius: radii.sm, backgroundColor: colors.surfaceAlt },
})
