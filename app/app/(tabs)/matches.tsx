import type { Network } from '@moonmatch/shared'
import { tasteScore } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Modal, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { MainnetOnly } from '../../src/components/MainnetOnly'
import { formatChip, formatPrice } from '../../src/deck/format'
import { groupByMint, type MatchItem } from '../../src/deck/matchRows'
import { shareVariant } from '../../src/share/ShareCard'
import { openShare } from '../../src/share/shareStore'
import { useStore } from '../../src/state/store'
import { useSwap } from '../../src/swap/useSwap'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

export const EMPTY_MATCHES = 'No matches yet — swipe right on something you like'
const PERCENTS = [25, 50, 100] as const

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`
const pnlColor = (n: number) => (n < 0 ? colors.red : colors.green)

function PnlHeader() {
  const q = useQuery({ queryKey: ['wallet-pnl'], queryFn: () => api.walletPnl() })
  if (!q.data) return null
  const sum = (k: 'unrealizedPnlUsd' | 'realizedPnlUsd') => q.data.reduce((a, r) => a + (r[k] ?? 0), 0)
  const un = sum('unrealizedPnlUsd')
  const re = sum('realizedPnlUsd')
  return (
    <View style={styles.pnl}>
      <View style={styles.pnlCol}>
        <Text style={styles.pnlLabel}>Unrealized</Text>
        <Text style={[styles.pnlValue, { color: pnlColor(un) }]}>{usd(un)}</Text>
      </View>
      <View style={styles.pnlCol}>
        <Text style={styles.pnlLabel}>Realized</Text>
        <Text style={[styles.pnlValue, { color: pnlColor(re) }]}>{usd(re)}</Text>
      </View>
    </View>
  )
}

export default function MatchesScreen() {
  const storeNetwork = useStore((s) => s.network)
  const params = useLocalSearchParams<{ mint?: string; network?: string }>()
  const network: Network = params.network === 'devnet' || params.network === 'mainnet' ? params.network : storeNetwork
  const { sell } = useSwap()
  const listRef = useRef<FlatList<MatchItem>>(null)
  const handled = useRef<string | null>(null)
  const [picker, setPicker] = useState<MatchItem | null>(null)

  const q = useQuery({ queryKey: ['matches', network], queryFn: () => api.matches(network) })
  const items = useMemo(() => groupByMint(q.data?.matches ?? []), [q.data])
  const taste = useMemo(
    () =>
      tasteScore(
        (q.data?.matches ?? []).map((r) => ({
          entryPriceUsd: r.entryPriceUsd,
          currentPriceUsd: r.currentPriceUsd,
          kind: r.kind,
        })),
      ).score,
    [q.data],
  )

  const target = params.mint
  useEffect(() => {
    if (!target || handled.current === target) return
    const idx = items.findIndex((i) => i.mint === target)
    if (idx < 0) return
    handled.current = target
    listRef.current?.scrollToIndex?.({ index: idx, animated: true })
    if (network === 'mainnet') setPicker(items[idx])
  }, [target, items, network])

  const share = (i: MatchItem) =>
    openShare({
      variant: i.changePct === null ? 'dating' : shareVariant(i.changePct),
      data: { symbol: i.symbol, imageUrl: i.imageUrl, changePct: i.changePct ?? 0, tasteScore: taste },
    })

  const sellButton = (i: MatchItem) => (
    <Pressable onPress={() => setPicker(i)} style={[styles.btn, styles.sell]}>
      <Text style={styles.btnText}>Sell</Text>
    </Pressable>
  )

  return (
    <SafeAreaView style={styles.root}>
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(i) => i.mint}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={async () => {
              await q.refetch()
            }}
            tintColor={colors.green}
          />
        }
        onScrollToIndexFailed={() => {}}
        ListHeaderComponent={network === 'mainnet' ? <PnlHeader /> : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            <Attribution />
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? undefined : (
            <Text style={styles.empty}>{q.isError ? "Couldn't load matches" : EMPTY_MATCHES}</Text>
          )
        }
        renderItem={({ item: i }) => (
          <Pressable
            onPress={() => router.push(`/token/${i.mint}` as never)}
            style={[styles.row, target === i.mint && styles.highlight]}
          >
            {i.imageUrl ? (
              <Image source={{ uri: i.imageUrl }} style={styles.img} />
            ) : (
              <View style={[styles.img, styles.imgFallback]} />
            )}
            <View style={styles.mid}>
              <Text style={styles.symbol}>{i.symbol}</Text>
              <Text style={styles.price}>{`Matched at ${formatPrice(i.entryPriceUsd)}`}</Text>
              <Text style={styles.price}>{`Now ${formatPrice(i.currentPriceUsd)}`}</Text>
              <View style={styles.actions}>
                <Pressable onPress={() => router.push(`/chat/${i.mint}` as never)} style={styles.btn}>
                  <Text style={styles.btnText}>Talk 💬</Text>
                </Pressable>
                <Pressable onPress={() => share(i)} style={styles.btn}>
                  <Text style={styles.btnText}>Share</Text>
                </Pressable>
                {network === 'mainnet' ? sellButton(i) : <MainnetOnly network={network}>{sellButton(i)}</MainnetOnly>}
              </View>
            </View>
            {i.changePct !== null ? (
              <Text style={[styles.chip, { color: i.changePct < 0 ? colors.red : colors.green }]}>
                {formatChip(i.changePct)}
              </Text>
            ) : null}
            {i.isSuper ? <Text style={styles.star}>⭐</Text> : null}
          </Pressable>
        )}
      />
      <Modal transparent animationType="fade" visible={picker !== null} onRequestClose={() => setPicker(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{`Sell ${picker?.symbol ?? ''}`}</Text>
            <View style={styles.actions}>
              {PERCENTS.map((p) => (
                <Pressable
                  key={p}
                  style={[styles.btn, styles.sell]}
                  onPress={() => {
                    const t = picker
                    setPicker(null)
                    if (t) void sell(t.mint, p, t.symbol)
                  }}
                >
                  <Text style={styles.btnText}>{`${p}%`}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setPicker(null)}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  empty: { color: colors.textDim, fontSize: fontSizes.md, textAlign: 'center', marginTop: spacing.xl },
  footer: { alignItems: 'center', paddingVertical: spacing.md },
  pnl: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  pnlCol: { flex: 1 },
  pnlLabel: { color: colors.textDim, fontSize: fontSizes.xs },
  pnlValue: { fontSize: fontSizes.lg, fontWeight: '800' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  highlight: { borderColor: colors.primary, borderWidth: 2 },
  img: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt },
  imgFallback: { borderWidth: 1, borderColor: colors.border },
  mid: { flex: 1, gap: 2 },
  symbol: { color: colors.text, fontSize: fontSizes.md, fontWeight: '800' },
  price: { color: colors.textDim, fontSize: fontSizes.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs },
  btn: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  sell: { backgroundColor: colors.primary },
  btnText: { color: colors.text, fontSize: fontSizes.xs, fontWeight: '700' },
  chip: { fontSize: fontSizes.md, fontWeight: '800' },
  star: { position: 'absolute', top: 6, right: 8, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(11,11,18,0.8)', justifyContent: 'center', padding: spacing.lg },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  sheetTitle: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '800' },
  cancel: { color: colors.textDim, fontSize: fontSizes.sm, padding: spacing.sm },
})
