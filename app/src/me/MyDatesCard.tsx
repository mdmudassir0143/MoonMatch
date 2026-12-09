import type { Tier } from '@moonmatch/shared'
import { router } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Avatar } from '../components/Avatar'
import { copy } from '../copy'
import { useBankroll } from '../dates/bankrollStore'
import { formatSignedPct, formatSignedUsd, formatUsd } from '../dates/money'
import { realPosition } from '../dates/position'
import type { MatchEntry } from '../matches/matchesStore'
import { fonts, radii, spacing, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

const TIER_SHORT: Record<Tier, string> = { coffee: 'Coffee', dinner: 'Dinner', weekend: 'Weekend', custom: 'Custom' }
const tone = (colors: Palette, n: number | null) =>
  n === null || n === 0 ? colors.muted : n < 0 ? colors.down : colors.up

export interface DatingRow {
  mint: string
  symbol: string
  imageUrl: string | null
  tier: Tier | null
  pnlPct: number | null
}

/** "Dating": who you're on a date with right now, with the change since the date started. */
function DatingList({ rows }: { rows: DatingRow[] }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.list}>
      <Text style={styles.listTitle}>{copy.bankroll.openDates}</Text>
      {rows.length === 0 ? (
        <Text style={styles.muted}>{copy.bankroll.noOpenDates}</Text>
      ) : (
        rows.map((p, i) => (
          <View
            key={p.mint}
            style={[styles.row, i < rows.length - 1 && styles.divider]}
            accessible
            accessibilityLabel={`${copy.bankroll.openRow(p.symbol, p.tier)}, ${formatSignedPct(p.pnlPct)}`}
          >
            <Avatar name={p.symbol} uri={p.imageUrl} size={26} />
            <Text style={styles.symbol} numberOfLines={1}>
              {p.symbol}
            </Text>
            <Text style={styles.tier}>{TIER_SHORT[p.tier ?? 'custom']}</Text>
            <Text style={[styles.pct, { color: tone(colors, p.pnlPct) }]}>{formatSignedPct(p.pnlPct)}</Text>
          </View>
        ))
      )}
    </View>
  )
}

function Header() {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>{copy.me.myDates}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.me.seeAllLabel}
        hitSlop={10}
        onPress={() => router.push('/matches')}
      >
        <Text style={styles.seeAll}>{copy.me.seeAll}</Text>
      </Pressable>
    </View>
  )
}

/** Flirt: the date fund (value and change vs its $1,000 start), dating vs free, and who you're dating. */
function FlirtDates() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const bankroll = useBankroll((s) => s.bankroll)
  const status = useBankroll((s) => s.status)

  if (!bankroll) {
    return status === 'error' ? (
      <Pressable
        onPress={() => void useBankroll.getState().load()}
        accessibilityRole="button"
        accessibilityLabel={copy.bankroll.retry}
      >
        <Text style={styles.muted}>{`${copy.bankroll.error}. Retry`}</Text>
      </Pressable>
    ) : (
      <View style={styles.skeleton} testID="dates-skeleton" />
    )
  }

  const total = bankroll.onDatesUsd + bankroll.cashUsd
  const share = total > 0 ? Math.min(1, Math.max(0, bankroll.onDatesUsd / total)) : 0
  return (
    <>
      <Text style={styles.label}>{copy.me.dateFund}</Text>
      <View style={styles.valueRow}>
        <Text style={styles.value}>{formatUsd(bankroll.valueUsd)}</Text>
        <Text style={[styles.change, { color: tone(colors, Math.round(bankroll.changePct * 10) / 10) }]}>
          {formatSignedPct(bankroll.changePct)}
        </Text>
      </View>
      <View style={styles.bar}>
        {share > 0 ? <View testID="bar-dates" style={{ flex: share, backgroundColor: colors.crush }} /> : null}
        {share < 1 ? <View style={{ flex: 1 - share }} /> : null}
      </View>
      <View style={styles.split}>
        <Text style={styles.small}>{copy.bankroll.onDates(bankroll.onDatesUsd)}</Text>
        <Text style={styles.small}>{copy.bankroll.free(bankroll.cashUsd)}</Text>
      </View>
      <DatingList rows={bankroll.open} />
    </>
  )
}

/** Commit totals over the open real positions: value (cost when the live value is unknown) and known P&L. */
export function commitTotals(items: MatchEntry[]) {
  let valueUsd = 0
  let pnlUsd = 0
  const rows: DatingRow[] = []
  for (const e of items) {
    const p = realPosition(e, null)
    if (!p) continue
    valueUsd += p.valueUsd ?? p.investedUsd
    pnlUsd += p.pnlUsd ?? 0
    rows.push({ mint: e.mint, symbol: e.symbol, imageUrl: e.imageUrl, tier: p.tier, pnlPct: p.pnlPct })
  }
  return { valueUsd: Math.round(valueUsd * 100) / 100, pnlUsd: Math.round(pnlUsd * 100) / 100, rows }
}

/** Commit: what the real positions are worth now, their P&L, and who you're dating. */
function CommitDates({ items }: { items: MatchEntry[] }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const { valueUsd, pnlUsd, rows } = commitTotals(items)
  return (
    <>
      <Text style={styles.label}>{copy.me.commitValue}</Text>
      <View style={styles.valueRow}>
        <Text style={styles.value}>{formatUsd(valueUsd)}</Text>
        {rows.length > 0 ? (
          <Text style={[styles.change, { color: tone(colors, pnlUsd) }]}>{formatSignedUsd(pnlUsd)}</Text>
        ) : null}
      </View>
      <DatingList rows={rows} />
    </>
  )
}

/** Me tab "My dates" card. Flirt reads the date fund; Commit reads the real matches (`items`). */
export function MyDatesCard({ network, items }: { network: 'devnet' | 'mainnet'; items: MatchEntry[] }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.card} testID="my-dates">
      <Header />
      {network === 'devnet' ? <FlirtDates /> : <CommitDates items={items} />}
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    card: { marginHorizontal: 14, marginTop: 10, padding: 14, borderRadius: radii.md, backgroundColor: colors.surface },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    eyebrow: { ...typography.eyebrow },
    seeAll: { fontFamily: fonts.uiSemiBold, color: colors.crush, fontSize: 13 },
    label: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 10 },
    valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
    value: { fontFamily: fonts.display, color: colors.text, fontSize: 34, letterSpacing: -0.6 },
    change: { fontFamily: fonts.uiBold, fontSize: 14 },
    bar: {
      flexDirection: 'row',
      height: 8,
      borderRadius: 4,
      overflow: 'hidden',
      backgroundColor: colors.surface2,
      marginTop: 10,
      marginBottom: 6,
    },
    split: { flexDirection: 'row', justifyContent: 'space-between' },
    small: { fontFamily: fonts.ui, color: colors.muted, fontSize: 12 },
    muted: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, paddingVertical: spacing.sm },
    skeleton: { height: 64, marginTop: 10, borderRadius: radii.sm, backgroundColor: colors.surface2 },
    list: { marginTop: 12 },
    listTitle: { ...typography.eyebrow, fontSize: 11, marginBottom: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
    symbol: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 15, flexShrink: 1 },
    tier: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, flex: 1 },
    pct: { fontFamily: fonts.uiBold, fontSize: 15 },
  })
