import { TASTE, tasteScore, type DeckId, type LeaderRow, type Network } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { Icon } from '../../src/components/Icon'
import { Segmented, type SegmentOption } from '../../src/components/Segmented'
import { copy } from '../../src/copy'
import { shortWallet } from '../../src/deck/format'
import { INITIAL_VISIBLE_ROWS, ownRowPin } from '../../src/flames/ownRow'
import { WalletDatesSheet, type DatesSheetTarget } from '../../src/flames/WalletDatesSheet'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { useStore } from '../../src/state/store'
import { fonts, radii, spacing, type Theme } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

const EMPTY = `No Tastemakers yet. Make ${TASTE.minPicks} picks to get on the board`

const DECKS: SegmentOption<DeckId | undefined>[] = [
  { id: undefined, label: copy.flames.allDecks },
  { id: 'fresh', label: 'Fresh' },
  { id: 'pq', label: 'PQ' },
  { id: 'ai', label: 'AI' },
  { id: 'rwa', label: 'RWAs' },
]

const VIEWABILITY = { itemVisiblePercentThreshold: 60 }

const scoreText = (n: number) => `${n > 0 ? '+' : ''}${n}%`

/**
 * What the score column means. Practice ranks bankroll growth of the current run for all decks, and return on
 * that deck's dates for a single deck (the Worker's per-deck score); the Real board stays unlabelled.
 */
export function scoreLabel(network: Network, deck: DeckId | undefined): string | null {
  if (network !== 'devnet') return null
  return deck === undefined ? copy.flames.bankrollPct : copy.flames.returnLabel
}

interface RowView {
  rank: string
  /** 0-based position on the board, for the top-3 colour; null when not ranked. */
  index: number | null
  wallet: string
  verifiedSeeker: boolean
  skrHolder: boolean
  line: string
  hitRate: number
  picks: number
  score: number | null
}

function FlamesRow({
  v,
  mine,
  testID,
  onPress,
}: {
  v: RowView
  mine: boolean
  testID?: string
  onPress: (v: RowView) => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      testID={testID}
      onPress={() => onPress(v)}
      accessibilityRole="button"
      accessibilityLabel={copy.flames.openDates(mine ? copy.flames.you : shortWallet(v.wallet))}
      style={({ pressed }) => [
        styles.row,
        mine && styles.mine,
        pressed && styles.pressed,
        { borderColor: mine ? colors.brand : 'transparent' },
      ]}
    >
      <Text style={[styles.rank, v.index !== null && v.index < 3 && { color: colors.warn }]}>{v.rank}</Text>
      {mine ? (
        <Avatar name="ME" label="ME" size={40} ring />
      ) : (
        <Avatar name={v.wallet} label={v.wallet.slice(0, 2)} size={40} />
      )}
      <View style={styles.grow}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {mine ? copy.flames.you : shortWallet(v.wallet)}
          </Text>
          {v.verifiedSeeker ? (
            <View testID={`seal-${v.wallet}`}>
              <Icon name="seal-check" size={14} color={colors.crush} />
            </View>
          ) : null}
          {v.skrHolder ? <Text style={styles.skr}>SKR</Text> : null}
        </View>
        <Text style={styles.line} numberOfLines={1}>
          {v.line}
        </Text>
      </View>
      <Text style={[styles.score, { color: v.score === null ? colors.muted : v.score < 0 ? colors.down : colors.up }]}>
        {v.score === null ? 'n/a' : scoreText(v.score)}
      </Text>
    </Pressable>
  )
}

const toView = (r: LeaderRow, index: number): RowView => ({
  rank: String(index + 1),
  index,
  wallet: r.wallet,
  verifiedSeeker: r.verifiedSeeker,
  skrHolder: r.skrHolder,
  line: copy.flames.hitLine(r.hitRate, r.picks),
  hitRate: r.hitRate,
  picks: r.picks,
  score: r.score,
})

/** Hall of Flames: the best taste on Moonmatch, for the app's current mode, by deck; the user's own row is highlighted or pinned. */
export default function LeaderboardScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const wallet = useStore((s) => s.wallet)
  const me = useStore((s) => s.me)
  // The board follows the app's mode (Practice / Real), live.
  const network = useStore((s) => s.network)
  const [deck, setDeck] = useState<DeckId | undefined>(undefined)
  const [dates, setDates] = useState<DatesSheetTarget | null>(null)
  const openDates = useCallback(
    (v: RowView) =>
      setDates({
        wallet: v.wallet,
        hitRate: v.hitRate,
        picks: v.picks,
        scoreText: v.score === null ? 'n/a' : scoreText(v.score),
      }),
    [],
  )
  const [lastVisible, setLastVisible] = useState(INITIAL_VISIBLE_ROWS - 1)
  const q = useQuery({ queryKey: ['leaderboard', network, deck], queryFn: () => api.leaderboard(network, deck) })
  const rows = useMemo(() => q.data?.rows ?? [], [q.data])
  const pin = ownRowPin(rows, wallet, lastVisible)

  // Own stats when the user is not on the board: same Taste Score formula over their matches (the
  // matches store for the current mode, a read-only load for the other segment).
  const focused = useIsFocused()
  const mine = useNetworkMatches(network, { focused, enabled: pin?.kind === 'local' })
  const local = useMemo(
    () =>
      tasteScore(
        mine.items
          .filter((r) => deck === undefined || r.deck === deck)
          .map((r) => ({
            entryPriceUsd: r.entryPriceUsd ?? 0,
            currentPriceUsd: r.currentPriceUsd,
            kind: r.isSuper ? ('super' as const) : ('like' as const),
          })),
      ),
    [mine.items, deck],
  )

  const onViewable = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const last = Math.max(-1, ...viewableItems.map((v) => v.index ?? -1))
    if (last >= 0) setLastVisible(last)
  }, [])

  const pinnedRow = useMemo((): RowView | null => {
    if (!pin || !wallet) return null
    if (pin.kind === 'ranked') return toView(rows[pin.index], pin.index)
    const onBoard = local.picks >= TASTE.minPicks
    return {
      rank: onBoard && rows.length >= TASTE.leaderboardSize ? `${TASTE.leaderboardSize}+` : '-',
      index: null,
      wallet,
      verifiedSeeker: me?.verifiedSeeker ?? false,
      skrHolder: me?.skrHolder ?? false,
      line: onBoard ? copy.flames.hitLine(local.hitRate, local.picks) : copy.flames.joinHint(TASTE.minPicks),
      hitRate: local.hitRate,
      picks: local.picks,
      score: local.picks === 0 ? null : local.score,
    }
  }, [pin, wallet, rows, local, me])

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.title}>{copy.hallOfFlames}</Text>
      <View style={styles.filters}>
        <Segmented options={DECKS} value={deck} onChange={setDeck} style={styles.segment} />
      </View>
      {scoreLabel(network, deck) ? (
        <Text style={styles.scoreLabel} testID="score-label">
          {scoreLabel(network, deck)}
        </Text>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.wallet}
        contentContainerStyle={styles.list}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={async () => {
              await q.refetch()
            }}
            tintColor={colors.brand}
          />
        }
        ListEmptyComponent={
          q.isLoading ? undefined : (
            <View style={styles.emptyWrap}>
              <Icon name="fire" size={40} color={colors.muted} />
              <Text style={styles.empty}>{q.isError ? copy.flames.error : EMPTY}</Text>
            </View>
          )
        }
        renderItem={({ item, index }) => (
          <FlamesRow
            v={toView(item, index)}
            mine={item.wallet === wallet}
            testID={`flames-row-${item.wallet}`}
            onPress={openDates}
          />
        )}
      />
      {pinnedRow ? (
        <View style={styles.pinned}>
          <FlamesRow v={pinnedRow} mine testID="pinned-own-row" onPress={openDates} />
        </View>
      ) : null}
      <Attribution />
      <WalletDatesSheet target={dates} network={network} onClose={() => setDates(null)} />
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    title: { ...typography.title, paddingHorizontal: 20, paddingTop: spacing.md },
    filters: { gap: spacing.sm, paddingVertical: spacing.md },
    segment: { paddingHorizontal: 14 },
    list: { flexGrow: 1, paddingBottom: spacing.sm },
    emptyWrap: { alignItems: 'center', gap: 12, paddingTop: spacing.xl, paddingHorizontal: spacing.lg },
    empty: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15, textAlign: 'center' },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginHorizontal: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radii.md,
      borderWidth: 2,
    },
    mine: { backgroundColor: colors.surface },
    pressed: { backgroundColor: colors.surface2 },
    rank: { width: 28, fontFamily: fonts.display, fontSize: 17, color: colors.muted, textAlign: 'center' },
    grow: { flex: 1, minWidth: 0 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    name: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, flexShrink: 1 },
    skr: { fontFamily: fonts.uiBold, color: colors.muted, fontSize: 11, letterSpacing: 0.6 },
    line: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 2 },
    score: { fontFamily: fonts.display, fontSize: 17 },
    scoreLabel: { ...typography.eyebrow, textAlign: 'right', paddingHorizontal: 22, paddingBottom: 4 },
    pinned: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 6 },
  })
