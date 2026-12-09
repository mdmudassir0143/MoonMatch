import type { DeckId, Network } from '@moonmatch/shared'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button } from '../components/Button'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { DECK_LABELS } from '../deck/PassportTabs'
import { fonts, radii, type Palette, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { finishOnboarding, toggleDeck } from './flow'

const t = copy.tutorial

const MODES: { id: Network; name: string; body: string; icon: IconName; tint: (c: Palette) => string }[] = [
  { id: 'devnet', name: t.flirtName, body: t.flirtBody, icon: 'heart', tint: (c) => c.down },
  { id: 'mainnet', name: t.commitName, body: t.commitBody, icon: 'diamond', tint: (c) => c.crush },
]

/** Chips in the mockup's order; the deck that opens follows the app's deck order (see `firstDeck`). */
const CHIPS: { id: DeckId; icon: IconName }[] = [
  { id: 'fresh', icon: 'sparkle' },
  { id: 'ai', icon: 'robot' },
  { id: 'rwa', icon: 'buildings' },
  { id: 'pq', icon: 'shield-check' },
]

/** Step 4: Flirt or Commit, the decks you are into (at least one), then Start swiping. */
export function SetupStep() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)
  const [network, setNetwork] = useState<Network>('devnet')
  const [decks, setDecks] = useState<DeckId[]>(['fresh'])
  const [busy, setBusy] = useState(false)

  const start = async () => {
    setBusy(true)
    try {
      // Cancelled the Commit warning: stay here, back on Flirt.
      if (!(await finishOnboarding({ network, decks }))) setNetwork('devnet')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t.setupTitle}</Text>
        <View style={styles.modes} accessibilityRole="radiogroup">
          {MODES.map((m) => {
            const on = m.id === network
            return (
              <Pressable
                key={m.id}
                accessibilityRole="radio"
                accessibilityLabel={m.name}
                accessibilityHint={m.body}
                accessibilityState={{ checked: on }}
                onPress={() => setNetwork(m.id)}
                style={[styles.mode, on && styles.on]}
              >
                <View style={styles.modeHead}>
                  <Icon name={m.icon} size={20} color={m.tint(colors)} />
                  <Text style={styles.modeName}>{m.name}</Text>
                </View>
                <Text style={styles.modeBody}>{m.body}</Text>
              </Pressable>
            )
          })}
        </View>
        <Text style={styles.sub}>{t.decksTitle}</Text>
        <View style={styles.chips}>
          {CHIPS.map((c) => {
            const on = decks.includes(c.id)
            return (
              <Pressable
                key={c.id}
                accessibilityRole="checkbox"
                accessibilityLabel={DECK_LABELS[c.id]}
                accessibilityState={{ checked: on }}
                onPress={() => setDecks((d) => toggleDeck(d, c.id))}
                style={[styles.chip, on && styles.on]}
              >
                {on ? <View style={styles.chipTint} pointerEvents="none" /> : null}
                <Icon name={c.icon} size={16} color={colors.text} />
                <Text style={styles.chipText}>{DECK_LABELS[c.id]}</Text>
              </Pressable>
            )
          })}
        </View>
      </ScrollView>
      <Button label={t.done} onPress={() => void start()} loading={busy} style={styles.cta} />
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1 },
    scroll: { flex: 1 },
    content: { paddingBottom: 16 },
    title: { ...typography.title, fontSize: 34, lineHeight: 38, marginTop: 8 },
    modes: { gap: 12, marginTop: 20 },
    mode: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 16,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    on: { borderColor: colors.brand },
    modeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    modeName: { ...typography.display, fontSize: 22, lineHeight: 26 },
    modeBody: { fontFamily: fonts.ui, color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
    sub: { fontFamily: fonts.ui, color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 22 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 16,
      paddingVertical: 11,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    // Brand tint over the surface fill (the tint is see-through).
    chipTint: { ...(StyleSheet.absoluteFill as object), borderRadius: radii.pill, backgroundColor: colors.brandTint },
    chipText: { fontFamily: fonts.uiSemiBold, color: colors.text, fontSize: 15 },
    cta: { marginTop: 8, marginBottom: 16 },
  })
