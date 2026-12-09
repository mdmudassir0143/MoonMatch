import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { memo, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { api } from '../api'
import type { ChartPoint } from '../api/client'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { useNotTradable } from '../swap/caches'
import { fonts, radii, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { isVerified, metaLead, top10IsRed } from './cardFacts'
import { admirerDonut, arcPath, priceStats, safetyTiles, type SafetyTile, type TileStatus } from './cardPages'
import { formatCount, formatPrice, formatSincePct } from './format'
import { GtScoreSheet } from './GtScoreSheet'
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

/** The round token image's share of the photo area (the blurred copy fills the rest). */
const ROUND_SHARE = 0.84
const HOLDERS_STALE_MS = 5 * 60_000

const changeColor = (colors: Palette, p: number | null) =>
  p === null || !Number.isFinite(p) ? colors.muted : p >= 0 ? colors.up : colors.down

export const TokenCard = memo(function TokenCard({ card, chart, matched, onOpen }: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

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
        <PhotoPager pages={pages} photoFirst={!!card.imageUrl} />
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
          <Text style={[styles.metaChange, { color: changeColor(colors, change) }]}>{formatSincePct(change)}</Text>
        </Text>
      </Pressable>
    </View>
  )
})

/** Page 1: the whole token image, round, over a blurred and darkened copy of itself; an initial when there is none. */
function PhotoPage({ card }: { card: TokenCardData }) {
  const styles = useThemedStyles(makeStyles)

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
    <View testID="photo-page" style={styles.photoPage} onLayout={onLayout} pointerEvents="none">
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

/** Page 2: price, a 24h change pill, the 24h line with a flat tint under it, then high, low and volume. */
function ChartPage({ card, chart }: { card: TokenCardData; chart: ChartPoint[] }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const [box, setBox] = useState({ width: 0, height: 0 })
  const change = card.change24hPct
  const known = change !== null && Number.isFinite(change)
  const tint = changeColor(colors, change)
  const stats = priceStats(chart, card.volume24hUsd)
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setBox({ width: Math.floor(width), height: Math.floor(height) })
  }
  return (
    <View style={styles.page} pointerEvents="none">
      <Text style={styles.label}>{copy.cardPages.price}</Text>
      <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
        {formatPrice(card.priceUsd)}
      </Text>
      <View style={styles.pillRow}>
        <View
          testID="change-pill"
          style={[
            styles.pill,
            { backgroundColor: !known ? colors.surface2 : change >= 0 ? colors.upTint : colors.downTint },
          ]}
        >
          {known ? <Icon name={change >= 0 ? 'trend-up' : 'trend-down'} size={12} color={tint} /> : null}
          <Text style={[styles.pillText, { color: tint }]}>{formatSincePct(change, { unsigned: true })}</Text>
        </View>
      </View>
      {card.rwa ? <Text style={styles.rwa}>{copy.cardPages.rwa(card.rwa.issuer, card.rwa.premiumPct)}</Text> : null}
      <View style={styles.chartFill} onLayout={onLayout} testID="chart-fill">
        {box.height > 0 && box.width > 0 ? (
          <Sparkline points={chart} width={box.width} height={box.height} area />
        ) : null}
      </View>
      <View style={styles.stats}>
        <Stat id="high" label={copy.cardPages.high} value={stats.high} />
        <Stat id="low" label={copy.cardPages.low} value={stats.low} />
        <Stat id="volume" label={copy.cardPages.volume} value={stats.volume} />
      </View>
    </View>
  )
}

function Stat({ id, label, value }: { id: string; label: string; value: string }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.stat} testID={`stat-${id}`}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, value === 'n/a' && { color: colors.muted }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  )
}

const TILE_ICON = (colors: Palette): Record<TileStatus, { name: IconName; color: string }> => ({
  pass: { name: 'check-circle', color: colors.up },
  fail: { name: 'x-circle', color: colors.down },
  warn: { name: 'warning-circle', color: colors.warn },
  na: { name: 'question', color: colors.muted },
})

/** Page 3: the same six safety tiles on every token, two per row. */
function FlagsPage({ card }: { card: TokenCardData }) {
  const styles = useThemedStyles(makeStyles)

  const [gtInfo, setGtInfo] = useState(false)
  const tiles = safetyTiles(card)
  const rows = [tiles.slice(0, 2), tiles.slice(2, 4), tiles.slice(4, 6)]
  return (
    <View style={styles.page} pointerEvents="box-none">
      <View pointerEvents="none">
        <Text style={styles.label}>{copy.cardPages.safety}</Text>
      </View>
      <View style={styles.tiles} pointerEvents="box-none">
        {rows.map((row, i) => (
          <View key={i} style={styles.tileRow} pointerEvents="box-none">
            {row.map((t) => (
              <SafetyTileView key={t.id} tile={t} onInfo={t.id === 'gt' ? () => setGtInfo(true) : undefined} />
            ))}
          </View>
        ))}
      </View>
      <GtScoreSheet visible={gtInfo} onClose={() => setGtInfo(false)} />
    </View>
  )
}

/** One tile: status icon, small label, value. Display-only views ignore touches so taps still page the card. */
function SafetyTileView({ tile, onInfo }: { tile: SafetyTile; onInfo?: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const icon = TILE_ICON(colors)[tile.status]
  const valueColor = tile.status === 'fail' ? colors.down : tile.status === 'na' ? colors.muted : colors.text
  return (
    <View style={styles.tile} testID={`tile-${tile.id}`} pointerEvents={onInfo ? 'box-none' : 'none'}>
      <View pointerEvents="none" testID={`tile-${tile.id}-${tile.status}`}>
        <Icon name={icon.name} size={20} color={icon.color} />
      </View>
      <View pointerEvents="box-none">
        <View style={styles.tileLabelRow} pointerEvents="box-none">
          <View pointerEvents="none" style={styles.shrink}>
            <Text style={styles.tileLabel} numberOfLines={1}>
              {tile.label}
            </Text>
          </View>
          {onInfo ? (
            <Pressable
              onPress={onInfo}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={copy.gtInfo.open}
              style={styles.infoButton}
            >
              <Icon name="info" size={10} color={colors.text} />
            </Pressable>
          ) : null}
        </View>
        <View pointerEvents="none">
          <Text style={[styles.tileValue, { color: valueColor }]} numberOfLines={1}>
            {tile.value}
            {tile.suffix ? <Text style={styles.tileSuffix}>{tile.suffix}</Text> : null}
          </Text>
        </View>
      </View>
    </View>
  )
}

const DONUT = 132
const DONUT_STROKE = 18

/** Page 4: a donut of who holds the supply with the holder count inside, the top 10 share, then the legend. */
function AdmirersPage({ card }: { card: TokenCardData }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const q = useQuery({
    queryKey: ['holders', card.mint],
    queryFn: () => api.holders(card.mint),
    staleTime: HOLDERS_STALE_MS,
  })
  const { slices, legend } = admirerDonut(q.data?.holders ?? null, card.top10Pct, colors)
  const top10 = card.top10Pct === null || !Number.isFinite(card.top10Pct) ? 'n/a' : `${Math.round(card.top10Pct)}%`
  const red = top10IsRed(card)
  const r = (DONUT - DONUT_STROKE) / 2
  const arcs = slices.reduce<{ from: number; items: { key: string; d: string; color: string }[] }>(
    (acc, sl) => {
      const to = acc.from + sl.pct / 100
      const d = arcPath(DONUT / 2, DONUT / 2, r, acc.from, to)
      return { from: to, items: d ? [...acc.items, { key: sl.key, d, color: sl.color }] : acc.items }
    },
    { from: 0, items: [] },
  ).items
  return (
    <View style={styles.page} pointerEvents="none">
      <Text style={styles.label}>{copy.cardPages.admirers}</Text>
      <View style={styles.donut} testID="admirers-donut">
        <Svg width={DONUT} height={DONUT}>
          {arcs.map((a) => (
            <Path
              key={a.key}
              testID={`donut-${a.key}`}
              d={a.d}
              stroke={a.color}
              strokeWidth={DONUT_STROKE}
              fill="none"
            />
          ))}
        </Svg>
        <View style={styles.donutCentre}>
          <Text style={styles.holders} numberOfLines={1} adjustsFontSizeToFit>
            {formatCount(card.holders)}
          </Text>
          <Text style={styles.holdersLabel}>{copy.cardPages.holders}</Text>
        </View>
      </View>
      <View style={[styles.top10Strip, red && styles.top10StripRed]} testID="top10-strip">
        <Text style={styles.top10}>{copy.cardPages.top10}</Text>
        <Text style={[styles.top10Value, red && { color: colors.down }]}>{top10}</Text>
      </View>
      <View style={styles.legend}>
        {legend.map((row) => (
          <View key={row.key} style={styles.legendRow} testID={row.mono ? 'admirer-row' : 'admirer-else'}>
            <View style={[styles.legendDot, { backgroundColor: row.color }]} />
            <Text style={[styles.legendLabel, row.mono && styles.wallet]} numberOfLines={1}>
              {row.label}
            </Text>
            <Text style={styles.legendValue}>{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    card: { flex: 1, borderRadius: radii.card, backgroundColor: colors.surface, overflow: 'hidden' },
    photo: { flex: 1 },
    photoPage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    blur: { position: 'absolute', top: -30, left: -30, right: -30, bottom: -30 },
    // Brightness about 0.75: a flat black veil (no gradient).
    dim: { ...(StyleSheet.absoluteFill as object), backgroundColor: colors.photoDim },
    initialCircle: { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
    initial: { fontFamily: fonts.display, color: colors.text, includeFontPadding: false },
    page: { flex: 1, paddingTop: 30, paddingHorizontal: 18, paddingBottom: 16 },
    label: { ...typography.eyebrow, fontSize: 11 },
    // Price
    price: { ...typography.display, fontSize: 34, lineHeight: 40, marginTop: 6 },
    pillRow: { flexDirection: 'row', marginTop: 2 },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: radii.pill,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    pillText: { fontFamily: fonts.uiBold, fontSize: 12 },
    rwa: { fontFamily: fonts.uiSemiBold, fontSize: 12, color: colors.warn, marginTop: 6 },
    chartFill: { flex: 1, marginTop: 10, minHeight: 40 },
    stats: { flexDirection: 'row', gap: 6, marginTop: 10 },
    stat: { flex: 1, backgroundColor: colors.surface2, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
    statLabel: { ...typography.eyebrow, fontSize: 10, letterSpacing: 0.8 },
    statValue: { fontFamily: fonts.uiBold, fontSize: 13, color: colors.text, marginTop: 3 },
    // Safety check
    tiles: { flex: 1, gap: 8, marginTop: 12 },
    tileRow: { flex: 1, flexDirection: 'row', gap: 8 },
    tile: {
      flex: 1,
      backgroundColor: colors.surface2,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 11,
      justifyContent: 'space-between',
    },
    tileLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    shrink: { flexShrink: 1 },
    tileLabel: { fontFamily: fonts.ui, fontSize: 12, color: colors.muted },
    infoButton: {
      width: 17,
      height: 17,
      borderRadius: 9,
      backgroundColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileValue: { fontFamily: fonts.uiBold, fontSize: 15, marginTop: 2 },
    tileSuffix: { fontFamily: fonts.uiMedium, fontSize: 12, color: colors.muted },
    // Admirers
    donut: { width: DONUT, height: DONUT, alignSelf: 'center', marginTop: 10 },
    donutCentre: {
      ...(StyleSheet.absoluteFill as object),
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: DONUT_STROKE + 6,
    },
    holders: { ...typography.display, fontSize: 24, lineHeight: 28 },
    holdersLabel: { fontFamily: fonts.ui, fontSize: 11, color: colors.muted },
    top10Strip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface2,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginTop: 12,
    },
    top10StripRed: { backgroundColor: colors.downTint },
    top10: { fontFamily: fonts.ui, fontSize: 13, color: colors.text },
    top10Value: { fontFamily: fonts.uiBold, fontSize: 13, color: colors.text },
    legend: { marginTop: 10, gap: 8 },
    legendRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    legendDot: { width: 10, height: 10, borderRadius: 3 },
    legendLabel: { flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.text },
    wallet: { fontFamily: fonts.mono, fontSize: 12 },
    legendValue: { fontFamily: fonts.uiBold, fontSize: 13, color: colors.text },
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
