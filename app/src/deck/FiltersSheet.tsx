import type { Dealbreakers } from '@moonmatch/shared'
import { useRef, useState } from 'react'
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { useStore } from '../state/store'
import { fonts, radii, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { formatCompact } from './format'

const LIQUIDITY_STEPS = [0, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000]
const TOP10_STEPS = [30, 40, 50, 60, 70, 80, 90]
const AGE_STEPS = [0, 1, 6, 12, 24, 72, 168]

/** Ascending steps including `value`, so a custom value typed in Settings stays selectable. */
export function stepsWith(steps: number[], value: number): number[] {
  return (steps.includes(value) ? [...steps] : [...steps, value]).sort((a, b) => a - b)
}

/** Nearest step index for a touch `x` px from the track's left edge (clamped to the track). */
export function stepIndexForX(x: number, width: number, count: number): number {
  if (width <= 0 || count <= 1) return 0
  const ratio = Math.max(0, Math.min(1, x / width))
  return Math.round(ratio * (count - 1))
}

const liquidityLabel = (v: number) => (v === 0 ? copy.filters.any : formatCompact(v, '$'))
const top10Label = (v: number | null) => (v === null ? copy.filters.off : `${v}%`)
const ageLabel = (h: number) => (h >= 24 && h % 24 === 0 ? `${h / 24} d` : `${h} h`)

/** Dealbreakers as a bottom sheet from the deck; "Show tokens" applies them (and resets the deck). */
export function FiltersSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <Sheet onClose={onClose} /> : null}
    </Modal>
  )
}

function Sheet({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const [draft, setDraft] = useState<Dealbreakers>(() => useStore.getState().dealbreakers)
  const patch = (p: Partial<Dealbreakers>) => setDraft((d) => ({ ...d, ...p }))

  const apply = () => {
    const s = useStore.getState()
    // Setting dealbreakers resets the deck, so only when something changed.
    if (JSON.stringify(draft) !== JSON.stringify(s.dealbreakers)) s.setDealbreakers(draft)
    onClose()
  }

  const top10Options: (number | null)[] = [
    null,
    ...stepsWith(TOP10_STEPS, draft.maxTop10Pct ?? TOP10_STEPS[0]).reverse(),
  ]

  return (
    <View style={styles.backdrop}>
      <Pressable style={styles.dismissArea} onPress={onClose} accessibilityElementsHidden />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>{copy.filters.title}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={copy.filters.close}>
            <Icon name="x" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <Text style={styles.subtitle}>{copy.filters.subtitle}</Text>

        <Toggle
          label={copy.filters.mint}
          value={draft.hideMintAuthority}
          onChange={(v) => patch({ hideMintAuthority: v })}
        />
        <Toggle
          label={copy.filters.freeze}
          value={draft.hideFreezeAuthority}
          onChange={(v) => patch({ hideFreezeAuthority: v })}
        />
        <Toggle
          label={copy.filters.honeypot}
          value={draft.hideHoneypots}
          onChange={(v) => patch({ hideHoneypots: v })}
        />

        <StepSlider
          label={copy.filters.minLiquidity}
          options={stepsWith(LIQUIDITY_STEPS, draft.minLiquidityUsd)}
          value={draft.minLiquidityUsd}
          format={liquidityLabel}
          onChange={(v) => patch({ minLiquidityUsd: v })}
        />
        <StepSlider
          label={copy.filters.maxTop10}
          options={top10Options}
          value={draft.maxTop10Pct}
          format={top10Label}
          onChange={(v) => patch({ maxTop10Pct: v })}
        />
        <StepSlider
          label={copy.filters.minAge}
          options={stepsWith(AGE_STEPS, draft.minPoolAgeHours)}
          value={draft.minPoolAgeHours}
          format={ageLabel}
          onChange={(v) => patch({ minPoolAgeHours: v })}
          last
        />

        <Button label={copy.showTokens} onPress={apply} style={styles.cta} />
      </SafeAreaView>
    </View>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.brand, false: colors.line }}
        thumbColor={colors.onBrand}
      />
    </View>
  )
}

function StepSlider<T>({
  label,
  options,
  value,
  format,
  onChange,
  last,
}: {
  label: string
  options: T[]
  value: T
  format: (v: T) => string
  onChange: (v: T) => void
  last?: boolean
}) {
  const styles = useThemedStyles(makeStyles)

  const [width, setWidth] = useState(0)
  /** Track's left edge in page coordinates, captured at touch start (children ignore touches). */
  const trackPageX = useRef(0)
  const index = Math.max(0, options.indexOf(value))
  const max = options.length - 1
  const select = (i: number) => onChange(options[Math.max(0, Math.min(max, i))])
  const onGrant = (e: GestureResponderEvent) => {
    // The rail / fill / thumb have pointerEvents="none", so locationX is relative to the track itself.
    trackPageX.current = e.nativeEvent.pageX - e.nativeEvent.locationX
    select(stepIndexForX(e.nativeEvent.locationX, width, options.length))
  }
  const onMove = (e: GestureResponderEvent) =>
    select(stepIndexForX(e.nativeEvent.pageX - trackPageX.current, width, options.length))
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') select(index + 1)
    if (e.nativeEvent.actionName === 'decrement') select(index - 1)
  }
  const pct = max === 0 ? 0 : (index / max) * 100
  return (
    <View style={[styles.sliderRow, !last && styles.divider]}>
      <View style={styles.sliderHead}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.value}>{format(value)}</Text>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onGrant}
        onResponderMove={onMove}
        style={[styles.track, index === 0 && styles.trackOff]}
      >
        <View style={styles.rail} pointerEvents="none" />
        <View style={[styles.fill, { width: `${pct}%` }]} pointerEvents="none" />
        <View style={[styles.thumb, { left: `${pct}%` }]} pointerEvents="none" />
      </View>
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    dismissArea: { flex: 1 },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14 },
    title: { ...typography.display, fontSize: 26 },
    subtitle: { ...typography.muted, marginTop: 4, marginBottom: 8 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    rowLabel: { ...typography.body, fontSize: 15 },
    sliderRow: { paddingVertical: 14 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
    sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    value: { fontFamily: fonts.uiBold, fontSize: 15, color: colors.text },
    track: { height: 28, justifyContent: 'center', marginTop: 6 },
    trackOff: { opacity: 0.5 },
    rail: { height: 4, borderRadius: 2, backgroundColor: colors.surface2 },
    fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: colors.brand },
    thumb: {
      position: 'absolute',
      width: 20,
      height: 20,
      marginLeft: -10,
      borderRadius: 10,
      backgroundColor: colors.text,
    },
    cta: { marginTop: 16 },
  })
