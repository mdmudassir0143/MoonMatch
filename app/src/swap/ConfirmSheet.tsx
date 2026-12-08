import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, fontSizes, radii, spacing } from '../theme'
import { useConfirm, type ConfirmQuote } from './confirmStore'

interface Props {
  quote: ConfirmQuote
  side: 'buy' | 'sell'
  percent?: number
  onConfirm: () => void
  onCancel: () => void
}

const HIGH_IMPACT_PCT = 5

export function ConfirmSheet({ quote, side, percent, onConfirm, onCancel }: Props) {
  const usd = quote.usd.toFixed(2)
  const pay = side === 'buy' ? `You pay ~$${usd} in SOL` : `You sell ~${percent}% of your ${quote.symbol}`
  const get =
    side === 'sell'
      ? `You get ~$${usd} in SOL`
      : quote.outAmount === null
        ? `You get ${quote.symbol}`
        : `You get ~${quote.outAmount} ${quote.symbol}`
  const impactHigh = quote.priceImpactPct > HIGH_IMPACT_PCT
  return (
    <Modal transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{side === 'buy' ? 'Confirm buy' : 'Confirm sell'}</Text>
          <Text style={styles.line}>{pay}</Text>
          <Text style={styles.line}>{get}</Text>
          <Text style={[styles.meta, impactHigh && styles.danger]}>{`Price impact ${quote.priceImpactPct}%`}</Text>
          <Text style={styles.meta}>{`Max slippage ${quote.slippageBps / 100}%`}</Text>
          <Text style={styles.attr}>{ATTRIBUTION_TEXT}</Text>
          <View style={styles.row}>
            <Pressable onPress={onCancel} style={[styles.btn, styles.cancel]}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={onConfirm} style={[styles.btn, styles.confirm]}>
              <Text style={styles.confirmText}>Confirm</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  )
}

/** Mount once at the root; renders whatever `requestConfirm` queued. */
export function ConfirmSheetHost() {
  const request = useConfirm((s) => s.request)
  if (!request) return null
  return (
    <ConfirmSheet
      quote={request.quote}
      side={request.side}
      percent={request.percent}
      onConfirm={() => request.resolve(true)}
      onCancel={() => request.resolve(false)}
    />
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '900', marginBottom: spacing.sm },
  line: { color: colors.text, fontSize: fontSizes.md, fontWeight: '700' },
  meta: { color: colors.textDim, fontSize: fontSizes.sm },
  danger: { color: colors.red, fontWeight: '800' },
  attr: { color: colors.textDim, fontSize: 10, opacity: 0.8 },
  row: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  btn: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radii.pill },
  cancel: { backgroundColor: colors.surfaceAlt },
  cancelText: { color: colors.text, fontWeight: '700' },
  confirm: { backgroundColor: colors.primary },
  confirmText: { color: colors.primaryText, fontWeight: '800' },
})
