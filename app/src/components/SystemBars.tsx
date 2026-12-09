import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { useTheme } from '../useTheme'

type BarStyle = 'light' | 'dark'
let navigationBar: { setStyle: (style: BarStyle) => void } | null | undefined

/**
 * Android navigation bar button style. expo-navigation-bar is a native module: a build made before it was added
 * has no `ExpoNavigationBar`, so it is loaded lazily and skipped (the bar keeps the system's style) when missing.
 */
export function setNavigationBarStyle(style: BarStyle) {
  if (navigationBar === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      navigationBar = require('expo-navigation-bar').NavigationBar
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

/** Status bar, navigation bar and root window colour follow the active theme. Mount once in the root layout. */
export function SystemBars() {
  const { barStyle, colors } = useTheme()
  useEffect(() => {
    setNavigationBarStyle(barStyle)
    SystemUI.setBackgroundColorAsync(colors.ink).catch(() => {})
  }, [barStyle, colors.ink])
  return <StatusBar style={barStyle} />
}
