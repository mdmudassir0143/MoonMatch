import { PRACTICE } from '@moonmatch/shared'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { api } from '../api'
import { Button } from '../components/Button'
import { confirm } from '../components/Dialog'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { useMatches } from '../matches/matchesStore'
import { colors, fonts, radii, spacing, typography } from '../theme'
import { useBankroll } from './bankrollStore'
import { formatSignedPct, formatUsd } from './money'

/**
 * You tab, Practice (mockup Practice step 7): total value, change vs $1,000, on dates vs free, open dates and
 * "Reset bankroll to $1,000". `onReset` lets the screen refresh what else depends on the run (Hall of Flames).
 */
export function BankrollCard({ onReset }: { onReset?: () => void }) {
  const bankroll = useBankroll((s) => s.bankroll)
  const status = useBankroll((s) => s.status)
  const [resetting, setResetting] = useState(false)

  async function reset() {
    const ok = await confirm({
      title: copy.bankroll.resetTitle,
      message: copy.bankroll.resetBody,
      confirmLabel: copy.bankroll.resetConfirm,
      cancelLabel: copy.cancel,
      tone: 'danger',
      icon: 'arrow-counter-clockwise',
      confirmTestID: 'confirm-reset',
    })
    if (!ok) return
    setResetting(true)
    try {
      useBankroll.getState().set(await api.resetBankroll())
      toast(copy.bankroll.resetDone, 'success')
      void useMatches.getState().load('devnet')
      onReset?.()
    } catch {
      toast(copy.bankroll.resetFailed, 'error')
    } finally {
      setResetting(false)
    }
  }

  if (!bankroll) {
    return (
      <View style={styles.card} testID="bankroll-card">
        <Text style={styles.eyebrow}>{copy.bankroll.title}</Text>
        {status === 'error' ? (
          <Pressable
            onPress={() => void useBankroll.getState().load()}
            accessibilityRole="button"
            accessibilityLabel={copy.bankroll.retry}
          >
            <Text style={styles.muted}>{`${copy.bankroll.error}. Retry`}</Text>
          </Pressable>
        ) : (
          <View style={styles.skeleton} />
        )}
      </View>
    )
  }

  const delta = Math.round((bankroll.valueUsd - PRACTICE.bankrollUsd) * 100) / 100
  const tone = delta > 0 ? colors.up : delta < 0 ? colors.down : colors.muted
  const total = bankroll.onDatesUsd + bankroll.cashUsd
  const share = total > 0 ? Math.min(1, Math.max(0, bankroll.onDatesUsd / total)) : 0

  return (
    <View style={styles.wrap}>
      <View style={styles.card} testID="bankroll-card">
        <Text style={styles.eyebrow}>{copy.bankroll.title}</Text>
        <Text style={styles.value}>{formatUsd(bankroll.valueUsd)}</Text>
        <Text style={[styles.change, { color: tone }]}>{copy.bankroll.allTime(delta, bankroll.changePct)}</Text>
        <View style={styles.bar}>
          {share > 0 ? <View testID="bar-dates" style={{ flex: share, backgroundColor: colors.crush }} /> : null}
          {share < 1 ? <View style={{ flex: 1 - share }} /> : null}
        </View>
        <View style={styles.split}>
          <Text style={styles.muted}>{copy.bankroll.onDates(bankroll.onDatesUsd)}</Text>
          <Text style={styles.muted}>{copy.bankroll.free(bankroll.cashUsd)}</Text>
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>{copy.bankroll.openDates}</Text>
        {bankroll.open.length === 0 ? (
          <Text style={styles.muted}>{copy.bankroll.noOpenDates}</Text>
        ) : (
          bankroll.open.map((p, i) => {
            const c = p.pnlPct === null ? colors.muted : p.pnlPct < 0 ? colors.down : colors.up
            return (
              <View key={p.mint} style={[styles.openRow, i < bankroll.open.length - 1 && styles.divider]}>
                <Text style={styles.openName} numberOfLines={1}>
                  {copy.bankroll.openRow(p.symbol, p.tier)}
                </Text>
                <Text style={[styles.openPct, { color: c }]}>{formatSignedPct(p.pnlPct)}</Text>
              </View>
            )
          })
        )}
      </View>
      <Button
        label={copy.bankroll.reset}
        icon="arrow-counter-clockwise"
        variant="secondary"
        onPress={() => void reset()}
        loading={resetting}
        testID="reset-bankroll"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 14, marginTop: 16, gap: 10 },
  card: { padding: 14, gap: 6, borderRadius: radii.md, backgroundColor: colors.surface },
  eyebrow: { ...typography.eyebrow },
  value: { fontFamily: fonts.display, color: colors.text, fontSize: 36, letterSpacing: -0.6 },
  change: { fontFamily: fonts.uiBold, fontSize: 14 },
  bar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    marginTop: 8,
  },
  split: { flexDirection: 'row', justifyContent: 'space-between' },
  muted: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13 },
  skeleton: { height: 40, borderRadius: radii.sm, backgroundColor: colors.surface2 },
  openRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, gap: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  openName: { fontFamily: fonts.uiMedium, color: colors.text, fontSize: 15, flexShrink: 1 },
  openPct: { fontFamily: fonts.uiBold, fontSize: 15 },
})
