import type { Tier } from '@moonmatch/shared'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { api } from '../api'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { useStore } from '../state/store'
import { fonts, radii, spacing, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { useBankroll } from './bankrollStore'
import { dailyRemainingUsd } from './dailySpend'
import { useDateSheet, type DateRequest } from './dateSheetStore'
import { formatTierUsd } from './money'
import {
  customCap,
  initialTier,
  parseAmount,
  pressKey,
  quickPicks,
  tierAmounts,
  tierOptions,
  validateCustom,
  type DateChoice,
  type DateLimits,
} from './tiers'

const TIER_ICON = (colors: Palette): Record<Tier, { name: IconName; color: string }> => ({
  coffee: { name: 'coffee', color: colors.warn },
  dinner: { name: 'fork-knife', color: colors.brand },
  weekend: { name: 'airplane-tilt', color: colors.crush },
  custom: { name: 'pencil-simple', color: colors.muted },
})

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const

interface Props {
  request: DateRequest
  amounts: number[]
  limits: DateLimits
  /** Last date chosen in this mode. */
  last?: DateChoice
  /** Practice: the bankroll is still loading. */
  cashLoading?: boolean
  onChoose: (c: DateChoice) => void
  onPass: () => void
}

const amountText = (usd: number) => String(Math.round(usd * 100) / 100)

/** "How serious are you?": Coffee / Dinner / Weekend away / Custom, then "Go on a $X date". */
export function DateSheet({ request, amounts, limits, last, cashLoading, onChoose, onPass }: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const { network } = request
  const options = useMemo(() => tierOptions(network, amounts, limits), [network, amounts, limits])

  const pickInitial = (): { tier: Tier; customUsd: number | null } => {
    const from = request.initial ?? (request.kind === 'super' ? null : last)
    if (from?.tier === 'custom' && validateCustom(network, from.usd, limits) === null) {
      return { tier: 'custom', customUsd: from.usd }
    }
    const lastFixed = from && from.tier !== 'custom' ? from.tier : undefined
    return { tier: initialTier(request.kind, lastFixed, options), customUsd: null }
  }

  const [sel, setSel] = useState(pickInitial)
  const [view, setView] = useState<'tiers' | 'custom'>('tiers')
  const [text, setText] = useState('')
  // Until the user picks, follow the limits as they load (Practice cash arrives after the sheet opens).
  const touched = useRef(false)
  useEffect(() => {
    if (!touched.current) setSel(pickInitial())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options])

  const selected = sel.tier === 'custom' ? null : options.find((o) => o.tier === sel.tier)
  const usd = sel.tier === 'custom' ? sel.customUsd : (selected?.usd ?? null)
  const canGo =
    usd !== null && (sel.tier === 'custom' ? validateCustom(network, usd, limits) === null : !selected?.disabled)

  const cap = customCap(network, limits)
  const typed = parseAmount(text)
  const customError = text === '' ? null : validateCustom(network, typed, limits)
  const customOk = text !== '' && customError === null

  const openCustom = () => {
    touched.current = true
    setText(sel.customUsd !== null ? amountText(sel.customUsd) : '')
    setView('custom')
  }

  return (
    <Modal
      transparent
      animationType="slide"
      visible
      onRequestClose={view === 'custom' ? () => setView('tiers') : onPass}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet} testID="date-sheet">
          <View style={styles.grabber} />
          {view === 'tiers' ? (
            <>
              <View style={styles.head}>
                <Avatar name={request.symbol} uri={request.imageUrl} size={44} />
                <View style={styles.grow}>
                  <Text style={styles.title}>{copy.dating.sheetTitle}</Text>
                  {network === 'devnet' ? (
                    <Text style={styles.sub}>
                      {copy.dating.practiceWith(request.symbol)}
                      <Text style={{ color: colors.crush }}>{copy.dating.playMoney}</Text>
                    </Text>
                  ) : (
                    <Text style={styles.sub}>{copy.dating.pickWith(request.symbol)}</Text>
                  )}
                </View>
              </View>
              <View style={styles.grid}>
                {options.map((o) => (
                  <TierTile
                    key={o.tier}
                    tier={o.tier}
                    amount={formatTierUsd(o.usd)}
                    selected={sel.tier === o.tier}
                    disabled={o.disabled}
                    reason={o.reason}
                    onPress={() => {
                      touched.current = true
                      setSel((s) => ({ ...s, tier: o.tier }))
                    }}
                  />
                ))}
                <TierTile
                  tier="custom"
                  amount={sel.customUsd !== null ? formatTierUsd(sel.customUsd) : copy.dating.yourCall}
                  muted={sel.customUsd === null}
                  selected={sel.tier === 'custom'}
                  onPress={openCustom}
                />
              </View>
              {network === 'devnet' ? (
                <Text style={styles.left} testID="bankroll-left">
                  {limits.cashUsd !== null
                    ? copy.dating.left(limits.cashUsd)
                    : cashLoading
                      ? copy.dating.checkingBankroll
                      : ' '}
                </Text>
              ) : null}
              <Button
                label={usd !== null ? copy.dating.go(network, usd) : copy.dating.sheetTitle}
                icon="heart"
                iconWeight="fill"
                disabled={!canGo}
                onPress={() => {
                  if (canGo && usd !== null) onChoose({ tier: sel.tier, usd })
                }}
                testID="date-go"
              />
              <Pressable onPress={onPass} accessibilityRole="button" hitSlop={8} testID="date-pass">
                <Text style={styles.link}>{copy.dating.pass}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.head}>
                <Pressable
                  onPress={() => setView('tiers')}
                  accessibilityRole="button"
                  accessibilityLabel={copy.dating.back}
                  hitSlop={10}
                >
                  <Icon name="caret-left" size={22} />
                </Pressable>
                <Text style={styles.title}>{copy.dating.customTitle}</Text>
              </View>
              <Text style={styles.amount} testID="custom-amount">{`$${text === '' ? '0' : text}`}</Text>
              <View style={styles.quick}>
                {quickPicks(network, cap).map((q) => {
                  const off = !(q.usd > 0) || validateCustom(network, q.usd, limits) !== null
                  return (
                    <Pressable
                      key={q.label}
                      onPress={() => setText(amountText(q.usd))}
                      disabled={off}
                      accessibilityRole="button"
                      accessibilityLabel={q.label}
                      accessibilityState={{ disabled: off }}
                      style={[styles.chip, off && styles.off]}
                    >
                      <Text style={styles.chipText}>{q.label}</Text>
                    </Pressable>
                  )
                })}
              </View>
              <Text style={[styles.reason, styles.center]}>{customError ?? ' '}</Text>
              <View style={styles.keys}>
                {KEYS.map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => setText((t) => pressKey(t, k))}
                    accessibilityRole="button"
                    accessibilityLabel={k === 'back' ? copy.dating.deleteDigit : k}
                    style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                  >
                    {k === 'back' ? <Icon name="backspace" size={22} /> : <Text style={styles.keyText}>{k}</Text>}
                  </Pressable>
                ))}
              </View>
              <Button
                label={copy.dating.go(network, customOk ? typed : 0).replace(' $0 ', ' ')}
                disabled={!customOk}
                onPress={() => {
                  if (!customOk) return
                  setSel({ tier: 'custom', customUsd: typed })
                  onChoose({ tier: 'custom', usd: Math.round(typed * 100) / 100 })
                }}
                testID="custom-go"
              />
            </>
          )}
        </View>
      </View>
    </Modal>
  )
}

function TierTile({
  tier,
  amount,
  selected,
  disabled,
  reason,
  muted,
  onPress,
}: {
  tier: Tier
  amount: string
  selected: boolean
  disabled?: boolean
  reason?: string | null
  muted?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const icon = TIER_ICON(colors)[tier]
  const name = copy.dating.tierNames[tier]
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={`${name}, ${amount}${reason ? `, ${reason}` : ''}`}
      accessibilityState={{ selected, disabled: !!disabled }}
      testID={`tier-${tier}`}
      style={[styles.tile, selected && styles.tileOn, disabled && styles.off]}
    >
      <Icon name={icon.name} size={22} color={icon.color} />
      <Text style={styles.tierName}>{name}</Text>
      <Text style={[styles.tierAmount, muted && styles.tierMuted]}>{amount}</Text>
      {reason ? (
        <Text style={styles.reason} numberOfLines={1}>
          {reason}
        </Text>
      ) : null}
    </Pressable>
  )
}

/** Mount once at the root; renders whatever `requestDate` asked for, with the mode's limits. */
export function DateSheetHost() {
  const request = useDateSheet((s) => s.request)
  const me = useStore((s) => s.me)
  const wallet = useStore((s) => s.wallet)
  const spentToday = useStore((s) => s.spentToday)
  const lastDate = useStore((s) => s.lastDate)
  const bankroll = useBankroll((s) => s.bankroll)
  const bankrollStatus = useBankroll((s) => s.status)
  const network = request?.network

  useEffect(() => {
    if (network === 'devnet') void useBankroll.getState().load()
    // Real tiers are the saved presets: load them if the profile is not in yet.
    if (network === 'mainnet' && !useStore.getState().me) {
      api.me().then(
        (m) => useStore.getState().setMe(m),
        () => {},
      )
    }
  }, [network, request])

  const amounts = useMemo(() => (network ? tierAmounts(network, me?.spend.presetsUsd) : []), [network, me])
  const cashUsd = bankroll?.cashUsd ?? null
  const daily = dailyRemainingUsd(me, spentToday, wallet)
  const limits = useMemo<DateLimits>(
    () => (network === 'devnet' ? { cashUsd, dailyRemainingUsd: null } : { cashUsd: null, dailyRemainingUsd: daily }),
    [network, cashUsd, daily],
  )
  if (!request || !network) return null
  return (
    <DateSheet
      key={`${request.mint}:${request.initial?.tier ?? ''}`}
      request={request}
      amounts={amounts}
      limits={limits}
      last={lastDate[network]}
      cashLoading={bankrollStatus === 'loading'}
      onChoose={(c) => {
        useStore.getState().setLastDate(network, c)
        request.resolve(c)
      }}
      onPass={() => request.resolve(null)}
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
      marginBottom: 4,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    grow: { flex: 1, minWidth: 0 },
    title: { fontFamily: fonts.display, color: colors.text, fontSize: 24, letterSpacing: -0.5 },
    sub: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 2 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    tile: {
      flexBasis: '47%',
      flexGrow: 1,
      backgroundColor: colors.surface2,
      borderRadius: radii.md,
      padding: 14,
      borderWidth: 2,
      borderColor: 'transparent',
      gap: 2,
    },
    tileOn: { borderColor: colors.brand, backgroundColor: colors.brandTint },
    tierName: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, marginTop: 6 },
    tierAmount: { fontFamily: fonts.display, color: colors.text, fontSize: 24 },
    tierMuted: { color: colors.muted, fontSize: 18 },
    reason: { fontFamily: fonts.uiMedium, color: colors.muted, fontSize: 12 },
    center: { textAlign: 'center' },
    off: { opacity: 0.45 },
    left: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, textAlign: 'center' },
    link: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 14, textAlign: 'center', padding: spacing.xs },
    amount: { fontFamily: fonts.display, color: colors.text, fontSize: 52, textAlign: 'center', letterSpacing: -1 },
    quick: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.pill, backgroundColor: colors.surface2 },
    chipText: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 13 },
    keys: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    key: {
      flexBasis: '31%',
      flexGrow: 1,
      minHeight: 50,
      borderRadius: radii.sm + 4,
      backgroundColor: colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keyPressed: { backgroundColor: colors.line },
    keyText: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 20 },
  })
