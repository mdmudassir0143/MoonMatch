import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { useTheme } from '../useTheme'

type BarStyle = 'light' | 'dark'
type NavigationBarModule = { setStyle: (style: BarStyle) => void }

/**
 * Android navigation bar button style. expo-navigation-bar is a native module: a build made before it was added
 * has no `ExpoNavigationBar`, so it is loaded lazily (once, through `load`) and skipped (the bar keeps the
 * system's style) when loading or `setStyle` throws.
 */
export function makeNavigationBarStyler(load: () => NavigationBarModule | null | undefined) {
  let navigationBar: NavigationBarModule | null | undefined
  return (style: BarStyle) => {
    if (navigationBar === undefined) {
      try {
        navigationBar = load() ?? null
      } catch {
        navigationBar = null
      }
    }
    try {
      navigationBar?.setStyle(style)
    } catch {
      // Not available on this build.
    }
  }
}

export const setNavigationBarStyle = makeNavigationBarStyler(
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('expo-navigation-bar').NavigationBar,
)

/** Status bar, navigation bar and root window colour follow the active theme. Mount once in the root layout. */
export function SystemBars() {
  const { barStyle, colors } = useTheme()
  useEffect(() => {
    setNavigationBarStyle(barStyle)
    SystemUI.setBackgroundColorAsync(colors.ink).catch(() => {})
  }, [barStyle, colors.ink])
  return <StatusBar style={barStyle} />
}
