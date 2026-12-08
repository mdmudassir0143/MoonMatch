import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { create } from 'zustand'
import { colors, fontSizes, radii, spacing } from '../theme'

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

const toneColor: Record<Tone, string> = { info: colors.info, error: colors.red, success: colors.green }

/** Mount once near the root; renders the current toast and auto-dismisses it. */
export function ToastHost() {
  const { message, tone, hide } = useToast()
  useEffect(() => {
    if (!message) return
    const t = setTimeout(hide, 3500)
    return () => clearTimeout(t)
  }, [message, hide])
  if (!message) return null
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <View style={[styles.toast, { borderColor: toneColor[tone] }]}>
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 48, alignItems: 'center', paddingHorizontal: spacing.md },
  toast: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  text: { color: colors.text, fontSize: fontSizes.sm },
})
