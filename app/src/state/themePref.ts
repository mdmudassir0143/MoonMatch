import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type ThemePref = 'system' | 'dark' | 'light'
export const THEME_PREFS: readonly ThemePref[] = ['system', 'dark', 'light']
export const THEME_PREF_KEY = 'moonmatch.themePref'

const isThemePref = (v: unknown): v is ThemePref => typeof v === 'string' && (THEME_PREFS as string[]).includes(v)

interface ThemePrefState {
  /** Settings > Appearance > Theme. Per install, kept across sign-outs. */
  pref: ThemePref
  setPref: (pref: ThemePref) => void
}

/**
 * The user's theme choice (System / Dark / Light), persisted in AsyncStorage. `useTheme()` resolves it into the
 * active palette.
 */
export const useThemePref = create<ThemePrefState>()(
  persist(
    (set) => ({
      pref: 'system',
      setPref: (pref) => set({ pref }),
    }),
    {
      name: THEME_PREF_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ pref: s.pref }),
      merge: (persisted, current) => {
        const pref = (persisted as { pref?: unknown } | undefined)?.pref
        return { ...current, pref: isThemePref(pref) ? pref : 'system' }
      },
    },
  ),
)
