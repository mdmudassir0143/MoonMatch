import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { create } from 'zustand'
import { fonts, spacing, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { Icon, type IconName } from './Icon'

type Tone = 'info' | 'error' | 'success'
interface ToastState {
  message: string | null
  tone: Tone
  show: (message: string, tone?: Tone) => void
  hide: () => void
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  tone: 'info',
  show: (message, tone = 'info') => set({ message, tone }),
  hide: () => set({ message: null }),
}))

export const toast = (message: string, tone: Tone = 'info') => useToast.getState().show(message, tone)

const toneIcon = (colors: Palette): Record<Tone, { name: IconName; color: string }> => ({
  info: { name: 'info', color: colors.muted },
  error: { name: 'warning-circle', color: colors.down },
  success: { name: 'check-circle', color: colors.up },
})

/** Mount once near the root; renders the current toast and auto-dismisses it. */
export function ToastHost() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const { message, tone, hide } = useToast()
  useEffect(() => {
    if (!message) return
    const t = setTimeout(hide, 3500)
    return () => clearTimeout(t)
  }, [message, hide])
  if (!message) return null
  const glyph = toneIcon(colors)[tone]
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <View style={styles.toast} accessibilityLiveRegion="polite">
        <Icon name={glyph.name} size={20} color={glyph.color} />
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center', paddingHorizontal: spacing.md },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      maxWidth: 480,
      backgroundColor: colors.surface2,
      borderRadius: 16,
      paddingLeft: 14,
      paddingRight: 18,
      paddingVertical: 12,
    },
    text: { flexShrink: 1, color: colors.text, fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 19 },
  })
