import * as Notifications from 'expo-notifications'
import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { handleNotificationUrl } from './links'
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

const urlOf = (r: Notifications.NotificationResponse | null) => r?.notification.request.content.data?.url

/** Registers for pushes after sign-in and routes Ghosted notification taps (running and cold start). */
export function usePush() {
  const hydrated = useStore((s) => s.hydrated)
  const signedIn = useStore((s) => s.jwt !== null)
  const alertsOff = useStore((s) => s.me?.alertsEnabled === false)
  const coldStartHandled = useRef(false)

  useEffect(() => {
    if (hydrated && signedIn && !alertsOff) void registerForPush()
  }, [hydrated, signedIn, alertsOff])

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      handleNotificationUrl(urlOf(r))
    })
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (!hydrated || !signedIn || coldStartHandled.current) return
    coldStartHandled.current = true
    void Notifications.getLastNotificationResponseAsync()
      .then((r) => handleNotificationUrl(urlOf(r)))
      .catch(() => {})
  }, [hydrated, signedIn])
}
