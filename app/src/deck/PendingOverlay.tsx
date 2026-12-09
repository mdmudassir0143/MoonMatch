import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { useStore } from '../state/store'
import { fonts, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { checklist, useSwipeProgress, type ChecklistState } from './swipeProgress'

const look = (colors: Palette): Record<ChecklistState, { icon: IconName; color: string; a11y: string }> => ({
  checking: { icon: 'circle-notch', color: colors.muted, a11y: 'checking' },
  done: { icon: 'check', color: colors.up, a11y: 'done' },
  active: { icon: 'circle-notch', color: colors.text, a11y: 'in progress' },
  todo: { icon: 'circle', color: colors.muted, a11y: 'to do' },
  skipped: { icon: 'check', color: colors.muted, a11y: 'not needed' },
})

/**
 * Covers the committed card (which stays on screen, tilted) while its Like / Crush is in flight,
 * with a checklist driven by real progress. Renders nothing unless `mint` is the tracked swipe.
 */
export function PendingOverlay({ mint, symbol }: { mint: string; symbol: string }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const tracked = useSwipeProgress((s) => s.mint)
  const step = useSwipeProgress((s) => s.step)
  const toppedUp = useSwipeProgress((s) => s.toppedUp)
  const tier = useSwipeProgress((s) => s.tier)
  const network = useStore((s) => s.network)
  // Hidden while the tier / confirm sheets are open: the held card shows behind them.
  if (tracked !== mint || step === 'choosing') return null
  return (
    <View style={styles.overlay} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.brand} />
      <Text style={styles.title}>{tier ? copy.pending.gettingReady(tier) : copy.pending.title(symbol)}</Text>
      <View style={styles.steps}>
        {checklist(network, step, toppedUp).map((item) => {
          const l = look(colors)[item.state]
          return (
            <View key={item.label} style={styles.step} accessible accessibilityLabel={`${item.label}: ${l.a11y}`}>
              <Icon name={l.icon} size={16} color={l.color} />
              <Text style={[styles.stepText, { color: item.state === 'active' ? colors.text : l.color }]}>
                {item.label}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    overlay: {
      ...(StyleSheet.absoluteFill as object),
      backgroundColor: colors.veil,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingHorizontal: 24,
      zIndex: 3,
    },
    title: { fontFamily: fonts.uiBold, fontSize: 17, color: colors.text, textAlign: 'center' },
    steps: { gap: 8, marginTop: 4 },
    step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stepText: { fontFamily: fonts.uiMedium, fontSize: 14 },
  })
