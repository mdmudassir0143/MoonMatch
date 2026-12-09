import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { Button } from '../components/Button'
import { copy } from '../copy'
import { fonts, radii, spacing, type Theme } from '../theme'
import { useThemedStyles } from '../useTheme'

export const SELL_PERCENTS = [25, 50, 100] as const
export type SellPercent = (typeof SELL_PERCENTS)[number]

/** 25 / 50 / 100% picker shown before a Real sell; the pick then goes through the existing confirm sheet. */
export function SellPicker({
  visible,
  title,
  onPick,
  onCancel,
}: {
  visible: boolean
  title: string
  onPick: (percent: SellPercent) => void
  onCancel: () => void
}) {
  const styles = useThemedStyles(makeStyles)

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.row}>
            {SELL_PERCENTS.map((p) => (
              <Button
                key={p}
                label={`${p}%`}
                variant={p === 100 ? 'danger' : 'secondary'}
                onPress={() => onPick(p)}
                style={styles.pct}
              />
            ))}
          </View>
          <Pressable onPress={onCancel} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.cancel}>{copy.cancel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.scrimStrong, justifyContent: 'center', padding: spacing.lg },
    sheet: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
    title: { color: colors.text, fontFamily: fonts.display, fontSize: 22, textAlign: 'center' },
    row: { flexDirection: 'row', gap: spacing.sm },
    pct: { flex: 1, paddingHorizontal: 0 },
    cancel: {
      color: colors.muted,
      fontFamily: fonts.uiSemiBold,
      fontSize: 15,
      textAlign: 'center',
      padding: spacing.sm,
    },
  })
