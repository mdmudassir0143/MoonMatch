import type { TokenCard } from '@moonmatch/shared'
import * as Haptics from 'expo-haptics'
import { router, useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '../../src/components/Button'
import { Icon } from '../../src/components/Icon'
import { requestNetwork } from '../../src/components/NetworkToggle'
import { toast } from '../../src/components/Toast'
import { copy } from '../../src/copy'
import { cacheCard, useDismissed } from '../../src/deck/cardCache'
import { FiltersSheet } from '../../src/deck/FiltersSheet'
import { flushPendingSwipes } from '../../src/deck/pendingSwipes'
import { useSwipeActions } from '../../src/deck/useSwipeActions'
import { DECK_ICONS, PassportTabs, deckEmptyCopy } from '../../src/deck/PassportTabs'
import { SwipeDeck, type SwipeDir, type SwipeOutcome } from '../../src/deck/SwipeDeck'
import { useDeck } from '../../src/deck/useDeck'
import { useShakeUndo } from '../../src/deck/useShakeUndo'
import { useUndoStack } from '../../src/deck/useUndoStack'
import { resolveMatchedSwipeTracked, useMatches } from '../../src/matches/matchesStore'
import { modeSwitchLocked, useSwipeProgress } from '../../src/deck/swipeProgress'
import { useStore } from '../../src/state/store'
import { colors, fonts, radii, spacing, typography } from '../../src/theme'

export default function DeckScreen() {
  const activeDeck = useStore((s) => s.activeDeck)
  const setDeck = useStore((s) => s.setDeck)
  const dealbreakers = useStore((s) => s.dealbreakers)
  const network = useStore((s) => s.network)
  const me = useStore((s) => s.me)
  const matched = useMatches((s) => s.byMint)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [committing, setCommitting] = useState(false)
  const trackedMint = useSwipeProgress((s) => s.mint)
  const modeLocked = modeSwitchLocked(committing, trackedMint)
  const openFilters = useCallback(() => setFiltersOpen(true), [])
  const { cards, charts, status, done, loadMore, retry, removeTop, restore } = useDeck(activeDeck, dealbreakers)
  const undo = useUndoStack(`${activeDeck}:${JSON.stringify(dealbreakers)}`)
  const focused = useIsFocused()
  const inFlight = useRef(false)
  const { onSwipe: onLikeSwipe } = useSwipeActions()

  useEffect(() => {
    if (focused) flushPendingSwipes().catch(() => {})
  }, [focused])

  // Which tokens are already matched on this network (marked on cards; a Like on them opens the profile).
  useEffect(() => {
    if (focused) void useMatches.getState().load(network)
  }, [focused, network])

  const onTap = useCallback((card: TokenCard) => {
    cacheCard(card)
    router.push(`/token/${card.mint}`)
  }, [])

  useEffect(() => {
    if (status === 'error') toast("Couldn't load tokens. Check your connection.", 'error')
  }, [status])

  const onSwipe = useCallback(
    async (card: TokenCard, dir: SwipeDir): Promise<SwipeOutcome> => {
      // Already matched (waits ≤ 2 s for this network's matches, with the overlay's "Checking…" row):
      // never sign a Like again, show the profile instead. A Crush on a Practice plain like still goes
      // through (it upgrades it on-chain).
      if ((await resolveMatchedSwipeTracked(card.mint, dir, useStore.getState().network)) === 'profile') {
        onTap(card)
        return 'return'
      }
      const outcome = dir === 'left' ? 'advance' : await onLikeSwipe(card, dir)
      if (outcome === 'advance') {
        if (dir === 'left') undo.pushLeft(card)
        removeTop(card.mint)
      }
      return outcome
    },
    [undo, removeTop, onLikeSwipe, onTap],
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

  const likesLeft = me ? Math.max(0, me.dailyAllowance - me.rightSwipesUsedToday) : null

  let body: ReactNode
  if (cards.length > 0) {
    body = (
      <SwipeDeck
        cards={cards}
        charts={charts}
        onSwipe={onSwipe}
        onTap={onTap}
        onNeedMore={loadMore}
        onRewind={onShake}
        matched={matched}
        onCommitStart={() => {
          inFlight.current = true
          setCommitting(true)
        }}
        onCommitEnd={() => {
          inFlight.current = false
          setCommitting(false)
        }}
      />
    )
  } else if (status === 'error') {
    body = (
      <Centered>
        <Icon name="warning-circle" size={48} color={colors.muted} />
        <Text style={styles.title}>Something went wrong</Text>
        <Button label="Retry" onPress={retry} />
      </Centered>
    )
  } else if (done && status === 'ready') {
    body = (
      <Centered>
        <Icon name={activeDeck === 'pq' ? DECK_ICONS.pq : 'cards'} size={48} color={colors.muted} />
        <Text style={styles.title}>{deckEmptyCopy(activeDeck)}</Text>
        <Button
          label="Open filters"
          variant={activeDeck === 'pq' ? 'secondary' : undefined}
          icon="sliders-horizontal"
          onPress={openFilters}
        />
      </Centered>
    )
  } else if (status === 'ready') {
    // Empty but the server still has pages: don't spin forever, let the user continue or adjust filters.
    body = (
      <Centered>
        <Icon name="sparkle" size={48} color={colors.muted} />
        <Text style={styles.title}>Nothing new here yet</Text>
        <Button label="Load more" onPress={loadMore} />
        <Button label="Open filters" variant="secondary" icon="sliders-horizontal" onPress={openFilters} />
      </Centered>
    )
  } else {
    body = <SkeletonCard />
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.brand}>{copy.appName}</Text>
        <View style={styles.headerRight}>
          <Pressable
            onPress={() => void requestNetwork(network === 'devnet' ? 'mainnet' : 'devnet')}
            disabled={modeLocked}
            accessibilityState={{ disabled: modeLocked }}
            accessibilityRole="button"
            accessibilityLabel={`Mode: ${network === 'devnet' ? copy.practice : copy.real}`}
            hitSlop={6}
            style={[styles.pill, modeLocked && styles.pillLocked]}
          >
            <View style={[styles.dot, { backgroundColor: network === 'devnet' ? colors.up : colors.warn }]} />
            <Text style={styles.pillText}>{network === 'devnet' ? copy.practice : copy.real}</Text>
          </Pressable>
          {likesLeft !== null ? (
            <View style={styles.pill}>
              <Icon name="heart" size={14} color={colors.brand} />
              <Text style={styles.pillText}>{copy.likesLeft(likesLeft)}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.passport}>
        <PassportTabs value={activeDeck} onChange={setDeck} onFilters={openFilters} />
      </View>
      <View style={styles.body}>{body}</View>
      <FiltersSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    </SafeAreaView>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>
}

function SkeletonCard() {
  return (
    <View style={styles.skeleton}>
      <View style={styles.skAvatar} />
      <View style={[styles.skLine, { width: '50%' }]} />
      <View style={[styles.skLine, { width: '30%' }]} />
      <View style={[styles.skLine, { width: '100%', height: 56 }]} />
      <View style={[styles.skLine, { width: '70%' }]} />
      <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.md }} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brand: { fontFamily: fonts.display, color: colors.brand, fontSize: 28, letterSpacing: -0.6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  pillLocked: { opacity: 0.45 },
  pillText: { fontFamily: fonts.uiSemiBold, fontSize: 13, color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4 },
  passport: { paddingHorizontal: spacing.md, paddingVertical: 12 },
  body: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  title: { ...typography.display, fontSize: 22, textAlign: 'center' },
  skeleton: {
    flex: 1,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skAvatar: { width: 148, height: 148, borderRadius: 74, backgroundColor: colors.surface2 },
  skLine: { height: 20, borderRadius: radii.sm, backgroundColor: colors.surface2 },
})
