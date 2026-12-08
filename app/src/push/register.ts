import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { api } from '../api'
import { useStore } from '../state/store'

export const PUSH_CHANNEL_ID = 'ghosted'
export const LAST_PUSH_KEY = 'moonmatch.push.last'
/** Re-register at least this often so a Worker that lost the token (DB reset, purge) heals itself. */
export const PUSH_REGISTRATION_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Registers this install for Ghosted pushes. Never throws: any failure (not a device, permission denied,
 * missing EAS projectId, network error) resolves to null. Skips the API call when the same token was
 * registered for the same wallet within the last 24h, unless `force` (sign-in, alerts toggled on).
 */
export async function registerForPush(opts: { force?: boolean } = {}): Promise<string | null> {
  try {
    if (!Device.isDevice) return null

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
        name: 'Ghosted alerts',
        importance: Notifications.AndroidImportance.HIGH,
      })
    }

    const perms = await Notifications.getPermissionsAsync()
    let status = perms.status
    if (status !== 'granted') {
      // Don't re-prompt when the user has permanently denied it.
      if (status === 'denied' && perms.canAskAgain === false) return null
      status = (await Notifications.requestPermissionsAsync()).status
    }
    if (status !== 'granted') return null

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
    if (!projectId) {
      console.warn('[push] no EAS projectId configured; skipping push registration')
      return null
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId })

    const wallet = useStore.getState().wallet
    const last = opts.force ? null : await AsyncStorage.getItem(LAST_PUSH_KEY)
    if (last) {
      try {
        const prev = JSON.parse(last) as { wallet?: string; token?: string; at?: number }
        const fresh = typeof prev.at === 'number' && Date.now() - prev.at < PUSH_REGISTRATION_TTL_MS
        if (prev.wallet === wallet && prev.token === token && fresh) return token
      } catch {
        // corrupt record: re-register
      }
    }
    await api.registerPush(token)
    await AsyncStorage.setItem(LAST_PUSH_KEY, JSON.stringify({ wallet, token, at: Date.now() }))
    return token
  } catch (e) {
    console.warn('[push] registration failed', e)
    return null
  }
}
