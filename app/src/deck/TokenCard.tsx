import type { TokenCard as TokenCardData } from '@moonmatch/shared'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { ChartPoint } from '../api/client'
import { Attribution } from '../components/Attribution'
import { useNotTradable } from '../swap/caches'
import { colors, deckAccent, deckGradients, fontSizes, radii, spacing } from '../theme'
import { FlagChip } from './FlagChip'
import { formatCompact, formatPct, formatPrice, relativeAge } from './format'
import { Sparkline } from './Sparkline'

interface Props {
  card: TokenCardData
  chart: ChartPoint[]
}

export const TokenCard = memo(function TokenCard({ card, chart }: Props) {
  const notTradable = useNotTradable(card.mint)
  const age = relativeAge(card.poolCreatedAt)
  const change = card.change24hPct
  const changeColor = change === null ? colors.textDim : change >= 0 ? colors.green : colors.red
  const accent = deckAccent[card.deck]
  const stats = `${formatCompact(card.liquidityUsd, '$')} liq · ${formatCompact(card.holders)} holders`
  return (
    <LinearGradient colors={[...deckGradients[card.deck]]} style={styles.card}>
      <View style={styles.hero}>
        {card.imageUrl ? (
          <Image source={{ uri: card.imageUrl }} style={styles.image} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.image, styles.placeholder, { borderColor: accent }]}>
            <Text style={[styles.initial, { color: accent }]}>
              {(card.symbol || card.name || '?').charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.titleRow}>
        <Text style={styles.symbol} numberOfLines={1}>{`$${card.symbol}`}</Text>
        <Text style={styles.name} numberOfLines={1}>
          {card.name}
        </Text>
      </View>
      <Text style={styles.age}>{age ? `Born ${age}` : 'Age n/a'}</Text>

      <View style={styles.priceRow}>
        <Text style={styles.price}>{formatPrice(card.priceUsd)}</Text>
        <Text style={[styles.change, { color: changeColor }]}>{formatPct(change)}</Text>
      </View>

      {notTradable ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Not tradable yet</Text>
        </View>
      ) : null}

      <Sparkline points={chart} />

      <Text style={styles.stats}>{stats}</Text>

      {card.rwa ? (
        <Text style={styles.rwa}>{`Issuer ${card.rwa.issuer} · ${card.rwa.premiumPct}% vs real asset`}</Text>
      ) : null}

      <View style={styles.flags}>
        {card.flags.slice(0, 3).map((f, i) => (
          <FlagChip key={`${f.id}-${i}`} flag={f} />
        ))}
      </View>

      <View style={styles.footer}>
        <Attribution />
      </View>
    </LinearGradient>
  )
})

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  hero: { alignItems: 'center', marginTop: spacing.xs },
  image: { width: 112, height: 112, borderRadius: 56 },
  placeholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 3, backgroundColor: colors.surface },
  initial: { fontSize: 52, fontWeight: '900' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  symbol: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '900', flexShrink: 0, maxWidth: '55%' },
  name: { color: colors.textDim, fontSize: fontSizes.md, flex: 1 },
  age: { color: colors.textDim, fontSize: fontSizes.sm, marginTop: -spacing.xs },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  price: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '800' },
  change: { fontSize: fontSizes.lg, fontWeight: '800' },
  stats: { color: colors.text, fontSize: fontSizes.sm, fontWeight: '600' },
  rwa: { color: '#FFC857', fontSize: fontSizes.sm, fontWeight: '700' },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.red,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { color: colors.red, fontSize: fontSizes.xs, fontWeight: '800' },
  flags: { gap: spacing.sm },
  footer: { marginTop: 'auto', alignItems: 'center' },
})
