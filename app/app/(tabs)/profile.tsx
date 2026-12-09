import { TASTE, tasteScore } from '@moonmatch/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '../../components/seeker-wallet-provider'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { copyAddress } from '../../src/components/clipboard'
import { Icon, type IconName } from '../../src/components/Icon'
import { NetworkToggle } from '../../src/components/NetworkToggle'
import { toast } from '../../src/components/Toast'
import { copy } from '../../src/copy'
import { BankrollCard } from '../../src/dates/BankrollCard'
import { useBankroll } from '../../src/dates/bankrollStore'
import { FiltersSheet } from '../../src/deck/FiltersSheet'
import { shortWallet } from '../../src/deck/format'
import { useSwipeProgress } from '../../src/deck/swipeProgress'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { registerForPush } from '../../src/push/register'
import { useStore } from '../../src/state/store'
import { useRefetchOnFocus } from '../../src/state/useRefetchOnFocus'
import { colors, fonts, radii, spacing, typography } from '../../src/theme'

function Stat({ value, label, color = colors.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

function Row({
  icon,
  label,
  danger,
  onPress,
  right,
}: {
  icon: IconName
  label: string
  danger?: boolean
  onPress?: () => void
  right?: ReactNode
}) {
  const tint = danger ? colors.down : colors.text
  const body = (
    <>
      <Icon name={icon} size={20} color={tint} />
      <Text style={[styles.rowLabel, { color: tint }]}>{label}</Text>
      {right ?? (onPress && !danger ? <Icon name="caret-right" size={18} color={colors.muted} /> : null)}
    </>
  )
  if (!onPress) return <View style={styles.row}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  )
}

/** You tab: wallet + badges, Taste Score / hit rate / likes left, Mode switch, settings rows, Disconnect. */
export default function ProfileScreen() {
  const wallet = useSeekerWallet()
  const address = useStore((s) => s.wallet)
  const network = useStore((s) => s.network)
  const me = useStore((s) => s.me)
  const setMe = useStore((s) => s.setMe)
  // Mode switching waits while a swipe is being made official (same rule as the deck's pill).
  const swipeInFlight = useSwipeProgress((s) => s.mint !== null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  // The switch shows the pending value while a save is in flight, then follows `me` again.
  const [alertsPending, setAlertsPending] = useState<boolean | null>(null)
  const alerts = alertsPending ?? me?.alertsEnabled ?? true

  useEffect(() => {
    if (!me) api.me().then(setMe, () => {})
  }, [me, setMe])

  const focused = useIsFocused()
  // Local stats from the matches store (reloaded on focus)…
  const { items } = useNetworkMatches(network, { focused })
  // …but the user's own Hall of Flames row wins when present: it still counts sold positions.
  const board = useQuery({
    queryKey: ['leaderboard', network, undefined],
    queryFn: () => api.leaderboard(network, undefined),
  })
  useRefetchOnFocus(focused, board.refetch)
  const queryClient = useQueryClient()
  // Practice bankroll: reloaded whenever the tab shows (no stale numbers after a date elsewhere).
  useEffect(() => {
    if (focused && network === 'devnet') void useBankroll.getState().load()
  }, [focused, network])
  const ownRow = board.data?.rows.find((r) => r.wallet === address)
  const local = useMemo(
    () =>
      tasteScore(
        items.map((r) => ({
          entryPriceUsd: r.entryPriceUsd ?? 0,
          currentPriceUsd: r.currentPriceUsd,
          kind: r.isSuper ? ('super' as const) : ('like' as const),
        })),
      ),
    [items],
  )
  const taste = ownRow ? { score: ownRow.score, hitRate: ownRow.hitRate, picks: ownRow.picks } : local

  async function toggleAlerts(on: boolean) {
    setAlertsPending(on)
    if (on) void registerForPush({ force: true })
    try {
      await api.putSettings({ alertsEnabled: on })
      const s = useStore.getState()
      if (s.me) s.setMe({ ...s.me, alertsEnabled: on })
    } catch {
      toast(copy.you.alertsFailed, 'error')
    } finally {
      setAlertsPending(null)
    }
  }

  async function disconnect() {
    try {
      await wallet.disconnect()
    } catch {
      // Still sign the user out of Moonmatch.
    }
    useStore.getState().logout()
  }

  const badges: string[] = []
  if (me?.verifiedSeeker) badges.push(copy.you.seeker)
  if (me?.skrHolder) badges.push(copy.you.skr)
  const likesLeft = me ? String(Math.max(0, me.dailyAllowance - me.rightSwipesUsedToday)) : 'n/a'
  const scoreColor = taste.picks === 0 ? colors.text : taste.score < 0 ? colors.down : colors.up

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <Avatar name="ME" label="ME" size={64} ring />
          <View style={styles.grow}>
            {address ? (
              <View style={styles.walletRow}>
                <Text style={styles.wallet} numberOfLines={1}>
                  {shortWallet(address)}
                </Text>
                <Pressable
                  onPress={() => copyAddress(address)}
                  accessibilityRole="button"
                  accessibilityLabel={copy.you.copyWallet}
                  hitSlop={8}
                  style={({ pressed }) => [styles.copyButton, pressed && styles.copyPressed]}
                >
                  <Icon name="copy" size={18} color={colors.text} />
                </Pressable>
              </View>
            ) : null}
            {badges.length > 0 ? (
              <View style={styles.badges}>
                {me?.verifiedSeeker ? <Icon name="seal-check" size={14} color={colors.crush} /> : null}
                {badges.map((b, i) => (
                  <View key={b} style={styles.badgeItem}>
                    {i > 0 ? <Text style={styles.badge}>·</Text> : null}
                    <Text style={styles.badge}>{b}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.stats}>
          <Stat
            value={taste.picks === 0 ? 'n/a' : `${taste.score > 0 ? '+' : ''}${taste.score}%`}
            label={copy.you.tasteScore}
            color={scoreColor}
          />
          <Stat value={`${taste.hitRate}%`} label={copy.you.hitRate} />
          <Stat value={likesLeft} label={copy.you.likesLeft} />
        </View>
        {taste.picks < TASTE.minPicks ? (
          <View style={styles.hint}>
            <Icon name="fire" size={16} color={colors.warn} />
            <Text style={styles.hintText}>{copy.you.joinHint(TASTE.minPicks)}</Text>
          </View>
        ) : null}

        {network === 'devnet' ? (
          <BankrollCard onReset={() => void queryClient.invalidateQueries({ queryKey: ['leaderboard'] })} />
        ) : null}

        <View style={styles.card}>
          <Text style={styles.eyebrow}>{copy.you.mode}</Text>
          <NetworkToggle disabled={swipeInFlight} />
        </View>

        <View style={styles.rows}>
          <Row icon="sliders-horizontal" label={copy.you.filters} onPress={() => setFiltersOpen(true)} />
          <Row icon="wallet" label={copy.you.spendingLimits} onPress={() => router.push('/settings')} />
          <Row
            icon="bell"
            label={copy.you.ghostedAlerts}
            right={
              <Switch
                testID="alerts-toggle"
                accessibilityLabel={copy.you.ghostedAlerts}
                value={alerts}
                onValueChange={(on) => void toggleAlerts(on)}
                trackColor={{ false: colors.surface2, true: colors.brand }}
                thumbColor={colors.onBrand}
              />
            }
          />
          <Row icon="sign-out" label={copy.you.disconnect} danger onPress={() => void disconnect()} />
        </View>

        <Attribution style={styles.attr} />
      </ScrollView>
      <FiltersSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  body: { paddingBottom: spacing.lg, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 20 },
  grow: { flex: 1, minWidth: 0 },
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  wallet: { flexShrink: 1, fontFamily: fonts.mono, color: colors.text, fontSize: 20 },
  copyButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyPressed: { backgroundColor: colors.surface2 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  badgeItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badge: { fontFamily: fonts.uiMedium, color: colors.muted, fontSize: 13 },
  stats: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 20 },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 14,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  statValue: { fontFamily: fonts.display, fontSize: 24, letterSpacing: -0.4 },
  statLabel: { fontFamily: fonts.ui, color: colors.muted, fontSize: 12 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingTop: 12 },
  hintText: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 13 },
  card: {
    marginHorizontal: 14,
    marginTop: 16,
    padding: 14,
    gap: 10,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  eyebrow: { ...typography.eyebrow },
  rows: { marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.surface },
  rowLabel: { flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 15 },
  attr: { marginTop: 'auto', paddingTop: spacing.lg },
})
