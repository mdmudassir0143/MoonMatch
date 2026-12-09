import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { copy } from '../copy'
import { fonts, type Theme } from '../theme'
import { useThemedStyles } from '../useTheme'
import type { PracticeTarget } from './flow'
import { HintPill, type HintKind } from './HintPill'
import { PracticeCard } from './PracticeCard'

const t = copy.tutorial
/** How long the "Nice." pill shows before the next step. */
export const ADVANCE_MS = 900

// Bundled with the app so the logos show instantly, even offline (no fetch on the card).
const ETH_IMAGE = require('../../assets/images/onboarding/eth.png')
const SOL_IMAGE = require('../../assets/images/onboarding/sol.png')

const CARDS: Record<PracticeTarget, { name: string; meta: string; image: number; fill: 'ethFill' | 'solFill' }> = {
  left: { name: t.ethName, meta: t.ethMeta, image: ETH_IMAGE, fill: 'ethFill' },
  right: { name: t.solName, meta: t.solMeta, image: SOL_IMAGE, fill: 'solFill' },
}

const HINTS: Record<PracticeTarget, Record<HintKind, string>> = {
  left: { idle: t.hintLeft, ok: t.okLeft, wrong: t.wrongLeft },
  right: { idle: t.hintRight, ok: t.okRight, wrong: t.wrongRight },
}

/**
 * Steps 2 and 3: a title, a one-line lesson and a real card to drag. The right direction shows the success pill,
 * buzzes and moves on after ADVANCE_MS; the wrong one shakes an amber "Other way" pill.
 */
export function PracticeStep({
  target,
  title,
  subtitle,
  onDone,
}: {
  target: PracticeTarget
  title: string
  subtitle: ReactNode
  onDone: () => void
}) {
  const styles = useThemedStyles(makeStyles)
  const [hint, setHint] = useState<{ kind: HintKind; pulse: number }>({ kind: 'idle', pulse: 0 })
  const passed = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const onResult = (outcome: 'success' | 'wrong') => {
    if (passed.current) return
    if (outcome === 'wrong') {
      setHint((h) => ({ kind: 'wrong', pulse: h.pulse + 1 }))
      return
    }
    passed.current = true
    setHint((h) => ({ kind: 'ok', pulse: h.pulse + 1 }))
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    timer.current = setTimeout(onDone, ADVANCE_MS)
  }

  const card = CARDS[target]
  return (
    <View style={styles.root}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{subtitle}</Text>
      <View style={styles.stage}>
        <PracticeCard
          target={target}
          name={card.name}
          meta={card.meta}
          image={card.image}
          fill={card.fill}
          onResult={onResult}
        />
      </View>
      <View style={styles.hintRow} pointerEvents="none">
        <HintPill kind={hint.kind} pulse={hint.pulse} text={HINTS[target][hint.kind]} />
      </View>
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1 },
    title: { ...typography.title, fontSize: 34, lineHeight: 38, marginTop: 8 },
    sub: { fontFamily: fonts.ui, color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 6 },
    stage: { flex: 1, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
    hintRow: { alignItems: 'center', paddingBottom: 20, paddingTop: 8 },
  })

/** Subtitle helpers: the bold direction word, and Crush in the crush colour. */
export function useLessonStyles() {
  return useThemedStyles(makeLessonStyles)
}

const makeLessonStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    bold: { fontFamily: fonts.uiBold },
    crush: { fontFamily: fonts.uiBold, color: colors.crush },
  })
