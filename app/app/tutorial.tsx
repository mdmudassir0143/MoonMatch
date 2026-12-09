import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { copy } from '../src/copy'
import { nextStep, segmentOn, SETUP_STEP, STEP_COUNT, type Step } from '../src/onboarding/flow'
import { HelloStep } from '../src/onboarding/HelloStep'
import { PracticeStep, useLessonStyles } from '../src/onboarding/PracticeStep'
import { SetupStep } from '../src/onboarding/SetupStep'
import { type Theme } from '../src/theme'
import { useThemedStyles } from '../src/useTheme'

const t = copy.tutorial

/**
 * Interactive onboarding, shown once per install after the first sign-in: Hello, a real left swipe, a real right
 * swipe, then mode and decks. "Start swiping" marks it shown and the root navigator's guards open the deck.
 * Nothing here signs or calls the backend.
 */
export default function Tutorial() {
  const styles = useThemedStyles(makeStyles)
  const lesson = useLessonStyles()
  const [step, setStep] = useState<Step>(0)
  const advance = () => setStep((s) => nextStep(s))

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.segments} accessibilityLabel={t.stepOf(step + 1, STEP_COUNT)}>
        {Array.from({ length: STEP_COUNT }, (_, i) => (
          <View
            key={i}
            testID={`progress-${i}`}
            accessibilityState={{ selected: segmentOn(i, step) }}
            style={[styles.segment, segmentOn(i, step) && styles.segmentOn]}
          />
        ))}
      </View>
      <Animated.View key={step} entering={FadeIn.duration(220)} style={styles.step}>
        {step === 0 ? <HelloStep onNext={advance} onSkip={() => setStep(SETUP_STEP)} /> : null}
        {step === 1 ? (
          <PracticeStep
            target="left"
            title={t.passTitle}
            subtitle={
              <>
                {t.passBody[0]}
                <Text style={lesson.bold}>{t.passBody[1]}</Text>
                {t.passBody[2]}
              </>
            }
            onDone={advance}
          />
        ) : null}
        {step === 2 ? (
          <PracticeStep
            target="right"
            title={t.dateTitle}
            subtitle={
              <>
                {t.dateBody[0]}
                <Text style={lesson.bold}>{t.dateBody[1]}</Text>
                {t.dateBody[2]}
                <Text style={lesson.crush}>{t.dateBody[3]}</Text>
                {t.dateBody[4]}
              </>
            }
            onDone={advance}
          />
        ) : null}
        {step === SETUP_STEP ? <SetupStep /> : null}
      </Animated.View>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink, paddingHorizontal: 20 },
    segments: { flexDirection: 'row', gap: 6, paddingTop: 16 },
    segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surface2 },
    segmentOn: { backgroundColor: colors.brand },
    step: { flex: 1, paddingTop: 12 },
  })
