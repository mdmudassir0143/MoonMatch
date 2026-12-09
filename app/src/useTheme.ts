import { useColorScheme } from 'react-native'
import { useThemePref, type ThemePref } from './state/themePref'
import { themes, type Theme, type ThemeMode } from './theme'

/** System follows the phone (light only when it says light; no answer means dark, the app's original look). */
export function resolveMode(pref: ThemePref, scheme: string | null | undefined): ThemeMode {
  if (pref === 'dark' || pref === 'light') return pref
  return scheme === 'light' ? 'light' : 'dark'
}

/**
 * The active theme: Settings > Theme, with System resolved through the phone's colour scheme. Re-renders when
 * either changes, so a switch applies instantly.
 */
export function useTheme(): Theme {
  const pref = useThemePref((s) => s.pref)
  const scheme = useColorScheme()
  return themes[resolveMode(pref, scheme)]
}

type StyleFactory<S> = (theme: Theme) => S

// One stylesheet per (factory, mode): built the first time a theme is used, then shared by every instance.
const cache = new WeakMap<StyleFactory<unknown>, Partial<Record<ThemeMode, unknown>>>()

/** Pure lookup behind `useThemedStyles`, exported for code that already has a theme in hand. */
export function themedStyles<S>(factory: StyleFactory<S>, theme: Theme): S {
  let byMode = cache.get(factory as StyleFactory<unknown>)
  if (!byMode) {
    byMode = {}
    cache.set(factory as StyleFactory<unknown>, byMode)
  }
  if (!(theme.mode in byMode)) byMode[theme.mode] = factory(theme)
  return byMode[theme.mode] as S
}

/**
 * Theme-aware StyleSheet: declare `const makeStyles = ({ colors }: Theme) => StyleSheet.create({...})` at module
 * scope and call `const styles = useThemedStyles(makeStyles)` in the component.
 */
export function useThemedStyles<S>(factory: StyleFactory<S>): S {
  return themedStyles(factory, useTheme())
}
