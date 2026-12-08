import { Modal, StyleSheet, Text, View } from 'react-native'
import { Attribution } from '../components/Attribution'
import { Button } from '../components/Button'
import { colors, fonts, radii, spacing } from '../theme'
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
          <View style={styles.grabber} />
          <Text style={styles.title}>{side === 'buy' ? 'Confirm buy' : 'Confirm sell'}</Text>
          <View style={styles.receipt}>
            <Text style={styles.line}>{pay}</Text>
            <Text style={styles.line}>{get}</Text>
            <View style={styles.divider} />
            <Text style={[styles.meta, impactHigh && styles.danger]}>{`Price impact ${quote.priceImpactPct}%`}</Text>
            <Text style={styles.meta}>{`Max slippage ${quote.slippageBps / 100}%`}</Text>
          </View>
          <Attribution align="start" />
          <View style={styles.row}>
            <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.btn} />
            <Button label="Confirm" onPress={onConfirm} style={styles.btn} />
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
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,15,17,0.78)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: spacing.lg,
    gap: 12,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginBottom: 6,
  },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 28, letterSpacing: -0.5 },
  receipt: { backgroundColor: colors.surface2, borderRadius: 16, padding: 16, gap: 8 },
  line: { color: colors.text, fontFamily: fonts.uiSemiBold, fontSize: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: 4 },
  meta: { color: colors.muted, fontFamily: fonts.mono, fontSize: 13 },
  danger: { color: colors.down },
  row: { flexDirection: 'row', gap: 12, marginTop: 4 },
  btn: { flex: 1 },
})
