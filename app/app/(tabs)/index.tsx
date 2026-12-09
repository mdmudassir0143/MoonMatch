import type { TokenCard } from '@moonmatch/shared'
import * as Haptics from 'expo-haptics'
import { router, useIsFocused } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '../../src/components/Button'
import { Icon } from '../../src/components/Icon'
import { ModeSwitch } from '../../src/components/ModeSwitch'
import { toast } from '../../src/components/Toast'
import { copy } from '../../src/copy'
import { useBankroll } from '../../src/dates/bankrollStore'
import { formatUsd } from '../../src/dates/money'
import { cacheCard, useDismissed } from '../../src/deck/cardCache'
import { FiltersSheet } from '../../src/deck/FiltersSheet'
import { flushPendingSwipes } from '../../src/deck/pendingSwipes'
import { useSwipeActions } from '../../src/deck/useSwipeActions'
import { DECK_ICONS, PassportTabs, deckEmptyCopy } from '../../src/deck/PassportTabs'
import { SwipeDeck, type SwipeDir, type SwipeOutcome } from '../../src/deck/SwipeDeck'
import { hideMatched } from '../../src/deck/mergeCards'
import { useDeck } from '../../src/deck/useDeck'
import { useShakeUndo } from '../../src/deck/useShakeUndo'
import { useUndoStack } from '../../src/deck/useUndoStack'
import { resolveMatchedSwipeTracked, useMatches } from '../../src/matches/matchesStore'
import { modeSwitchLocked, useSwipeProgress } from '../../src/deck/swipeProgress'
import { useStore } from '../../src/state/store'
import { fonts, radii, spacing, type Theme } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

export default function DeckScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const activeDeck = useStore((s) => s.activeDeck)
  const setDeck = useStore((s) => s.setDeck)
  const dealbreakers = useStore((s) => s.dealbreakers)
  const network = useStore((s) => s.network)
  const me = useStore((s) => s.me)
  const matched = useMatches((s) => s.byMint)
  const matchesNetwork = useMatches((s) => s.network)
  const matchesFailedFor = useMatches((s) => s.failedFor)
  const bankroll = useBankroll((s) => s.bankroll)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [committing, setCommitting] = useState(false)
  /** The card whose swipe is in flight: stays in the stack until its own removal. */
  const [heldMint, setHeldMint] = useState<string | null>(null)
  const trackedMint = useSwipeProgress((s) => s.mint)
  const modeLocked = modeSwitchLocked(committing, trackedMint)
  const openFilters = useCallback(() => setFiltersOpen(true), [])
  const {
    cards: allCards,
    charts,
    status,
    done,
    loadMore,
    retry,
    removeTop,
    restore,
  } = useDeck(activeDeck, dealbreakers)
  // Matched tokens (this mode) never show as cards. Until this mode's matches are known the deck waits (or
  // shows everything if the matches request failed), so a matched card never flashes after a mode switch.
  const matchesReady = matchesNetwork === network || matchesFailedFor === network
  const cards = useMemo(
    () => (matchesReady ? hideMatched(allCards, matched, heldMint) : []),
    [matchesReady, allCards, matched, heldMint],
  )
  const undo = useUndoStack(`${activeDeck}:${JSON.stringify(dealbreakers)}`)
  const focused = useIsFocused()
  const inFlight = useRef(false)
  const { onSwipe: onLikeSwipe } = useSwipeActions()

  useEffect(() => {
    if (focused) flushPendingSwipes().catch(() => {})
  }, [focused])

  // Practice: the slim bankroll bar under the header.
  useEffect(() => {
    if (focused && network === 'devnet') void useBankroll.getState().load()
  }, [focused, network])

  // Which tokens are already matched on this network (marked on cards; a Like on them opens the profile).
  useEffect(() => {
    if (focused) void useMatches.getState().load(network)
  }, [focused, network])

  // Everything fetched so far is already matched: pull the next page instead of showing an empty deck.
  const hiddenAll = matchesReady && cards.length === 0 && allCards.length > 0
  useEffect(() => {
    if (hiddenAll && !done && status === 'ready') loadMore()
  }, [hiddenAll, allCards.length, done, status, loadMore])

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
          setHeldMint(cards[0]?.mint ?? null)
          setCommitting(true)
        }}
        onCommitEnd={() => {
          inFlight.current = false
          setHeldMint(null)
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
  } else if (!matchesReady) {
    body = <SkeletonCard />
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
        <View style={styles.modeRow}>
          {likesLeft === null ? null : (
            <Text style={styles.likes} accessibilityLabel={copy.likesLeft(likesLeft)}>
              {copy.likesLeft(likesLeft)}
            </Text>
          )}
          <ModeSwitch disabled={modeLocked} />
        </View>
      </View>
      {network === 'devnet' && bankroll ? (
        <Pressable
          testID="deck-bankroll"
          accessibilityRole="button"
          accessibilityLabel="Open your date fund"
          onPress={() => router.push('/profile')}
          style={({ pressed }) => [styles.bank, pressed && styles.bankPressed]}
        >
          <Text style={styles.bankLabel}>{copy.bankroll.title}</Text>
          <Text style={styles.bankValue}>{formatUsd(bankroll.valueUsd)}</Text>
        </Pressable>
      ) : null}
      <View style={styles.passport}>
        <PassportTabs value={activeDeck} onChange={setDeck} onFilters={openFilters} />
      </View>
      <View style={styles.body}>{body}</View>
      <FiltersSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    </SafeAreaView>
  )
}

function Centered({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles)

  return <View style={styles.centered}>{children}</View>
}

function SkeletonCard() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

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

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
    },
    brand: { fontFamily: fonts.display, color: colors.brand, fontSize: 28, letterSpacing: -0.6 },
    modeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    likes: { fontFamily: fonts.uiMedium, fontSize: 12, color: colors.muted },
    passport: { paddingHorizontal: spacing.md, paddingVertical: 12 },
    bank: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: spacing.md,
      marginTop: spacing.sm,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    bankPressed: { backgroundColor: colors.surface2 },
    bankLabel: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13 },
    bankValue: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 14 },
    body: { flex: 1 },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
    },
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
