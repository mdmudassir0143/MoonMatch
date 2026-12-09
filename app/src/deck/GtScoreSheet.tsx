import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { fonts, radii, spacing, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

/** Bottom sheet explaining GeckoTerminal's trust score, with the red / amber / green bands the card uses. */
export function GtScoreSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const t = copy.gtInfo
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? (
        <View style={styles.backdrop}>
          <Pressable style={styles.dismissArea} onPress={onClose} accessibilityElementsHidden testID="gt-sheet-scrim" />
          <SafeAreaView edges={['bottom']} style={styles.sheet} testID="gt-sheet">
            <View style={styles.handle} />
            <View style={styles.titleRow}>
              <Icon name="info" size={20} color={colors.crush} />
              <Text style={styles.title} accessibilityRole="header">
                {t.title}
              </Text>
            </View>
            <Text style={styles.body}>{t.body}</Text>
            <View style={styles.scale}>
              <View style={[styles.band, { backgroundColor: colors.down }]} />
              <View style={[styles.band, { backgroundColor: colors.warn }]} />
              <View style={[styles.band, { backgroundColor: colors.up }]} />
            </View>
            <View style={styles.scaleLabels}>
              <Text style={styles.scaleLabel}>{t.risky}</Text>
              <Text style={[styles.scaleLabel, styles.center]}>{t.okay}</Text>
              <Text style={[styles.scaleLabel, styles.end]}>{t.solid}</Text>
            </View>
            <Button label={t.gotIt} variant="secondary" onPress={onClose} style={styles.button} testID="gt-sheet-ok" />
          </SafeAreaView>
        </View>
      ) : null}
    </Modal>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    dismissArea: { flex: 1 },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      paddingHorizontal: 20,
      paddingBottom: spacing.md,
    },
    handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 16 },
    title: { fontFamily: fonts.display, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
    body: { fontFamily: fonts.ui, fontSize: 14, lineHeight: 21, color: colors.text, opacity: 0.85, marginTop: 10 },
    scale: { flexDirection: 'row', gap: 4, marginTop: 18 },
    band: { flex: 1, height: 8, borderRadius: 4 },
    scaleLabels: { flexDirection: 'row', marginTop: 6 },
    scaleLabel: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 12, color: colors.muted },
    center: { textAlign: 'center' },
    end: { textAlign: 'right' },
    button: { marginTop: 20 },
  })
