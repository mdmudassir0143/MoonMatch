import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { ChartPoint } from '../api/client'
import { Attribution } from '../components/Attribution'
import { Avatar } from '../components/Avatar'
import { Chip } from '../components/Chip'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { useNotTradable } from '../swap/caches'
import { colors, fonts, radii, typography } from '../theme'
import { bioLine, isVerified, pickChips, type CardChip } from './cardFacts'
import { FlagChip } from './FlagChip'
import { formatCompact, formatPct, formatPrice } from './format'
import { PhotoPager } from './PhotoPager'
import { Sparkline } from './Sparkline'

interface Props {
  card: TokenCardData
  chart: ChartPoint[]
  /** Already matched on this network: shows a small "Matched" chip. */
  matched?: boolean
  /** Info button → token profile. */
  onInfo?: () => void
}

const chipProps = (c: CardChip) =>
  c.kind === 'green'
    ? ({ tone: 'green', icon: 'shield-check' } as const)
    : c.kind === 'red'
      ? ({ tone: 'red', icon: 'flag' } as const)
      : ({ tone: 'neutral', icon: 'drop' } as const)

export const TokenCard = memo(function TokenCard({ card, chart, matched, onInfo }: Props) {
  const notTradable = useNotTradable(card.mint)
  const change = card.change24hPct
  const changeColor = change === null ? colors.muted : change >= 0 ? colors.up : colors.down
  const pages = [
    <LogoPage key="logo" card={card} />,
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
            <Icon name="heart" weight="fill" size={14} color={colors.brand} />
            <Text style={styles.matchedText}>{copy.matched}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {card.symbol}
          </Text>
          {isVerified(card) ? (
            <View accessible accessibilityLabel={copy.verified}>
              <Icon name="seal-check" size={22} color={colors.crush} />
            </View>
          ) : null}
          <View style={styles.grow} />
          <Pressable
            onPress={onInfo}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={copy.openProfile(card.symbol)}
            style={styles.info}
          >
            <Icon name="info" size={20} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.bio}>
          <Text style={styles.bioText}>{`${bioLine(card)} ·`}</Text>
          {change !== null ? (
            <Icon name={change >= 0 ? 'trend-up' : 'trend-down'} size={14} color={changeColor} />
          ) : null}
          <Text style={[styles.change, { color: changeColor }]}>{formatPct(change)}</Text>
        </View>
        {card.rwa ? (
          <Text style={styles.rwa}>{`Issuer ${card.rwa.issuer} · ${card.rwa.premiumPct}% vs real asset`}</Text>
        ) : null}
        <View style={styles.chips}>
          {/* Max 3 chips: "Not tradable yet" takes the liquidity chip's slot. */}
          {notTradable ? <Chip label="Not tradable yet" tone="red" icon="warning" /> : null}
          {pickChips(card)
            .filter((c) => !(notTradable && c.kind === 'liquidity'))
            .map((c) => (
              <Chip key={c.kind} label={c.label} {...chipProps(c)} />
            ))}
        </View>
        <Attribution />
      </View>
    </View>
  )
})

function LogoPage({ card }: { card: TokenCardData }) {
  return (
    <View style={styles.pageCenter}>
      <Avatar name={card.symbol || card.name || '?'} uri={card.imageUrl} size={148} ring />
      <Text style={styles.fullName} numberOfLines={1}>
        {card.name}
      </Text>
    </View>
  )
}

function ChartPage({ card, chart }: { card: TokenCardData; chart: ChartPoint[] }) {
  return (
    <View style={styles.page}>
      <Text style={styles.eyebrow}>Price</Text>
      <Text style={styles.bigNumber}>{formatPrice(card.priceUsd)}</Text>
      <View style={styles.chart}>
        <Sparkline points={chart} height={150} />
      </View>
    </View>
  )
}

function FlagsPage({ card }: { card: TokenCardData }) {
  return (
    <View style={styles.page}>
      <Text style={styles.eyebrow}>Flags</Text>
      <View style={styles.flagList}>
        {card.flags.length === 0 ? <Text style={styles.muted}>No flags yet</Text> : null}
        {card.flags.map((f, i) => (
          <FlagChip key={`${f.id}-${i}`} flag={f} />
        ))}
      </View>
    </View>
  )
}

function AdmirersPage({ card }: { card: TokenCardData }) {
  const rows = [
    { label: copy.admirersPage.admirers, value: formatCompact(card.holders), icon: 'users-three' as const },
    {
      label: copy.admirersPage.top10,
      value: card.top10Pct === null ? 'n/a' : `${Math.round(card.top10Pct)}%`,
      icon: 'crown-simple' as const,
    },
    { label: copy.admirersPage.liquidity, value: formatCompact(card.liquidityUsd, '$'), icon: 'drop' as const },
  ]
  return (
    <View style={styles.page}>
      <Text style={styles.eyebrow}>{copy.admirers}</Text>
      {rows.map((r) => (
        <View key={r.label} style={styles.statRow}>
          <Icon name={r.icon} size={20} color={colors.muted} />
          <Text style={styles.statLabel}>{r.label}</Text>
          <Text style={styles.statValue}>{r.value}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: radii.card, backgroundColor: colors.surface, overflow: 'hidden' },
  photo: { flex: 1 },
  pageCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingTop: 24 },
  page: { flex: 1, paddingTop: 34, paddingHorizontal: 18, gap: 10 },
  fullName: { ...typography.muted, fontSize: 15, maxWidth: '80%' },
  eyebrow: typography.eyebrow,
  bigNumber: { ...typography.display, fontSize: 34 },
  chart: { marginTop: 8 },
  flagList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: typography.muted,
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  statLabel: { ...typography.body, flex: 1, fontSize: 15 },
  statValue: { ...typography.display, fontSize: 22 },
  matched: {
    position: 'absolute',
    top: 24,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  matchedText: { fontFamily: fonts.uiBold, fontSize: 12, color: colors.text },
  bottom: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 8, backgroundColor: colors.surface },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...typography.display, fontSize: 32, lineHeight: 36, flexShrink: 1 },
  grow: { flex: 1 },
  info: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bio: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  bioText: typography.muted,
  change: { fontFamily: fonts.uiSemiBold, fontSize: 14 },
  rwa: { fontFamily: fonts.uiSemiBold, fontSize: 13, color: colors.warn },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
})
