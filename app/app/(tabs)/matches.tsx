import type { ExRow, Network } from '@moonmatch/shared'
import { tasteScore } from '@moonmatch/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { Icon } from '../../src/components/Icon'
import { copy, relationshipStatus } from '../../src/copy'
import { formatSignedUsd, longAge } from '../../src/dates/money'
import { useChatted } from '../../src/matches/chattedStore'
import type { MatchEntry } from '../../src/matches/matchesStore'
import { statusLine } from '../../src/matches/relationship'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { shareVariant } from '../../src/share/ShareCard'
import { openShare } from '../../src/share/shareStore'
import { useStore } from '../../src/state/store'
import { useRefetchOnFocus } from '../../src/state/useRefetchOnFocus'
import { SellPicker } from '../../src/swap/SellPicker'
import { useSwap } from '../../src/swap/useSwap'
import { fonts, radii, spacing, type Theme, type Palette } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

const NO_CHATS: Record<string, true> = {}

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`
const pnlColor = (colors: Palette, n: number) => (n < 0 ? colors.down : colors.up)
const changeColor = (colors: Palette, n: number | null) => (n === null ? colors.muted : n < 0 ? colors.down : colors.up)

type MatchItem = MatchEntry

/** Real P&L, the only react-query data on this tab; refetched on every focus. */
function PnlHeader({ focused }: { focused: boolean }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const q = useQuery({ queryKey: ['wallet-pnl'], queryFn: () => api.walletPnl() })
  useRefetchOnFocus(focused, q.refetch)
  const data = q.data
  if (!data) return null
  const sum = (k: 'unrealizedPnlUsd' | 'realizedPnlUsd') => data.reduce((a, r) => a + (r[k] ?? 0), 0)
  const un = sum('unrealizedPnlUsd')
  const re = sum('realizedPnlUsd')
  return (
    <View style={styles.pnl}>
      <View style={styles.pnlCol}>
        <Text style={styles.pnlLabel}>{copy.matchesTab.unrealized}</Text>
        <Text style={[styles.pnlValue, { color: pnlColor(colors, un) }]}>{usd(un)}</Text>
      </View>
      <View style={styles.pnlCol}>
        <Text style={styles.pnlLabel}>{copy.matchesTab.realized}</Text>
        <Text style={[styles.pnlValue, { color: pnlColor(colors, re) }]}>{usd(re)}</Text>
      </View>
    </View>
  )
}

/** Profile / chat routes carry the mode the row belongs to, so a cross-mode row opens read-only. */
const profileHref = (mint: string, network: Network) => `/token/${mint}?network=${network}` as const
const chatHref = (mint: string, network: Network) => `/chat/${mint}?network=${network}` as const

function NewMatchBubble({ item, network, highlighted }: { item: MatchItem; network: Network; highlighted: boolean }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      testID={`new-match-${item.mint}`}
      accessibilityRole="button"
      accessibilityLabel={copy.openProfile(item.symbol)}
      onPress={() => router.push(profileHref(item.mint, network))}
      style={[styles.bubble, { borderColor: highlighted ? colors.brand : 'transparent' }]}
    >
      <Avatar name={item.symbol} uri={item.imageUrl} size={64} ring />
      <Text style={styles.bubbleText} numberOfLines={1}>
        {item.symbol}
      </Text>
    </Pressable>
  )
}

/** One closed date: opens the token profile (no longer a match there, unless it was dated again). */
function ExRowItem({ ex, network }: { ex: ExRow; network: Network }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      testID={`ex-${ex.mint}`}
      accessibilityRole="button"
      accessibilityLabel={copy.openProfile(ex.symbol)}
      onPress={() => router.push(profileHref(ex.mint, network))}
      style={styles.exRow}
    >
      <Avatar name={ex.symbol} uri={ex.imageUrl} size={40} />
      <View style={styles.mid}>
        <Text style={styles.symbol} numberOfLines={1}>
          {ex.symbol}
        </Text>
        <Text style={styles.status} numberOfLines={1}>
          {copy.matchesTab.exLine(ex.reason, longAge(ex.closedAt))}
        </Text>
      </View>
      <Text style={[styles.exPnl, { color: changeColor(colors, ex.realizedPnlUsd) }]}>
        {formatSignedUsd(ex.realizedPnlUsd)}
      </Text>
    </Pressable>
  )
}

export default function MatchesScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const storeNetwork = useStore((s) => s.network)
  const wallet = useStore((s) => s.wallet)
  const chatted = useChatted((s) => (s.wallet === wallet ? s.mints : NO_CHATS))
  const params = useLocalSearchParams<{ mint?: string; network?: string }>()
  const network: Network = params.network === 'devnet' || params.network === 'mainnet' ? params.network : storeNetwork
  const { sell } = useSwap()
  const focused = useIsFocused()
  const listRef = useRef<FlatList<MatchItem>>(null)
  const handled = useRef<string | null>(null)
  const [picker, setPicker] = useState<MatchItem | null>(null)
  /** Deep-link target whose sell picker was already answered (so it is offered once). */
  const [linkAnswered, setLinkAnswered] = useState<string | null>(null)

  // One source of truth: the matches store (reloaded on every focus); another mode's link loads read-only.
  const { items, exes, status, reload } = useNetworkMatches(network, { focused })
  const [refreshing, setRefreshing] = useState(false)
  const qc = useQueryClient()
  const newMatches = useMemo(() => items.filter((i) => !(i.mint in chatted)), [items, chatted])
  const messages = useMemo(() => items.filter((i) => i.mint in chatted), [items, chatted])
  const taste = useMemo(
    () =>
      tasteScore(
        items.map((r) => ({
          entryPriceUsd: r.entryPriceUsd ?? 0,
          currentPriceUsd: r.currentPriceUsd,
          kind: r.isSuper ? ('super' as const) : ('like' as const),
        })),
      ).score,
    [items],
  )
  const refresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([
        reload(),
        network === 'mainnet' ? qc.refetchQueries({ queryKey: ['wallet-pnl'] }) : Promise.resolve(),
      ])
    } finally {
      setRefreshing(false)
    }
  }

  // Ghosted push deep link: highlight the match, scroll to it and (Real) offer the sell picker once.
  const target = params.mint
  useEffect(() => {
    if (!target || handled.current === target) return
    if (!items.some((i) => i.mint === target)) return
    handled.current = target
    const idx = messages.findIndex((i) => i.mint === target)
    if (idx >= 0) listRef.current?.scrollToIndex?.({ index: idx, animated: true })
    else listRef.current?.scrollToOffset?.({ offset: 0, animated: true })
  }, [target, items, messages])
  const linked =
    target && network === 'mainnet' && linkAnswered !== target ? (items.find((i) => i.mint === target) ?? null) : null
  const sellTarget = picker ?? linked
  const closePicker = () => {
    setPicker(null)
    if (target) setLinkAnswered(target)
  }

  const share = (i: MatchItem) =>
    openShare({
      variant: i.changePct === null ? 'dating' : shareVariant(i.changePct),
      data: { symbol: i.symbol, imageUrl: i.imageUrl, changePct: i.changePct ?? 0, tasteScore: taste },
    })

  const header = (
    <>
      <Text style={styles.title}>{copy.matchesTab.title}</Text>
      {network === 'mainnet' ? <PnlHeader focused={focused} /> : null}
      {newMatches.length > 0 ? (
        <>
          <Text style={styles.eyebrow}>{copy.newMatches}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.newRow}>
            {newMatches.map((i) => (
              <NewMatchBubble key={i.mint} item={i} network={network} highlighted={target === i.mint} />
            ))}
          </ScrollView>
        </>
      ) : null}
      {items.length > 0 ? <Text style={styles.eyebrow}>{copy.datingSection}</Text> : null}
      {items.length > 0 && messages.length === 0 ? <Text style={styles.hint}>{copy.matchesTab.sayHi}</Text> : null}
    </>
  )

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <FlatList
        testID="matches-list"
        ref={listRef}
        data={messages}
        keyExtractor={(i) => i.mint}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
        onScrollToIndexFailed={() => {}}
        ListHeaderComponent={header}
        ListFooterComponent={
          <>
            {exes.length > 0 ? (
              <View testID="exes">
                <Text style={styles.eyebrow}>{copy.matchesTab.exes}</Text>
                {exes.map((x) => (
                  <ExRowItem key={`${x.mint}:${x.closedAt}`} ex={x} network={network} />
                ))}
              </View>
            ) : null}
            <Attribution style={styles.footer} />
          </>
        }
        ListFooterComponentStyle={styles.footerWrap}
        ListEmptyComponent={
          status === 'loading' || items.length > 0 ? undefined : (
            <View style={styles.emptyWrap}>
              <Icon name="chats-circle" size={40} color={colors.muted} />
              <Text style={styles.empty}>{status === 'error' ? copy.matchesTab.error : copy.matchesTab.empty}</Text>
            </View>
          )
        }
        renderItem={({ item: i }) => {
          const status = relationshipStatus(i.changePct)
          const ghosted = status === 'Ghosted'
          return (
            <Pressable
              testID={`message-${i.mint}`}
              accessibilityRole="button"
              accessibilityLabel={copy.messageToken(i.symbol)}
              onPress={() => router.push(chatHref(i.mint, network))}
              style={[styles.row, { borderColor: target === i.mint ? colors.brand : 'transparent' }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.openProfile(i.symbol)}
                onPress={() => router.push(profileHref(i.mint, network))}
                hitSlop={4}
              >
                {ghosted ? (
                  <View testID={`ghost-${i.mint}`} style={styles.ghost}>
                    <Icon name="ghost" size={22} color={colors.muted} />
                  </View>
                ) : (
                  <Avatar name={i.symbol} uri={i.imageUrl} size={48} ring={status === 'Still dating'} />
                )}
              </Pressable>
              <View style={styles.mid}>
                <View style={styles.nameRow}>
                  <Text style={styles.symbol} numberOfLines={1}>
                    {i.symbol}
                  </Text>
                  {i.isSuper ? <Icon name="star" size={14} color={colors.crush} weight="fill" /> : null}
                </View>
                <View style={styles.statusRow}>
                  {i.changePct !== null ? (
                    <Icon
                      name={i.changePct < 0 ? 'trend-down' : 'trend-up'}
                      size={13}
                      color={changeColor(colors, i.changePct)}
                    />
                  ) : null}
                  <Text style={[styles.status, status === 'Situationship' && { color: colors.down }]} numberOfLines={1}>
                    {statusLine(i.changePct)}
                  </Text>
                </View>
              </View>
              <View style={styles.right}>
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={copy.matchesTab.shareLabel(i.symbol)}
                    onPress={() => share(i)}
                    hitSlop={8}
                  >
                    <Icon name="share-network" size={18} color={colors.muted} />
                  </Pressable>
                  {network === 'mainnet' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={copy.matchesTab.breakUpLabel(i.symbol)}
                      onPress={() => setPicker(i)}
                      hitSlop={8}
                    >
                      <Icon name="heart-break" size={18} color={colors.down} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </Pressable>
          )
        }}
      />
      <SellPicker
        visible={sellTarget !== null}
        title={copy.sellHowMuch(sellTarget?.symbol ?? '')}
        onCancel={closePicker}
        onPick={(p) => {
          const t = sellTarget
          closePicker()
          // A 100% sell removes the match from the store inside useSwap.sell; a cross-mode list reloads.
          if (t)
            void sell(t.mint, p, t.symbol).then((sold) => {
              if (sold && network !== storeNetwork) void reload()
            })
        }}
      />
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    list: { paddingBottom: spacing.md, flexGrow: 1 },
    title: { ...typography.title, paddingHorizontal: 20, paddingTop: spacing.md, paddingBottom: spacing.sm },
    eyebrow: { ...typography.eyebrow, paddingHorizontal: 20, paddingTop: spacing.md, paddingBottom: spacing.sm },
    hint: { ...typography.muted, paddingHorizontal: 20, paddingVertical: spacing.sm },
    newRow: { paddingHorizontal: 14, gap: 6 },
    bubble: { alignItems: 'center', gap: 6, width: 80, paddingVertical: 6, borderRadius: radii.md, borderWidth: 2 },
    bubbleText: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 12, maxWidth: 72 },
    emptyWrap: { alignItems: 'center', gap: 12, paddingTop: spacing.xl, paddingHorizontal: spacing.lg },
    empty: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15, textAlign: 'center' },
    // The footer fills the rest of the list: Exes sit right after Dating, the attribution at the bottom.
    footerWrap: { flexGrow: 1 },
    footer: { paddingVertical: spacing.md, marginTop: 'auto' },
    pnl: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      padding: spacing.md,
      marginHorizontal: 14,
      marginBottom: spacing.xs,
    },
    pnlCol: { flex: 1 },
    pnlLabel: { ...typography.eyebrow },
    pnlValue: { fontFamily: fonts.display, fontSize: 22, marginTop: 4 },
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
    ghost: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0.6,
    },
    mid: { flex: 1, minWidth: 0, gap: 3 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    symbol: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, flexShrink: 1 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    status: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, flexShrink: 1 },
    right: { alignItems: 'flex-end' },
    actions: { flexDirection: 'row', gap: 14 },
    exRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginHorizontal: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    exPnl: { fontFamily: fonts.uiBold, fontSize: 14 },
  })
