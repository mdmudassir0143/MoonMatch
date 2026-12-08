import * as Notifications from 'expo-notifications'
import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { handleNotificationResponse } from './links'
import { registerForPush } from './register'

// Show the banner while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
})

/** Registers for pushes after sign-in and routes Ghosted notification taps (running and cold start). */
export function usePush() {
  const hydrated = useStore((s) => s.hydrated)
  const signedIn = useStore((s) => s.jwt !== null)
  const alertsOff = useStore((s) => s.me?.alertsEnabled === false)
  const coldStartHandled = useRef(false)

  useEffect(() => {
    if (hydrated && signedIn && !alertsOff) void registerForPush({ force: true })
  }, [hydrated, signedIn, alertsOff])

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      void handleNotificationResponse(r)
    })
    return () => sub.remove()
  }, [])

  useEffect(() => {
    // Once per launch, as soon as the session is known: a tap that arrives while signed out is consumed
    // (and ignored) so a later sign-in can't replay it.
    if (!hydrated || coldStartHandled.current) return
    coldStartHandled.current = true
    void Notifications.getLastNotificationResponseAsync()
      .then((r) => handleNotificationResponse(r))
      .catch(() => {})
  }, [hydrated])
}
