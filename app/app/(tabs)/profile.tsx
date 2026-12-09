import { TASTE, tasteScore } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { useEffect, useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { copyAddress } from '../../src/components/clipboard'
import { Icon } from '../../src/components/Icon'
import { ModeSwitch } from '../../src/components/ModeSwitch'
import { copy } from '../../src/copy'
import { useBankroll } from '../../src/dates/bankrollStore'
import { shortWallet } from '../../src/deck/format'
import { useSwipeProgress } from '../../src/deck/swipeProgress'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { MyDatesCard } from '../../src/me/MyDatesCard'
import { useStore } from '../../src/state/store'
import { useRefetchOnFocus } from '../../src/state/useRefetchOnFocus'
import { fonts, radii, spacing, type Theme } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  const styles = useThemedStyles(makeStyles)
  const { colors } = useTheme()

  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color: color ?? colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  )
}

function Badge({ label, seal }: { label: string; seal?: boolean }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.badge}>
      {seal ? <Icon name="seal-check" size={12} color={colors.crush} /> : null}
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  )
}

/** Me tab: wallet header (gear opens Settings), Mode (Flirt | Commit), Taste, My dates. */
export default function MeScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const address = useStore((s) => s.wallet)
  const network = useStore((s) => s.network)
  const me = useStore((s) => s.me)
  const setMe = useStore((s) => s.setMe)
  // Mode switching waits while a swipe is being made official (same rule as the deck's switch).
  const swipeInFlight = useSwipeProgress((s) => s.mint !== null)

  useEffect(() => {
    if (!me) api.me().then(setMe, () => {})
  }, [me, setMe])

  const focused = useIsFocused()
  // Local stats and the Commit dates from the matches store (reloaded on focus)…
  const { items } = useNetworkMatches(network, { focused })
  // …but the user's own Hall of Flames row wins when present: it still counts sold positions.
  const board = useQuery({
    queryKey: ['leaderboard', network, undefined],
    queryFn: () => api.leaderboard(network, undefined),
  })
  useRefetchOnFocus(focused, board.refetch)
  // Date fund: reloaded whenever the tab shows (no stale numbers after a date elsewhere).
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
  const scoreColor = taste.picks === 0 ? colors.text : taste.score < 0 ? colors.down : colors.up
  const initials = address ? address.slice(0, 2).toUpperCase() : copy.me.title.toUpperCase()

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.top}>
          <Text style={styles.title}>{copy.me.title}</Text>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel={copy.me.openSettings}
            hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.iconPressed]}
          >
            <Icon name="gear-six" size={20} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.grow}>
            {address ? (
              <Pressable
                onPress={() => copyAddress(address)}
                accessibilityRole="button"
                accessibilityLabel={copy.me.copyWallet}
                hitSlop={8}
                style={styles.walletRow}
              >
                <Text style={styles.wallet} numberOfLines={1}>
                  {shortWallet(address)}
                </Text>
                <Icon name="copy" size={16} color={colors.muted} />
              </Pressable>
            ) : null}
            {me?.verifiedSeeker || me?.skrHolder ? (
              <View style={styles.badges}>
                {me?.verifiedSeeker ? <Badge label={copy.me.seeker} seal /> : null}
                {me?.skrHolder ? <Badge label={copy.me.skr} /> : null}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.eyebrow}>{copy.me.mode}</Text>
          <View style={styles.modeGap}>
            <ModeSwitch block disabled={swipeInFlight} />
          </View>
          <Text style={styles.modeHint}>{copy.me.modeHint[network]}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.eyebrow}>{copy.me.taste}</Text>
          <View style={styles.stats}>
            <Stat
              value={taste.picks === 0 ? 'n/a' : `${taste.score > 0 ? '+' : ''}${taste.score}%`}
              label={copy.me.score}
              color={scoreColor}
            />
            <Stat value={String(taste.picks)} label={copy.me.dates} />
            <Stat
              value={`${taste.hitRate}%`}
              label={copy.me.hitRate}
              color={taste.picks > 0 && taste.hitRate >= 50 ? colors.up : colors.text}
            />
          </View>
          {taste.picks < TASTE.minPicks ? (
            <View style={styles.hint}>
              <Icon name="fire" size={16} color={colors.warn} />
              <Text style={styles.hintText}>{copy.me.joinHint(TASTE.minPicks)}</Text>
            </View>
          ) : null}
        </View>

        <MyDatesCard network={network} items={items} />

        <Attribution style={styles.attr} />
      </ScrollView>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    body: { paddingBottom: spacing.lg, flexGrow: 1 },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: spacing.md,
    },
    title: { ...typography.title, fontSize: 30 },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconPressed: { backgroundColor: colors.surface2 },
    who: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 6,
    },
    avatar: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: colors.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontFamily: fonts.display, color: colors.onBrand, fontSize: 19 },
    grow: { flex: 1, minWidth: 0 },
    walletRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
    wallet: { flexShrink: 1, fontFamily: fonts.mono, color: colors.text, fontSize: 17 },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radii.sm,
      // Tinted badge: full-colour crush text on a wash of crush.
      backgroundColor: colors.crushTint,
    },
    badgeText: { fontFamily: fonts.uiBold, color: colors.crush, fontSize: 11 },
    card: { marginHorizontal: 14, marginTop: 10, padding: 14, borderRadius: radii.md, backgroundColor: colors.surface },
    eyebrow: { ...typography.eyebrow },
    modeGap: { marginTop: 10 },
    modeHint: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 8 },
    stats: { flexDirection: 'row', gap: 8, marginTop: 10 },
    stat: {
      flex: 1,
      gap: 2,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: radii.sm + 2,
      backgroundColor: colors.surface2,
    },
    statLabel: { fontFamily: fonts.ui, color: colors.muted, fontSize: 12 },
    statValue: { fontFamily: fonts.display, fontSize: 22, letterSpacing: -0.4 },
    hint: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
    hintText: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 13 },
    attr: { marginTop: 'auto', paddingTop: spacing.lg },
  })
