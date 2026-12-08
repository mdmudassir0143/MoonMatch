import { SplashScreen, Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { ConfirmSheetHost } from '../src/swap/ConfirmSheet'
import { ShareHost } from '../src/share/ShareCard'
import { ToastHost } from '../src/components/Toast'
import { usePush } from '../src/push/usePush'
import { useStore } from '../src/state/store'
import { colors } from '../src/theme'

SplashScreen.preventAutoHideAsync()

function RootNavigator() {
  const hydrated = useStore((s) => s.hydrated)
  const signedIn = useStore((s) => s.jwt !== null)
  usePush()
  useEffect(() => {
    if (hydrated) SplashScreen.hideAsync()
  }, [hydrated])
  if (!hydrated) return null
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="token/[mint]" />
        <Stack.Screen name="chat/[mint]" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders>
        <RootNavigator />
        <ConfirmSheetHost />
        <ShareHost />
        <ToastHost />
        <StatusBar style="light" />
      </AppProviders>
    </GestureHandlerRootView>
  )
}
