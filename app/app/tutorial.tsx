import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '../src/components/Button'
import { Chip } from '../src/components/Chip'
import { Icon } from '../src/components/Icon'
import { copy } from '../src/copy'
import { useStore } from '../src/state/store'
import { fonts, radii, type Theme } from '../src/theme'
import { useTheme, useThemedStyles } from '../src/useTheme'

const t = copy.tutorial

function SwipeArt() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.art}>
      <View style={[styles.action, { backgroundColor: colors.surface }]}>
        <Icon name="x" size={28} color={colors.down} />
      </View>
      <View style={[styles.action, { backgroundColor: colors.brand }]}>
        <Icon name="heart" size={28} color={colors.onBrand} weight="fill" />
      </View>
    </View>
  )
}

function IntroArt() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.artColumn}>
      <View style={styles.logo}>
        <Icon name="heart" size={30} color={colors.onBrand} weight="fill" />
      </View>
      <Chip label={t.flagsRed} tone="red" icon="warning" />
      <Chip label={t.flagsGreen} tone="green" icon="check-circle" />
    </View>
  )
}

function ModesArt() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.art}>
      <View style={[styles.mode, styles.modeOn]}>
        <Text style={[styles.modeText, { color: colors.ink }]}>Flirt · devnet</Text>
      </View>
      <View style={styles.mode}>
        <Text style={styles.modeText}>Commit · mainnet</Text>
      </View>
    </View>
  )
}

const CARDS: { title: string; body: string; art: ReactNode }[] = [
  { title: t.introTitle, body: t.introBody, art: <IntroArt /> },
  { title: t.swipeTitle, body: t.swipeBody, art: <SwipeArt /> },
  { title: t.modesTitle, body: t.modesBody, art: <ModesArt /> },
]

/**
 * 3-card tutorial shown once per install after the first sign-in. Finishing or skipping marks it seen;
 * the root navigator's guards then move on to the deck.
 */
export default function Tutorial() {
  const styles = useThemedStyles(makeStyles)

  const [index, setIndex] = useState(0)
  const done = () => useStore.getState().markTutorialSeen()
  const last = index === CARDS.length - 1
  const card = CARDS[index]

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.segments} accessibilityLabel={`Step ${index + 1} of ${CARDS.length}`}>
        {CARDS.map((c, i) => (
          <View key={c.title} style={[styles.segment, i <= index && styles.segmentOn]} />
        ))}
      </View>
      <View style={styles.content}>
        {card.art}
        <Text style={styles.title}>{card.title}</Text>
        <Text style={styles.body}>{card.body}</Text>
      </View>
      <Button label={last ? t.done : t.next} onPress={() => (last ? done() : setIndex(index + 1))} />
      <Pressable accessibilityRole="button" onPress={done} hitSlop={8} style={styles.skip}>
        <Text style={styles.skipText}>{t.skip}</Text>
      </Pressable>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink, paddingHorizontal: 20 },
    segments: { flexDirection: 'row', gap: 6, paddingTop: 16 },
    segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surface2 },
    segmentOn: { backgroundColor: colors.text },
    content: { flex: 1, justifyContent: 'center', paddingHorizontal: 4 },
    art: { flexDirection: 'row', gap: 12, marginBottom: 28 },
    artColumn: { gap: 10, marginBottom: 28, alignItems: 'flex-start' },
    logo: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: colors.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    action: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
    mode: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 16,
      borderRadius: radii.pill,
      backgroundColor: colors.surface2,
    },
    modeOn: { backgroundColor: colors.text },
    modeText: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 14 },
    title: { ...typography.title, fontSize: 36, lineHeight: 40 },
    body: { fontFamily: fonts.ui, color: colors.muted, fontSize: 16, lineHeight: 24, marginTop: 14 },
    skip: { alignItems: 'center', paddingVertical: 16 },
    skipText: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15 },
  })
