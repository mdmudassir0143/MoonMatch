import type { Flag, TokenCard as TokenCardData } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { memo, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { api } from '../api'
import type { ChartPoint } from '../api/client'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { useNotTradable } from '../swap/caches'
import { colors, fonts, radii, typography } from '../theme'
import { isVerified, metaLead, orderedFlags, top10IsRed } from './cardFacts'
import { formatCount, formatPrice, formatSincePct, shortWallet } from './format'
import { PhotoPager } from './PhotoPager'
import { Sparkline } from './Sparkline'

interface Props {
  card: TokenCardData
  chart: ChartPoint[]
  /** Already matched on this network: shows a small "Matched" pill. */
  matched?: boolean
  /** Tap on the name / meta line → token profile. */
  onOpen?: () => void
}

/** Flags page: at most this many rows, then "+N more". */
export const MAX_FLAG_ROWS = 5
/** Admirers page: the top wallets shown. */
export const TOP_WALLETS = 3
/** The round token image's share of the photo area (the blurred copy fills the rest). */
const ROUND_SHARE = 0.84
const HOLDERS_STALE_MS = 5 * 60_000

const changeColor = (p: number | null) =>
  p === null || !Number.isFinite(p) ? colors.muted : p >= 0 ? colors.up : colors.down

export const TokenCard = memo(function TokenCard({ card, chart, matched, onOpen }: Props) {
  const notTradable = useNotTradable(card.mint)
  const change = card.change24hPct
  const pages = [
    <PhotoPage key="photo" card={card} />,
    <ChartPage key="chart" card={card} chart={chart} />,
    <FlagsPage key="flags" card={card} />,
    <AdmirersPage key="admirers" card={card} />,
  ]
  return (
    <View style={styles.card}>
      <View style={styles.photo}>
        <PhotoPager pages={pages} />
        {matched ? (
          <View style={styles.matched} pointerEvents="none">
            <Icon name="heart" weight="fill" size={12} color={colors.brand} />
            <Text style={styles.matchedText}>{copy.matched}</Text>
          </View>
        ) : null}
      </View>

      <Pressable
        onPress={onOpen}
        disabled={!onOpen}
        accessibilityRole="button"
        accessibilityLabel={copy.openProfile(card.symbol)}
        style={styles.bottom}
      >
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {card.symbol}
          </Text>
          {isVerified(card) ? (
            <View accessible accessibilityLabel={copy.verified}>
              <Icon name="seal-check" size={20} color={colors.crush} />
            </View>
          ) : null}
          <View style={styles.grow} />
          {notTradable ? (
            <View style={styles.notTradable}>
              <Text style={styles.notTradableText}>{copy.notTradable}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {`${metaLead(card)} · `}
          <Text style={[styles.metaChange, { color: changeColor(change) }]}>{formatSincePct(change)}</Text>
        </Text>
      </Pressable>
    </View>
  )
})

/** Page 1: the whole token image, round, over a blurred and darkened copy of itself; an initial when there is none. */
function PhotoPage({ card }: { card: TokenCardData }) {
  const [size, setSize] = useState(0)
  const [failedUri, setFailedUri] = useState<string | null>(null)
  const uri = card.imageUrl && card.imageUrl !== failedUri ? card.imageUrl : null
  const name = card.symbol || card.name || '?'
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize(Math.round(Math.min(width, height) * ROUND_SHARE))
  }
  const round = { width: size, height: size, borderRadius: size / 2 }
  return (
    <View testID="photo-page" style={styles.photoPage} onLayout={onLayout}>
      {uri ? (
        <>
          <Image
            testID="photo-blur"
            source={{ uri }}
            style={styles.blur}
            contentFit="cover"
            blurRadius={40}
            accessible={false}
          />
          <View style={styles.dim} />
        </>
      ) : null}
      {size > 0 && uri ? (
        <Image
          testID="photo-round"
          source={{ uri }}
          style={round}
          contentFit="cover"
          accessibilityLabel={card.name || name}
          onError={() => setFailedUri(uri)}
        />
      ) : null}
      {size > 0 && !uri ? (
        <View testID="photo-initial" style={[styles.initialCircle, round]}>
          <Text style={[styles.initial, { fontSize: Math.round(size * 0.4) }]}>
            {name.trim().charAt(0).toUpperCase() || '?'}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

/** Page 2: price, 24h change, one clean line. */
function ChartPage({ card, chart }: { card: TokenCardData; chart: ChartPoint[] }) {
  const [height, setHeight] = useState(0)
  return (
    <View style={styles.page}>
      <Text style={styles.label}>{copy.cardPages.price}</Text>
      <View style={styles.priceRow}>
        <Text style={styles.big} numberOfLines={1} adjustsFontSizeToFit>
          {formatPrice(card.priceUsd)}
        </Text>
        <Text style={[styles.priceChange, { color: changeColor(card.change24hPct) }]}>
          {formatSincePct(card.change24hPct)}
        </Text>
      </View>
      {card.rwa ? <Text style={styles.rwa}>{copy.cardPages.rwa(card.rwa.issuer, card.rwa.premiumPct)}</Text> : null}
      <View style={styles.chartFill} onLayout={(e) => setHeight(Math.floor(e.nativeEvent.layout.height))}>
        {height > 0 ? <Sparkline points={chart} height={height} /> : null}
      </View>
    </View>
  )
}

const flagIcon = (f: Flag): { name: IconName; color: string } =>
  f.tone === 'red'
    ? { name: 'flag', color: colors.down }
    : f.tone === 'green'
      ? { name: 'check', color: colors.up }
      : { name: f.id === 'bonding_curve' ? 'hourglass' : 'info', color: colors.muted }

/** Page 3: a plain list, red flags first, then green. */
function FlagsPage({ card }: { card: TokenCardData }) {
  const flags = orderedFlags(card)
  const shown = flags.slice(0, MAX_FLAG_ROWS)
  const more = flags.length - shown.length
  return (
    <View style={styles.page}>
      <Text style={styles.label}>{copy.cardPages.flags}</Text>
      <View style={styles.list}>
        {flags.length === 0 ? <Text style={styles.flagMuted}>{copy.cardPages.noFlags}</Text> : null}
        {shown.map((f, i) => {
          const icon = flagIcon(f)
          return (
            <View key={`${f.id}-${i}`} style={styles.flagRow}>
              <Icon name={icon.name} size={16} color={icon.color} />
              <Text style={styles.flagText} numberOfLines={2}>
                {f.label}
              </Text>
            </View>
          )
        })}
        {more > 0 ? <Text style={styles.flagMuted}>{copy.cardPages.more(more)}</Text> : null}
      </View>
    </View>
  )
}

/** Page 4: how many holders, how concentrated, the top wallets (fetched when the page opens). */
function AdmirersPage({ card }: { card: TokenCardData }) {
  const q = useQuery({
    queryKey: ['holders', card.mint],
    queryFn: () => api.holders(card.mint),
    staleTime: HOLDERS_STALE_MS,
  })
  const top = (q.data?.holders ?? []).slice(0, TOP_WALLETS)
  const top10 = card.top10Pct === null || !Number.isFinite(card.top10Pct) ? 'n/a' : `${Math.round(card.top10Pct)}%`
  return (
    <View style={styles.page}>
      <Text style={styles.label}>{copy.cardPages.admirers}</Text>
      <Text style={styles.big}>{formatCount(card.holders)}</Text>
      <Text style={styles.top10}>
        {`${copy.cardPages.top10} `}
        <Text style={[styles.top10Value, top10IsRed(card) && { color: colors.down }]}>{top10}</Text>
      </Text>
      <View style={styles.list}>
        {top.map((h) => {
          const pct = h.pct !== null && Number.isFinite(h.pct) ? Math.max(0, Math.min(100, h.pct)) : null
          return (
            <View key={h.address} style={styles.walletRow} testID="admirer-row">
              <Text style={styles.wallet}>{shortWallet(h.address)}</Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${pct ?? 0}%` }]} />
              </View>
              <Text style={styles.walletPct}>{pct === null ? 'n/a' : `${Math.round(pct)}%`}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: radii.card, backgroundColor: colors.surface, overflow: 'hidden' },
  photo: { flex: 1 },
  photoPage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blur: { position: 'absolute', top: -30, left: -30, right: -30, bottom: -30 },
  // Brightness about 0.75: a flat black veil (no gradient).
  dim: { ...(StyleSheet.absoluteFill as object), backgroundColor: 'rgba(0,0,0,0.25)' },
  initialCircle: { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.display, color: colors.text, includeFontPadding: false },
  page: { flex: 1, paddingTop: 30, paddingHorizontal: 18, paddingBottom: 16 },
  label: { ...typography.eyebrow, fontSize: 11 },
  big: { ...typography.display, fontSize: 34, lineHeight: 40, marginTop: 6, flexShrink: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  priceChange: { fontFamily: fonts.uiBold, fontSize: 15 },
  rwa: { fontFamily: fonts.uiSemiBold, fontSize: 12, color: colors.warn, marginTop: 2 },
  chartFill: { flex: 1, marginTop: 14 },
  list: { marginTop: 10 },
  flagRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  flagText: { fontFamily: fonts.ui, fontSize: 13, color: colors.text, flex: 1 },
  flagMuted: { fontFamily: fonts.ui, fontSize: 13, color: colors.muted, paddingVertical: 9 },
  top10: { fontFamily: fonts.ui, fontSize: 12, color: colors.muted, marginTop: 2 },
  top10Value: { fontFamily: fonts.uiSemiBold, color: colors.text },
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  wallet: { fontFamily: fonts.mono, fontSize: 12, color: colors.muted, width: 92 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.crush },
  walletPct: { fontFamily: fonts.uiSemiBold, fontSize: 12, color: colors.text, width: 40, textAlign: 'right' },
  matched: {
    position: 'absolute',
    top: 22,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  matchedText: { fontFamily: fonts.uiBold, fontSize: 11, color: colors.text },
  bottom: { paddingHorizontal: 16, paddingVertical: 14, backgroundColor: colors.surface },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...typography.display, fontSize: 26, lineHeight: 30, flexShrink: 1 },
  grow: { flex: 1 },
  notTradable: {
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  notTradableText: { fontFamily: fonts.uiBold, fontSize: 11, color: colors.down },
  meta: { fontFamily: fonts.ui, fontSize: 12, color: colors.muted, marginTop: 6 },
  metaChange: { fontFamily: fonts.uiSemiBold },
})
