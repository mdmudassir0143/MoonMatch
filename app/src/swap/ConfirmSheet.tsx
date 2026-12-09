import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { Attribution } from '../components/Attribution'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { copy } from '../copy'
import { formatEntryPrice, formatQty, formatSignedUsd } from '../dates/money'
import { dropLossUsd } from '../dates/tiers'
import { fonts, radii, spacing, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { useConfirm, type ConfirmDate, type ConfirmQuote, type PracticeConfirm } from './confirmStore'

interface Props {
  quote: ConfirmQuote
  side: 'buy' | 'sell'
  percent?: number
  /** A buy made as a date ("Dinner with PAXG", "Change amount"). */
  date?: ConfirmDate
  onConfirm: () => void
  onCancel: () => void
  /** Back to the tier sheet (dates only). */
  onChange?: () => void
}

const HIGH_IMPACT_PCT = 5

function Row({ label, value, tone }: { label: string; value: string; tone?: 'down' | 'crush' }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[
          styles.rowValue,
          tone === 'down' && { color: colors.down },
          tone === 'crush' && { color: colors.crush },
        ]}
      >
        {value}
      </Text>
    </View>
  )
}

function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          {children}
        </View>
      </View>
    </Modal>
  )
}

function Head({
  symbol,
  imageUrl,
  title,
  sub,
}: {
  symbol: string
  imageUrl: string | null
  title: string
  sub: ReactNode
}) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.head}>
      <Avatar name={symbol} uri={imageUrl} size={44} />
      <View style={styles.grow}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.subRow}>{sub}</View>
      </View>
    </View>
  )
}

/** Real confirm sheet. A buy is a date (mockup step 4); a sell keeps the plain Cancel / Confirm sheet. */
export function ConfirmSheet({ quote, side, percent, date, onConfirm, onCancel, onChange }: Props) {
  const styles = useThemedStyles(makeStyles)

  const impactHigh = quote.priceImpactPct > HIGH_IMPACT_PCT
  if (side === 'buy') {
    const back = onChange ?? onCancel
    return (
      <Sheet onClose={back}>
        <Head
          symbol={quote.symbol}
          imageUrl={date?.imageUrl ?? null}
          title={
            date ? copy.dating.confirmTitle(date.tier, quote.symbol) : copy.dating.confirmTitle('custom', quote.symbol)
          }
          sub={<Text style={styles.sub}>{copy.dating.checkDetails}</Text>}
        />
        <View style={styles.receipt}>
          <Row label={copy.dating.youPay} value={copy.dating.payInSol(quote.usd)} />
          <Row
            label={copy.dating.youGet}
            value={quote.outAmount === null ? quote.symbol : `~${quote.outAmount} ${quote.symbol}`}
          />
          <Row
            label={copy.dating.priceImpact}
            value={`${quote.priceImpactPct}%`}
            tone={impactHigh ? 'down' : undefined}
          />
          <Row label={copy.dating.maxSlippage} value={`${quote.slippageBps / 100}%`} />
          <Row label={copy.dating.ifDrops} value={formatSignedUsd(dropLossUsd(quote.usd))} tone="down" />
        </View>
        <Attribution align="start" />
        <Button label={copy.dating.confirmInWallet} icon="wallet" onPress={onConfirm} testID="confirm-wallet" />
        <Pressable onPress={back} accessibilityRole="button" hitSlop={8} testID="change-amount">
          <Text style={styles.link}>{copy.dating.changeAmount}</Text>
        </Pressable>
      </Sheet>
    )
  }
  return (
    <Sheet onClose={onCancel}>
      <Text style={styles.bigTitle}>Confirm sell</Text>
      <View style={styles.receipt}>
        <Text style={styles.line}>{`You sell ~${percent}% of your ${quote.symbol}`}</Text>
        <Text style={styles.line}>{`You get ~$${quote.usd.toFixed(2)} in SOL`}</Text>
        <View style={styles.divider} />
        <Text style={[styles.meta, impactHigh && styles.danger]}>{`Price impact ${quote.priceImpactPct}%`}</Text>
        <Text style={styles.meta}>{`Max slippage ${quote.slippageBps / 100}%`}</Text>
      </View>
      <Attribution align="start" />
      <View style={styles.buttons}>
        <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.btn} />
        <Button label="Confirm" onPress={onConfirm} style={styles.btn} />
      </View>
    </Sheet>
  )
}

/** Practice confirm sheet (mockup Practice step 3): play money, live price, free devnet signature. */
export function PracticeConfirmSheet({
  practice,
  onConfirm,
  onChange,
}: {
  practice: PracticeConfirm
  onConfirm: () => void
  onChange: () => void
}) {
  const styles = useThemedStyles(makeStyles)

  const { symbol, imageUrl, tier, usd, priceUsd } = practice
  const qty = priceUsd !== null && priceUsd > 0 ? usd / priceUsd : null
  return (
    <Sheet onClose={onChange}>
      <Head
        symbol={symbol}
        imageUrl={imageUrl}
        title={copy.dating.confirmTitle(tier, symbol)}
        sub={
          <>
            <Text style={styles.tag}>{copy.dating.practiceTag}</Text>
            <Text style={styles.sub}>{copy.dating.noRealMoney}</Text>
          </>
        }
      />
      <View style={styles.receipt}>
        <Row label={copy.dating.fromBankroll} value={copy.dating.practiceUsd(usd)} />
        <Row label={copy.dating.youdHold} value={qty === null ? symbol : `~${formatQty(qty)} ${symbol}`} />
        <Row label={copy.dating.atPrice} value={copy.dating.live(formatEntryPrice(priceUsd))} />
        <Row label={copy.dating.ifDrops} value={formatSignedUsd(dropLossUsd(usd))} tone="down" />
        <Row label={copy.dating.networkFee} value={copy.dating.freeDevnet} tone="crush" />
      </View>
      <Button label={copy.dating.signToSave} icon="wallet" onPress={onConfirm} testID="sign-to-save" />
      <Text style={styles.note}>{copy.dating.practiceNote}</Text>
      <Pressable onPress={onChange} accessibilityRole="button" hitSlop={8} testID="change-amount">
        <Text style={styles.link}>{copy.dating.changeAmount}</Text>
      </Pressable>
    </Sheet>
  )
}

/** Mount once at the root; renders whatever `requestConfirm` / `requestPracticeConfirm` queued. */
export function ConfirmSheetHost() {
  const request = useConfirm((s) => s.request)
  if (!request) return null
  if (request.type === 'practice') {
    return (
      <PracticeConfirmSheet
        practice={request.practice}
        onConfirm={() => request.resolve(true)}
        onChange={() => request.resolve('change')}
      />
    )
  }
  return (
    <ConfirmSheet
      quote={request.quote}
      side={request.side}
      percent={request.percent}
      date={request.date}
      onConfirm={() => request.resolve(true)}
      onCancel={() => request.resolve(false)}
      onChange={request.date ? () => request.resolve('change') : undefined}
    />
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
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
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    grow: { flex: 1, minWidth: 0 },
    title: { fontFamily: fonts.display, color: colors.text, fontSize: 24, letterSpacing: -0.5 },
    bigTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 28, letterSpacing: -0.5 },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    sub: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13 },
    tag: {
      fontFamily: fonts.uiBold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.crush,
      backgroundColor: colors.crushTint,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    receipt: { backgroundColor: colors.surface2, borderRadius: 16, padding: 16, gap: 10 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
    rowLabel: { fontFamily: fonts.ui, color: colors.muted, fontSize: 15 },
    rowValue: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, flexShrink: 1, textAlign: 'right' },
    line: { color: colors.text, fontFamily: fonts.uiSemiBold, fontSize: 16 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: 4 },
    meta: { color: colors.muted, fontFamily: fonts.mono, fontSize: 13 },
    danger: { color: colors.down },
    buttons: { flexDirection: 'row', gap: 12, marginTop: 4 },
    btn: { flex: 1 },
    link: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 14, textAlign: 'center', padding: spacing.xs },
    note: { fontFamily: fonts.ui, color: colors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  })
