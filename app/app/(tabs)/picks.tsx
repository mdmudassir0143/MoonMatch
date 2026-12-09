import type { TokenCard, TrendingRow } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { Icon } from '../../src/components/Icon'
import { copy } from '../../src/copy'
import { isVerified } from '../../src/deck/cardFacts'
import { cacheCard } from '../../src/deck/cardCache'
import { pickLine, refreshesInHours, admirersToday } from '../../src/picks/pickFacts'
import { useStore } from '../../src/state/store'
import { fonts, radii, spacing, type Theme } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

const PICK_SLOTS = 6
const TRENDING_SLOTS = 3

function openPick(card: TokenCard) {
  cacheCard(card)
  router.push(`/token/${card.mint}`)
}

function PickTile({ card }: { card: TokenCard }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const verified = isVerified(card)
  return (
    <Pressable
      testID={`pick-${card.mint}`}
      accessibilityRole="button"
      accessibilityLabel={copy.openProfile(card.symbol)}
      onPress={() => openPick(card)}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <Avatar name={card.symbol} uri={card.imageUrl} size={64} ring />
      <Text style={styles.tileSymbol} numberOfLines={1}>
        {card.symbol}
      </Text>
      <View style={styles.tileLine}>
        {verified ? <Icon name="seal-check" size={14} color={colors.crush} /> : null}
        <Text style={[styles.tileLineText, verified && { color: colors.crush }]} numberOfLines={1}>
          {pickLine(card)}
        </Text>
      </View>
    </Pressable>
  )
}

function TrendingItem({ row }: { row: TrendingRow }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy.openProfile(row.symbol)}
      onPress={() => router.push(`/token/${row.mint}`)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={row.symbol} uri={row.imageUrl} size={44} />
      <View style={styles.grow}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {row.symbol}
        </Text>
        <Text style={styles.rowSub}>{admirersToday(row.likes24h)}</Text>
      </View>
      <Icon name="caret-right" size={18} color={colors.muted} />
    </Pressable>
  )
}

function ErrorState({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.state}>
      <Icon name="warning-circle" size={28} color={colors.muted} />
      <Text style={styles.stateText}>{message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={retryLabel} onPress={onRetry} style={styles.retry}>
        <Text style={styles.retryText}>{copy.picks.tryAgain}</Text>
      </Pressable>
    </View>
  )
}

/** Top Picks tab: 6 daily curated dates (2-col grid) + Trending crushes (most right-swiped today). */
export default function PicksScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const network = useStore((s) => s.network)
  const picks = useQuery({ queryKey: ['picks'], queryFn: () => api.picks() })
  const trending = useQuery({ queryKey: ['trending', network], queryFn: () => api.trending(network) })
  const list = picks.data?.picks ?? []
  const rows = trending.data?.rows ?? []

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={picks.isRefetching || trending.isRefetching}
            onRefresh={() => {
              void picks.refetch()
              void trending.refetch()
            }}
            tintColor={colors.brand}
          />
        }
      >
        <Text style={styles.title}>{copy.topPicks}</Text>
        <Text style={styles.sub}>
          {picks.data && list.length > 0
            ? copy.picks.subtitle(list.length, refreshesInHours(picks.data.refreshesAt))
            : copy.topPicksSubtitle}
        </Text>

        {picks.isLoading ? (
          <View style={styles.grid} testID="picks-loading">
            {Array.from({ length: PICK_SLOTS }, (_, i) => (
              <View key={i} style={[styles.tile, styles.skeletonTile]}>
                <View style={styles.skeletonAvatar} />
                <View style={styles.skeletonLine} />
              </View>
            ))}
          </View>
        ) : picks.isError && list.length === 0 ? (
          <ErrorState message={copy.picks.error} retryLabel={copy.picks.retry} onRetry={() => void picks.refetch()} />
        ) : list.length === 0 ? (
          <View style={styles.state}>
            <Icon name="crown-simple" size={32} color={colors.muted} />
            <Text style={styles.stateText}>{copy.picks.empty}</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {list.map((c) => (
              <PickTile key={c.mint} card={c} />
            ))}
          </View>
        )}

        <View style={styles.sectionHead}>
          <Icon name="fire" size={16} color={colors.warn} />
          <Text style={styles.eyebrow}>{copy.trendingCrushes}</Text>
        </View>
        {trending.isLoading ? (
          Array.from({ length: TRENDING_SLOTS }, (_, i) => (
            <View key={i} style={styles.row}>
              <View style={[styles.skeletonAvatar, { width: 44, height: 44 }]} />
              <View style={[styles.skeletonLine, { flex: 1 }]} />
            </View>
          ))
        ) : trending.isError && rows.length === 0 ? (
          <ErrorState
            message={copy.picks.trendingError}
            retryLabel={copy.picks.trendingRetry}
            onRetry={() => void trending.refetch()}
          />
        ) : rows.length === 0 ? (
          <Text style={[styles.stateText, styles.inlineEmpty]}>{copy.picks.trendingEmpty}</Text>
        ) : (
          rows.map((r) => <TrendingItem key={r.mint} row={r} />)
        )}

        <Attribution style={styles.attr} />
      </ScrollView>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    body: { paddingBottom: spacing.lg, flexGrow: 1 },
    title: { ...typography.title, paddingHorizontal: 20, paddingTop: spacing.md },
    sub: { ...typography.muted, paddingHorizontal: 20, marginTop: 4, marginBottom: spacing.md },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 10,
      paddingHorizontal: 14,
    },
    tile: {
      width: '48.5%',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 16,
      paddingHorizontal: 10,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    pressed: { opacity: 0.8 },
    tileSymbol: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, marginTop: 4 },
    tileLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    tileLineText: { fontFamily: fonts.uiMedium, color: colors.muted, fontSize: 13 },
    skeletonTile: { minHeight: 132 },
    skeletonAvatar: { width: 64, height: 64, borderRadius: 999, backgroundColor: colors.surface2 },
    skeletonLine: { width: 72, height: 12, borderRadius: 6, backgroundColor: colors.surface2 },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingTop: 28 },
    eyebrow: { ...typography.eyebrow },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
    grow: { flex: 1, minWidth: 0 },
    rowTitle: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15 },
    rowSub: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 2 },
    state: { alignItems: 'center', gap: 10, paddingVertical: spacing.lg, paddingHorizontal: 20 },
    stateText: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15, textAlign: 'center' },
    inlineEmpty: { paddingVertical: spacing.md },
    retry: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: radii.pill, backgroundColor: colors.surface2 },
    retryText: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 14 },
    attr: { marginTop: 'auto', paddingTop: spacing.lg },
  })
