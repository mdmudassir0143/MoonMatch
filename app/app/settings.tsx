import { DEFAULT_SPEND, SPEND_LIMITS, validateSpendSettings, type SpendSettings } from '@moonmatch/shared'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../src/api'
import { Button } from '../src/components/Button'
import { Icon } from '../src/components/Icon'
import { MainnetOnly } from '../src/components/MainnetOnly'
import { toast } from '../src/components/Toast'
import { copy } from '../src/copy'
import { useStore } from '../src/state/store'
import { colors, fonts, radii, spacing, typography } from '../src/theme'

const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s))

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.eyebrow}>{title}</Text>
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
      placeholderTextColor={colors.muted}
      style={styles.input}
    />
  )
}

/** Spending limits (Real mode): buy presets, Crush multiplier, daily cap, slippage. Opened from the You tab. */
export default function SettingsScreen() {
  const me = useStore((s) => s.me)
  const presetUsd = useStore((s) => s.presetUsd)
  const spend0 = me?.spend ?? DEFAULT_SPEND
  const spendLoaded = me !== null

  const [presets, setPresets] = useState(() => spend0.presetsUsd.map(String))
  const [activeIdx, setActiveIdx] = useState(() => Math.max(0, spend0.presetsUsd.indexOf(presetUsd)))
  const [dailyCap, setDailyCap] = useState(String(spend0.dailyCapUsd))
  const [slippagePct, setSlippagePct] = useState(String(spend0.slippageBps / 100))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    setError(null)
    const presetNums = presets.map(toNum)
    const cap = toNum(dailyCap)
    const pct = toNum(slippagePct)
    if ([...presetNums, cap, pct].some((n) => !Number.isFinite(n))) {
      setError('Enter valid numbers')
      return
    }
    if (!Number.isInteger(cap)) {
      setError('Daily cap must be a whole number')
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

    // Without a loaded profile the defaults shown may not be the server's: only send spend the user edited.
    const spendEdited = JSON.stringify(spend) !== JSON.stringify(spend0)
    if (spendLoaded || spendEdited) {
      setSaving(true)
      try {
        await api.putSettings({ spend })
      } catch {
        setError("Couldn't save, check your connection and try again")
        setSaving(false)
        return
      }
      setSaving(false)
    }
    const s = useStore.getState()
    if (s.me) s.setMe({ ...s.me, spend })
    s.setPresetUsd(spend.presetsUsd[Math.min(activeIdx, spend.presetsUsd.length - 1)])
    toast('Spending limits saved', 'success')
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="caret-left" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{copy.you.spendingLimits}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>Real mode only. Every buy still shows a confirm sheet first.</Text>

        <Section title="Buy amount">
          <MainnetOnly>
            <Text style={styles.hint}>{`Each preset max $${SPEND_LIMITS.maxPerBuyUsd}. Tap a preset to use it.`}</Text>
            <View style={styles.row}>
              {presets.map((p, i) => (
                <View key={i} style={styles.presetCell}>
                  <Pressable
                    testID={`use-preset-${i}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: i === activeIdx }}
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

        <Section title={copy.crush}>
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

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Save" onPress={() => void save()} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: spacing.md },
  title: { ...typography.title, fontSize: 28 },
  scroll: { padding: 14, gap: 10, paddingBottom: spacing.xl },
  intro: { ...typography.muted, paddingHorizontal: 6, paddingBottom: 4 },
  section: { backgroundColor: colors.surface, borderRadius: radii.md, padding: 14, gap: 10 },
  eyebrow: { ...typography.eyebrow },
  hint: { ...typography.muted, fontSize: 13 },
  value: { ...typography.body, fontSize: 15 },
  row: { flexDirection: 'row', gap: spacing.sm },
  presetCell: { flex: 1, gap: spacing.xs, alignItems: 'center' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.muted },
  radioOn: { borderColor: colors.brand, backgroundColor: colors.brand },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  label: { ...typography.body, flex: 1 },
  input: {
    minWidth: 80,
    color: colors.text,
    fontFamily: fonts.mono,
    backgroundColor: colors.surface2,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    textAlign: 'right',
  },
  error: { color: colors.down, fontFamily: fonts.uiBold, fontSize: 14, paddingHorizontal: 6 },
})
