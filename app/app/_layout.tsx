import { useFonts } from 'expo-font'
import { SplashScreen, Stack } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import 'react-native-reanimated'
import { AppProviders, queryClient } from '@/components/app-providers'
import { API_CONFIGURED } from '../src/api'
import { MatchOverlayHost } from '../src/deck/MatchOverlay'
import { ConfirmSheetHost } from '../src/swap/ConfirmSheet'
import { DateSheetHost } from '../src/dates/DateSheet'
import { ShareHost } from '../src/share/ShareCard'
import { ToastHost } from '../src/components/Toast'
import { DialogHost } from '../src/components/Dialog'
import { SystemBars } from '../src/components/SystemBars'
import { useOtaUpdates } from '../src/updates/useOtaUpdates'
import { usePush } from '../src/push/usePush'
import { fontAssets } from '../src/fonts'
import { FONT_TIMEOUT_MS, fontsSettled } from '../src/fontsReady'
import { routeGuards } from '../src/state/routeGuards'
import { installSessionReset } from '../src/state/sessionReset'
import { useStore } from '../src/state/store'
import { type Theme } from '../src/theme'
import { useTheme, useThemedStyles } from '../src/useTheme'

SplashScreen.preventAutoHideAsync()

function RootNavigator() {
  const { colors } = useTheme()

  const hydrated = useStore((s) => s.hydrated)
  const signedIn = useStore((s) => s.jwt !== null)
  const tutorialSeen = useStore((s) => s.tutorialSeen)
  const guards = routeGuards(signedIn, tutorialSeen)
  // A font that fails (or takes over FONT_TIMEOUT_MS) falls back to the system face rather than holding the splash.
  const [fontsLoaded, fontError] = useFonts(fontAssets)
  const [fontsTimedOut, setFontsTimedOut] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setFontsTimedOut(true), FONT_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [])
  const ready = hydrated && fontsSettled(fontsLoaded, fontError, fontsTimedOut)
  usePush()
  useOtaUpdates()
  // Matches, chatted mints and cached queries are per wallet: forget them on logout / disconnect / wallet switch.
  useEffect(() => installSessionReset(queryClient), [])
  useEffect(() => {
    if (ready) SplashScreen.hideAsync()
  }, [ready])
  if (!ready) return null
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
      {/* After the first sign-in the tutorial is the only screen; finishing or skipping it opens the app. */}
      <Stack.Protected guard={guards.app}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="spend" />
        <Stack.Screen name="token/[mint]" />
        <Stack.Screen name="chat/[mint]" />
      </Stack.Protected>
      <Stack.Protected guard={guards.tutorial}>
        <Stack.Screen name="tutorial" />
      </Stack.Protected>
      <Stack.Protected guard={guards.onboarding}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  )
}

/** Release build without EXPO_PUBLIC_API_URL: block the app instead of failing every request silently. */
export function BackendNotConfigured() {
  const styles = useThemedStyles(makeStyles)

  useEffect(() => {
    SplashScreen.hideAsync()
  }, [])
  return (
    <View style={styles.blocked}>
      <Text style={styles.blockedTitle}>Backend URL not configured</Text>
      <Text style={styles.blockedBody}>
        This build was made without EXPO_PUBLIC_API_URL. Set it to the deployed worker URL in eas.json and rebuild.
      </Text>
    </View>
  )
}

export default function RootLayout() {
  if (!API_CONFIGURED) return <BackendNotConfigured />
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders>
        <RootNavigator />
        <MatchOverlayHost />
        <DateSheetHost />
        <ConfirmSheetHost />
        <ShareHost />
        <ToastHost />
        <DialogHost />
        <SystemBars />
      </AppProviders>
    </GestureHandlerRootView>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    blocked: {
      flex: 1,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 12,
    },
    blockedTitle: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
    blockedBody: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  })
