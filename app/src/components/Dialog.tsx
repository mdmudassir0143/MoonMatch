import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { create } from 'zustand'
import { fonts, radii, spacing, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { Button } from './Button'
import { Icon, type IconName } from './Icon'

export type DialogTone = 'default' | 'danger'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  /** `danger` for destructive or money-moving actions. */
  tone?: DialogTone
  /** Phosphor icon (bold) shown above the title. */
  icon?: IconName
  /** testID of the confirm button. */
  confirmTestID?: string
}

interface DialogState {
  current: ConfirmOptions | null
  resolve: ((ok: boolean) => void) | null
  /** Closes the open dialog with `ok`. */
  settle: (ok: boolean) => void
}

export const useDialog = create<DialogState>((set, get) => ({
  current: null,
  resolve: null,
  settle: (ok) => {
    const { resolve } = get()
    set({ current: null, resolve: null })
    resolve?.(ok)
  },
}))

/**
 * Shows the Moonmatch confirm dialog; resolves true on confirm, false on cancel, scrim tap or the back button.
 * A newer request replaces an open one (which resolves false).
 */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    useDialog.getState().resolve?.(false)
    useDialog.setState({ current: options, resolve })
  })
}

const accent = (colors: Palette): Record<DialogTone, string> => ({ default: colors.brand, danger: colors.down })

/** The themed card itself: sheet-coloured card on the strong scrim, Bricolage title, Inter body, stacked buttons. */
export function Dialog({
  options,
  onConfirm,
  onCancel,
}: {
  options: ConfirmOptions
  onConfirm: () => void
  onCancel: () => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const tone = options.tone ?? 'default'
  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close" testID="dialog-scrim">
          <View style={styles.scrim} testID="dialog-scrim-fill" />
        </Pressable>
        <View style={styles.card} accessibilityViewIsModal testID="dialog">
          {options.icon ? (
            <View style={styles.badge}>
              <Icon name={options.icon} size={28} color={accent(colors)[tone]} weight="bold" />
            </View>
          ) : null}
          <Text style={styles.title} accessibilityRole="header">
            {options.title}
          </Text>
          <Text style={styles.message}>{options.message}</Text>
          <View style={styles.actions}>
            <Button
              label={options.confirmLabel}
              onPress={onConfirm}
              style={{ backgroundColor: accent(colors)[tone] }}
              testID={options.confirmTestID ?? 'dialog-confirm'}
            />
            <Button label={options.cancelLabel} variant="secondary" onPress={onCancel} testID="dialog-cancel" />
          </View>
        </View>
      </View>
    </Modal>
  )
}

/** Mount once near the root, like the other hosts; renders whatever `confirm()` asked for. */
export function DialogHost() {
  const current = useDialog((s) => s.current)
  const settle = useDialog((s) => s.settle)
  if (!current) return null
  return <Dialog options={current} onConfirm={() => settle(true)} onCancel={() => settle(false)} />
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
    // A blocking question: the strong scrim darkens the page in both themes (never a light wash).
    scrim: { flex: 1, backgroundColor: colors.scrimStrong },
    card: {
      width: '100%',
      maxWidth: 400,
      backgroundColor: colors.sheet,
      borderRadius: radii.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: 20,
      alignItems: 'center',
    },
    badge: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
    },
    title: {
      fontFamily: fonts.display,
      color: colors.text,
      fontSize: 24,
      letterSpacing: -0.5,
      textAlign: 'center',
    },
    message: {
      fontFamily: fonts.ui,
      color: colors.muted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
      marginTop: 10,
    },
    actions: { alignSelf: 'stretch', gap: 10, marginTop: spacing.lg },
  })
