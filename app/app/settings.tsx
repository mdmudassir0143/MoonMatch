import {
  DEFAULT_SPEND,
  SPEND_LIMITS,
  validateSpendSettings,
  type Dealbreakers,
  type SpendSettings,
} from '@moonmatch/shared'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '../components/seeker-wallet-provider'
import { api } from '../src/api'
import { MainnetOnly } from '../src/components/MainnetOnly'
import { NetworkToggle } from '../src/components/NetworkToggle'
import { toast } from '../src/components/Toast'
import { registerForPush } from '../src/push/register'
import { useStore } from '../src/state/store'
import { colors, fontSizes, radii, spacing } from '../src/theme'

const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s))

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  )
}

function Num({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID: string }) {
  return (
    <TextInput
      testID={testID}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      placeholderTextColor={colors.textDim}
      style={styles.input}
    />
  )
}

export default function SettingsScreen() {
  const wallet = useSeekerWallet()
  const me = useStore((s) => s.me)
  const dealbreakers = useStore((s) => s.dealbreakers)
  const presetUsd = useStore((s) => s.presetUsd)
  const spend0 = me?.spend ?? DEFAULT_SPEND
  const spendLoaded = me !== null

  const [presets, setPresets] = useState(() => spend0.presetsUsd.map(String))
  const [activeIdx, setActiveIdx] = useState(() => Math.max(0, spend0.presetsUsd.indexOf(presetUsd)))
  const [dailyCap, setDailyCap] = useState(String(spend0.dailyCapUsd))
  const [slippagePct, setSlippagePct] = useState(String(spend0.slippageBps / 100))
  const [alerts, setAlerts] = useState(me?.alertsEnabled ?? true)
  const [minLiq, setMinLiq] = useState(String(dealbreakers.minLiquidityUsd))
  const [maxTop10, setMaxTop10] = useState(dealbreakers.maxTop10Pct === null ? '' : String(dealbreakers.maxTop10Pct))
  const [hideMint, setHideMint] = useState(dealbreakers.hideMintAuthority)
  const [hideFreeze, setHideFreeze] = useState(dealbreakers.hideFreezeAuthority)
  const [hideHoney, setHideHoney] = useState(dealbreakers.hideHoneypots)
  const [minAge, setMinAge] = useState(String(dealbreakers.minPoolAgeHours))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    setError(null)
    const presetNums = presets.map(toNum)
    const cap = toNum(dailyCap)
    const pct = toNum(slippagePct)
    const liq = toNum(minLiq)
    const top10 = maxTop10.trim() === '' ? null : toNum(maxTop10)
    const age = toNum(minAge)
    if (
      [...presetNums, cap, pct, liq, age].some((n) => !Number.isFinite(n)) ||
      (top10 !== null && !Number.isFinite(top10))
    ) {
      setError('Enter valid numbers')
      return
    }
    if (!Number.isInteger(cap)) {
      setError('Daily cap must be a whole number')
      return
    }
    if (liq < 0 || age < 0 || (top10 !== null && (top10 < 0 || top10 > 100))) {
      setError('Dealbreakers must be positive (top 10 holders 0-100%)')
      return
    }
    const spend: SpendSettings = {
      presetsUsd: presetNums,
      superMultiplier: spend0.superMultiplier,
      dailyCapUsd: cap,
      slippageBps: Math.round(pct * 100),
    }
    const v = validateSpendSettings(spend)
    if (!v.ok) {
      setError(v.error)
      return
    }
    const nextDealbreakers: Dealbreakers = {
      minLiquidityUsd: liq,
      maxTop10Pct: top10,
      hideMintAuthority: hideMint,
      hideFreezeAuthority: hideFreeze,
      hideHoneypots: hideHoney,
      minPoolAgeHours: age,
    }

    setSaving(true)
    try {
      const spendEdited = JSON.stringify(spend) !== JSON.stringify(spend0)
      await api.putSettings(spendLoaded || spendEdited ? { spend, alertsEnabled: alerts } : { alertsEnabled: alerts })
    } catch {
      setError("Couldn't save, check your connection and try again")
      setSaving(false)
      return
    }
    const s = useStore.getState()
    if (s.me) s.setMe({ ...s.me, spend, alertsEnabled: alerts })
    s.setPresetUsd(spend.presetsUsd[Math.min(activeIdx, spend.presetsUsd.length - 1)])
    // Only touch dealbreakers when changed: setting them resets the deck.
    if (JSON.stringify(nextDealbreakers) !== JSON.stringify(s.dealbreakers)) s.setDealbreakers(nextDealbreakers)
    setSaving(false)
    toast('Settings saved', 'success')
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
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <Text style={styles.title}>Settings</Text>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={styles.link}>Close</Text>
          </Pressable>
        </View>

        <Section title="Network">
          <NetworkToggle />
          <Text style={styles.hint}>Practice = devnet, Real = mainnet</Text>
        </Section>

        <Section title="Buy amount">
          <MainnetOnly>
            <Text style={styles.hint}>{`Each preset max $${SPEND_LIMITS.maxPerBuyUsd}. Tap a preset to use it.`}</Text>
            <View style={styles.row}>
              {presets.map((p, i) => (
                <View key={i} style={styles.presetCell}>
                  <Pressable
                    testID={`use-preset-${i}`}
                    onPress={() => setActiveIdx(i)}
                    style={[styles.radio, i === activeIdx && styles.radioOn]}
                  />
                  <Num
                    testID={`preset-${i}`}
                    value={p}
                    onChange={(v) => setPresets((cur) => cur.map((c, j) => (j === i ? v : c)))}
                  />
                </View>
              ))}
            </View>
          </MainnetOnly>
        </Section>

        <Section title="Super Like">
          <MainnetOnly>
            <Text style={styles.value}>{`${spend0.superMultiplier}× your preset (fixed)`}</Text>
          </MainnetOnly>
        </Section>

        <Section title="Daily cap">
          <MainnetOnly>
            <Field label={`USD per day, 0-${SPEND_LIMITS.maxDailyCapUsd}`}>
              <Num testID="daily-cap" value={dailyCap} onChange={setDailyCap} />
            </Field>
          </MainnetOnly>
        </Section>

        <Section title="Max slippage">
          <MainnetOnly>
            <Field label="Percent, 1-10">
              <Num testID="slippage" value={slippagePct} onChange={setSlippagePct} />
            </Field>
          </MainnetOnly>
        </Section>

        <Section title="Dealbreakers">
          <Field label="Min liquidity (USD)">
            <Num testID="min-liquidity" value={minLiq} onChange={setMinLiq} />
          </Field>
          <Field label="Max top 10 holders % (empty = off)">
            <Num testID="max-top10" value={maxTop10} onChange={setMaxTop10} />
          </Field>
          <Field label="Min pool age (hours)">
            <Num testID="min-age" value={minAge} onChange={setMinAge} />
          </Field>
          <Field label="Hide mint authority">
            <Switch value={hideMint} onValueChange={setHideMint} />
          </Field>
          <Field label="Hide freeze authority">
            <Switch value={hideFreeze} onValueChange={setHideFreeze} />
          </Field>
          <Field label="Hide honeypots">
            <Switch value={hideHoney} onValueChange={setHideHoney} />
          </Field>
        </Section>

        <Section title="Ghosted alerts">
          <Field label="Notify me when a match goes cold">
            <Switch
              value={alerts}
              onValueChange={(on) => {
                setAlerts(on)
                if (on) void registerForPush({ force: true })
              }}
            />
          </Field>
        </Section>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={save} disabled={saving} style={[styles.save, saving && { opacity: 0.6 }]}>
          <Text style={styles.saveText}>Save</Text>
        </Pressable>

        <Pressable onPress={disconnect} style={styles.disconnect}>
          <Text style={styles.disconnectText}>Disconnect</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '900' },
  link: { color: colors.info, fontSize: fontSizes.md },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionTitle: { color: colors.text, fontSize: fontSizes.md, fontWeight: '800' },
  hint: { color: colors.textDim, fontSize: fontSizes.sm },
  value: { color: colors.text, fontSize: fontSizes.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  presetCell: { flex: 1, gap: spacing.xs, alignItems: 'center' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.textDim },
  radioOn: { borderColor: colors.green, backgroundColor: colors.green },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  label: { color: colors.text, fontSize: fontSizes.sm, flex: 1 },
  input: {
    minWidth: 80,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    textAlign: 'right',
  },
  error: { color: colors.red, fontSize: fontSizes.sm, fontWeight: '700' },
  save: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  saveText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  disconnect: { alignItems: 'center', paddingVertical: spacing.md },
  disconnectText: { color: colors.red, fontWeight: '700', fontSize: fontSizes.md },
})
