import { DEFAULT_SPEND, SPEND_LIMITS, TIERS, validateSpendSettings, type SpendSettings } from '@moonmatch/shared'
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
import { tierAmounts } from '../src/dates/tiers'
import { useStore } from '../src/state/store'
import { fonts, radii, spacing, type Theme } from '../src/theme'
import { useTheme, useThemedStyles } from '../src/useTheme'

const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s))

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.section}>
      <Text style={styles.eyebrow}>{title}</Text>
      {children}
    </View>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  )
}

function Num({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID: string }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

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

/** Commit spending limits: the date sizes (tier amounts), daily limit, slippage. Opened from Settings. */
export default function SpendScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const me = useStore((s) => s.me)
  const spend0 = me?.spend ?? DEFAULT_SPEND
  const spendLoaded = me !== null

  // The three presets are the Real dating tiers (Coffee, Dinner, Weekend away).
  const [presets, setPresets] = useState(() => tierAmounts('mainnet', spend0.presetsUsd).map(String))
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
      setError('Daily limit must be a whole number')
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
    toast(copy.settings.spendSaved, 'success')
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="caret-left" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{copy.settings.spendTitle}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>{copy.settings.spendIntro}</Text>

        <Section title={copy.settings.dateSizes}>
          <MainnetOnly>
            <Text style={styles.hint}>
              {`Your Coffee, Dinner and Weekend away dates. Each max $${SPEND_LIMITS.maxPerBuyUsd}; Custom picks any amount up to that.`}
            </Text>
            <View style={styles.row}>
              {presets.map((p, i) => (
                <View key={i} style={styles.presetCell}>
                  <Text style={styles.tierLabel}>{copy.dating.tierNames[TIERS[i]]}</Text>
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

        <Section title={copy.settings.dailyLimit}>
          <MainnetOnly>
            <Field label={`USD per day, 0-${SPEND_LIMITS.maxDailyCapUsd}`}>
              <Num testID="daily-cap" value={dailyCap} onChange={setDailyCap} />
            </Field>
          </MainnetOnly>
        </Section>

        <Section title={copy.settings.maxSlippage}>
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

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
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
    tierLabel: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 12 },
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
