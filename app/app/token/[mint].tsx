import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Polyline } from 'react-native-svg'
import { api, type ChartPoint, type Holder, type SmartMoney, type Trade } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { cacheCard, getCachedCard, useDismissed } from '../../src/deck/cardCache'
import { FlagChip } from '../../src/deck/FlagChip'
import { formatPrice, relativeAge } from '../../src/deck/format'
import { sparklinePath } from '../../src/deck/Sparkline'
import { TokenCard } from '../../src/deck/TokenCard'
import { useSwipeActions } from '../../src/deck/useSwipeActions'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

const TFS = [
  { label: '1H', tf: 'minute' },
  { label: '1D', tf: 'hour' },
  { label: '7D', tf: 'day' },
] as const

export const shortAddress = (a: string) => (a.length > 9 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a)

type Section<T> = { status: 'loading' | 'ready' | 'error'; data: T | null; reload: () => void }

/** Loads one independent section; errors stay local and offer a retry. */
function useSection<T>(load: () => Promise<T>, deps: unknown[], enabled = true): Section<T> {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data: T | null }>({
    status: 'loading',
    data: null,
  })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let live = true
    setState((s) => ({ status: 'loading', data: s.data }))
    load().then(
      (data) => live && setState({ status: 'ready', data }),
      () => live && setState({ status: 'error', data: null }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled])
  return { ...state, reload: () => setNonce((n) => n + 1) }
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>{title}</Text>
      {children}
    </View>
  )
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeleton} />
      ))}
    </View>
  )
}

function SectionError({ onRetry, what }: { onRetry: () => void; what: string }) {
  return (
    <View style={styles.errorRow}>
      <Text style={styles.dim}>{`Couldn't load ${what}`}</Text>
      <Pressable onPress={onRetry} style={styles.retry} accessibilityLabel={`Retry ${what}`}>
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  )
}

function BigChart({ points }: { points: ChartPoint[] }) {
  const W = 320
  const H = 160
  const { points: pts, up } = sparklinePath(points, W, H)
  const closes = points.map((p) => p.c)
  const empty = points.length < 2
  return (
    <View>
      <Text style={styles.axis}>{empty ? ' ' : formatPrice(Math.max(...closes))}</Text>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Polyline
          points={pts}
          fill="none"
          stroke={empty ? colors.border : up ? colors.green : colors.red}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={empty ? '4 6' : undefined}
        />
      </Svg>
      <Text style={styles.axis}>{empty ? 'No chart data' : formatPrice(Math.min(...closes))}</Text>
    </View>
  )
}

const smartColor = (v: SmartMoney['verdict']) =>
  v === 'in' ? colors.green : v === 'exited' ? colors.red : v === 'split' ? colors.info : colors.textDim

export default function TokenDetail() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const [card, setCard] = useState<TokenCardData | null>(() => getCachedCard(mint) ?? null)
  const [cardError, setCardError] = useState(false)
  const [tfIdx, setTfIdx] = useState(1)
  const [busy, setBusy] = useState(false)
  const { onSwipe } = useSwipeActions()

  const loadCard = useCallback(() => {
    setCardError(false)
    api.token(mint).then(
      (fresh) =>
        setCard((prev) => {
          // The Worker always returns the 'fresh' deck and may lack the RWA premium; keep the deck's.
          const merged = prev?.rwa && !fresh.rwa ? { ...fresh, deck: prev.deck, rwa: prev.rwa } : fresh
          cacheCard(merged)
          return merged
        }),
      () => setCardError(true),
    )
  }, [mint])
  useEffect(loadCard, [loadCard])

  const pool = card?.poolAddress
  const chart = useSection(() => api.chart(mint, pool as string, TFS[tfIdx].tf), [mint, pool, tfIdx], !!pool)
  const smart = useSection(() => api.smartMoney(mint), [mint])
  const holders = useSection(() => api.holders(mint), [mint])
  const trades = useSection(() => api.trades(mint), [mint])

  const act = useCallback(
    async (dir: 'left' | 'right') => {
      if (!card || busy) return
      setBusy(true)
      try {
        const outcome = await onSwipe(card, dir).catch(() => 'return' as const)
        if (outcome === 'advance') {
          useDismissed.getState().dismiss(card.mint)
          router.back()
        }
      } finally {
        setBusy(false)
      }
    },
    [card, busy, onSwipe],
  )

  const points = chart.data?.points ?? []
  const sm = smart.data

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Text style={styles.back}>‹</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {card ? (
          <View style={styles.header}>
            <TokenCard card={card} chart={points} />
          </View>
        ) : cardError ? (
          <SectionError what="token" onRetry={loadCard} />
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}

        <Block title="Chart">
          <View style={styles.tfRow}>
            {TFS.map((t, i) => (
              <Pressable key={t.label} onPress={() => setTfIdx(i)} style={[styles.tf, i === tfIdx && styles.tfActive]}>
                <Text style={[styles.tfText, i === tfIdx && { color: colors.primaryText }]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          {chart.status === 'error' ? (
            <SectionError what="chart" onRetry={chart.reload} />
          ) : chart.status === 'loading' && !chart.data ? (
            <Skeleton rows={1} />
          ) : (
            <BigChart points={points} />
          )}
        </Block>

        {card && card.flags.length > 0 ? (
          <Block title="Flags">
            <View style={{ gap: spacing.sm }}>
              {card.flags.map((f, i) => (
                <FlagChip key={`${f.id}-${i}`} flag={f} />
              ))}
            </View>
          </Block>
        ) : null}

        <Block title="Smart money">
          {smart.status === 'error' ? (
            <SectionError what="smart money" onRetry={smart.reload} />
          ) : smart.status === 'loading' && !sm ? (
            <Skeleton rows={1} />
          ) : sm && sm.verdict !== 'unknown' ? (
            <Text style={[styles.smart, { color: smartColor(sm.verdict) }]}>{sm.label}</Text>
          ) : (
            <Text style={styles.dim}>Smart money data unavailable</Text>
          )}
        </Block>

        <Block title="Top holders">
          {holders.status === 'error' ? (
            <SectionError what="holders" onRetry={holders.reload} />
          ) : holders.status === 'loading' && !holders.data ? (
            <Skeleton />
          ) : (holders.data?.holders ?? []).length === 0 ? (
            <Text style={styles.dim}>No holder data</Text>
          ) : (
            (holders.data?.holders ?? []).slice(0, 10).map((h: Holder, i) => (
              <View key={`${h.address}-${i}`} style={styles.row}>
                <Text style={styles.mono}>{shortAddress(h.address)}</Text>
                {h.label ? <Text style={styles.label}>{h.label}</Text> : null}
                <Text style={styles.rowEnd}>{h.pct === null ? 'n/a' : `${h.pct.toFixed(1)}%`}</Text>
              </View>
            ))
          )}
        </Block>

        <Block title="Latest trades">
          {trades.status === 'error' ? (
            <SectionError what="trades" onRetry={trades.reload} />
          ) : trades.status === 'loading' && !trades.data ? (
            <Skeleton />
          ) : (trades.data?.trades ?? []).length === 0 ? (
            <Text style={styles.dim}>No recent trades</Text>
          ) : (
            (trades.data?.trades ?? []).slice(0, 20).map((t: Trade, i) => {
              const buy = t.side === 'buy'
              return (
                <View key={`${t.t}-${i}`} style={styles.row}>
                  <Text style={styles.dim}>{relativeAge(t.t) ?? 'n/a'}</Text>
                  <Text style={[styles.side, { color: buy ? colors.green : colors.red }]}>{t.side}</Text>
                  <Text style={styles.text}>{t.usd === null ? 'n/a' : `$${t.usd.toFixed(2)}`}</Text>
                  <Text style={[styles.mono, styles.rowEnd]}>{shortAddress(t.wallet)}</Text>
                </View>
              )
            })
          )}
        </Block>

        <View style={styles.attr}>
          <Attribution />
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <Pressable
          style={[styles.btn, styles.btnPass, busy && styles.off]}
          disabled={!card || busy}
          onPress={() => act('left')}
        >
          <Text style={[styles.btnText, { color: colors.red }]}>Pass</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnTalk]} disabled={!card} onPress={() => router.push(`/chat/${mint}`)}>
          <Text style={styles.btnText}>Talk to me 💬</Text>
        </Pressable>
        <Pressable
          style={[styles.btn, styles.btnLike, busy && styles.off]}
          disabled={!card || busy}
          onPress={() => act('right')}
        >
          <Text style={[styles.btnText, { color: colors.green }]}>Like</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBar: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  back: { color: colors.text, fontSize: 32, lineHeight: 34 },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  header: { height: 460 },
  block: { backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  blockTitle: { color: colors.text, fontSize: fontSizes.md, fontWeight: '800' },
  tfRow: { flexDirection: 'row', gap: spacing.sm },
  tf: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  tfActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tfText: { color: colors.textDim, fontWeight: '700' },
  axis: { color: colors.textDim, fontSize: fontSizes.xs },
  skeleton: { height: 24, borderRadius: radii.sm, backgroundColor: colors.surfaceAlt },
  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  retry: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  retryText: { color: colors.primary, fontWeight: '800' },
  dim: { color: colors.textDim, fontSize: fontSizes.sm },
  text: { color: colors.text, fontSize: fontSizes.sm },
  smart: { fontSize: fontSizes.md, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mono: { color: colors.text, fontSize: fontSizes.sm, fontFamily: 'monospace' },
  label: { color: colors.info, fontSize: fontSizes.xs, fontWeight: '700', flex: 1 },
  rowEnd: { marginLeft: 'auto', color: colors.text, fontSize: fontSizes.sm, fontWeight: '700' },
  side: { fontSize: fontSizes.sm, fontWeight: '800', textTransform: 'uppercase', width: 40 },
  attr: { alignItems: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  btn: { flex: 1, borderRadius: radii.pill, paddingVertical: spacing.md, alignItems: 'center', borderWidth: 2 },
  btnPass: { borderColor: colors.red, backgroundColor: colors.surface },
  btnLike: { borderColor: colors.green, backgroundColor: colors.surface },
  btnTalk: { borderColor: colors.primary, backgroundColor: colors.primary, flex: 1.6 },
  btnText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  off: { opacity: 0.5 },
})
