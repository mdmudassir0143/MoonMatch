import { SplashScreen, Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { ToastHost } from '../src/components/Toast'
import { useStore } from '../src/state/store'
import { colors } from '../src/theme'

SplashScreen.preventAutoHideAsync()

function useHydrated() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated())
  useEffect(() => {
    if (useStore.persist.hasHydrated()) setHydrated(true)
    return useStore.persist.onFinishHydration(() => setHydrated(true))
  }, [])
  return hydrated
}

function RootNavigator() {
  const hydrated = useHydrated()
  const signedIn = useStore((s) => s.jwt !== null)
  useEffect(() => {
    if (hydrated) SplashScreen.hideAsync()
  }, [hydrated])
  if (!hydrated) return null
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  )
}

export default function RootLayout() {
  return (
    <AppProviders>
      <RootNavigator />
      <ToastHost />
      <StatusBar style="light" />
    </AppProviders>
  )
}
