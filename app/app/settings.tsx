import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import { DEFAULT_SPEND } from '@moonmatch/shared'
import { useSeekerWallet } from '../components/seeker-wallet-provider'
import { api } from '../src/api'
import { Attribution } from '../src/components/Attribution'
import { copyAddress } from '../src/components/clipboard'
import { Icon, type IconName } from '../src/components/Icon'
import { toast } from '../src/components/Toast'
import { copy } from '../src/copy'
import { formatTierUsd } from '../src/dates/money'
import { resetDateFund } from '../src/dates/resetDateFund'
import { tierAmounts } from '../src/dates/tiers'
import { FiltersSheet } from '../src/deck/FiltersSheet'
import { registerForPush } from '../src/push/register'
import { useStore } from '../src/state/store'
import { THEME_PREFS, useThemePref, type ThemePref } from '../src/state/themePref'
import { fonts, radii, spacing, type Theme } from '../src/theme'
import { useTheme, useThemedStyles } from '../src/useTheme'

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0'

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.section}>
      <Text style={styles.eyebrow}>{title}</Text>
      <View style={styles.group}>{children}</View>
    </View>
  )
}

function Row({
  icon,
  label,
  hint,
  value,
  danger,
  chevron,
  onPress,
  right,
  last,
  testID,
}: {
  icon: IconName
  label: string
  hint?: string
  value?: string
  danger?: boolean
  chevron?: boolean
  onPress?: () => void
  right?: ReactNode
  last?: boolean
  testID?: string
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const tint = danger ? colors.down : colors.text
  const body = (
    <>
      <Icon name={icon} size={20} color={danger ? colors.down : colors.muted} />
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: tint }]}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {chevron ? <Icon name="caret-right" size={16} color={colors.muted} /> : null}
    </>
  )
  const style = [styles.row, !last && styles.divider]
  if (!onPress) return <View style={style}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [...style, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  )
}

/** System / Dark / Light: the selected segment sits on the knob colour with its own text colour. */
function ThemeSegment() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const pref = useThemePref((s) => s.pref)
  const setPref = useThemePref((s) => s.setPref)
  return (
    <View style={styles.seg} accessibilityRole="radiogroup">
      {THEME_PREFS.map((p: ThemePref) => {
        const on = p === pref
        return (
          <Pressable
            key={p}
            accessibilityRole="radio"
            accessibilityLabel={copy.settings.themes[p]}
            accessibilityState={{ checked: on }}
            onPress={() => setPref(p)}
            hitSlop={4}
            style={[styles.segItem, on && styles.segOn]}
          >
            <Text style={[styles.segText, { color: on ? colors.onKnob : colors.muted }]}>
              {copy.settings.themes[p]}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * Settings (gear on the Me tab): Appearance, Notifications, Commit limits, Swiping, Account, then the
 * CoinGecko credit and app version.
 */
export default function SettingsScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const wallet = useSeekerWallet()
  const address = useStore((s) => s.wallet)
  const me = useStore((s) => s.me)
  const setMe = useStore((s) => s.setMe)
  const queryClient = useQueryClient()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  // The switch shows the pending value while a save is in flight, then follows `me` again.
  const [alertsPending, setAlertsPending] = useState<boolean | null>(null)
  const alerts = alertsPending ?? me?.alertsEnabled ?? true

  useEffect(() => {
    if (!me) api.me().then(setMe, () => {})
  }, [me, setMe])

  const spend = me?.spend ?? DEFAULT_SPEND
  const sizes = tierAmounts('mainnet', spend.presetsUsd).map(formatTierUsd).join(' · ')
  const openSpend = () => router.push('/spend')

  async function toggleAlerts(on: boolean) {
    setAlertsPending(on)
    if (on) void registerForPush({ force: true })
    try {
      await api.putSettings({ alertsEnabled: on })
      const s = useStore.getState()
      if (s.me) s.setMe({ ...s.me, alertsEnabled: on })
    } catch {
      toast(copy.settings.alertsFailed, 'error')
    } finally {
      setAlertsPending(null)
    }
  }

  async function reset() {
    if (resetting) return
    setResetting(true)
    try {
      if (await resetDateFund()) void queryClient.invalidateQueries({ queryKey: ['leaderboard'] })
    } finally {
      setResetting(false)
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

  return (
    <SafeAreaView style={styles.root} testID="settings-root">
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={copy.settings.back}
        >
          <Icon name="caret-left" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{copy.settings.title}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Section title={copy.settings.appearance}>
          <Row icon="moon" label={copy.settings.theme} right={<ThemeSegment />} last />
        </Section>

        <Section title={copy.settings.notifications}>
          <Row
            icon="ghost"
            label={copy.settings.ghostedAlerts}
            hint={copy.settings.ghostedHint}
            last
            right={
              <Switch
                testID="alerts-toggle"
                accessibilityLabel={copy.settings.ghostedAlerts}
                value={alerts}
                onValueChange={(on) => void toggleAlerts(on)}
                trackColor={{ false: colors.line, true: colors.up }}
                thumbColor={colors.onBrand}
              />
            }
          />
        </Section>

        <Section title={copy.settings.commit}>
          <Row icon="coins" label={copy.settings.dateSizes} value={sizes} chevron onPress={openSpend} />
          <Row
            icon="gauge"
            label={copy.settings.dailyLimit}
            value={formatTierUsd(spend.dailyCapUsd)}
            chevron
            onPress={openSpend}
          />
          <Row
            icon="sliders-horizontal"
            label={copy.settings.maxSlippage}
            value={`${spend.slippageBps / 100}%`}
            chevron
            onPress={openSpend}
            last
          />
        </Section>

        <Section title={copy.settings.swiping}>
          <Row icon="funnel" label={copy.settings.dealbreakers} chevron onPress={() => setFiltersOpen(true)} />
          <Row
            icon="arrow-counter-clockwise"
            label={copy.bankroll.reset}
            onPress={() => void reset()}
            testID="reset-bankroll"
            last
          />
        </Section>

        <Section title={copy.settings.account}>
          {address ? <Row icon="copy" label={copy.settings.copyWallet} onPress={() => copyAddress(address)} /> : null}
          <Row icon="sign-out" label={copy.settings.disconnect} danger onPress={() => void disconnect()} last />
        </Section>

        <View style={styles.footer}>
          <Attribution compact />
          <Text style={styles.version}>{copy.settings.version(APP_VERSION)}</Text>
        </View>
      </ScrollView>
      <FiltersSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography, mode }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: spacing.md },
    title: { ...typography.title, fontSize: 28 },
    scroll: { paddingHorizontal: 14, paddingBottom: spacing.xl },
    section: { marginTop: spacing.md, gap: 6 },
    eyebrow: { ...typography.eyebrow, paddingHorizontal: 6 },
    group: { backgroundColor: colors.surface, borderRadius: radii.md, paddingHorizontal: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
    pressed: { opacity: 0.6 },
    rowText: { flex: 1, minWidth: 0 },
    rowLabel: { fontFamily: fonts.uiSemiBold, fontSize: 15 },
    rowHint: { fontFamily: fonts.ui, color: colors.muted, fontSize: 12, marginTop: 2 },
    rowValue: { fontFamily: fonts.uiMedium, color: colors.muted, fontSize: 14, flexShrink: 1 },
    seg: { flexDirection: 'row', backgroundColor: colors.surface2, borderRadius: radii.sm + 2, padding: 2 },
    segItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.sm },
    // The light knob is white on a light track: a small shadow lifts it.
    segOn: {
      backgroundColor: colors.knob,
      ...(mode === 'light' ? { elevation: 1, shadowColor: colors.shadow } : null),
    },
    segText: { fontFamily: fonts.uiBold, fontSize: 12 },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: spacing.lg },
    version: { fontFamily: fonts.ui, color: colors.muted, fontSize: 11, paddingBottom: 4 },
  })
