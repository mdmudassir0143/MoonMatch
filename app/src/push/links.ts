import AsyncStorage from '@react-native-async-storage/async-storage'
import { router } from 'expo-router'
import { useStore } from '../state/store'

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * Opens a Ghosted notification link (`moonmatch://matches?mint=…&network=…`). Anything with another
 * scheme or path is ignored, as is any link while signed out. The store network is deliberately not
 * switched: the Matches screen applies `network` as a view-only override.
 */
export function handleNotificationUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false
  if (useStore.getState().jwt === null) return false
  const m = /^moonmatch:\/\/\/?([^/?#]*)(?:\?([^#]*))?(?:#.*)?$/.exec(url.trim())
  if (!m || m[1] !== 'matches') return false
  const params: Record<string, string> = {}
  for (const pair of (m[2] ?? '').split('&')) {
    if (!pair) continue
    const [k, v = ''] = pair.split('=')
    try {
      const key = decodeURIComponent(k)
      if (key === 'mint' || key === 'network') params[key] = decodeURIComponent(v.replace(/\+/g, ' '))
    } catch {
      return false
    }
  }
  const out: { mint?: string; network?: string } = {}
  if (params.mint && MINT_RE.test(params.mint)) out.mint = params.mint
  if (params.network === 'devnet' || params.network === 'mainnet') out.network = params.network
  router.navigate({ pathname: '/matches', params: out } as never)
  return true
}

export const LAST_HANDLED_KEY = 'moonmatch.push.handled'

/**
 * Handles a notification tap once. getLastNotificationResponseAsync keeps returning the same response, so
 * the handled identifier is persisted and repeats (cold start + listener, or a later launch) are skipped.
 */
export async function handleNotificationResponse(
  r: {
    notification: { request: { identifier: string; content: { data?: Record<string, unknown> } } }
  } | null,
): Promise<boolean> {
  if (!r) return false
  const id = r.notification.request.identifier
  try {
    if (id && (await AsyncStorage.getItem(LAST_HANDLED_KEY)) === id) return false
    if (id) await AsyncStorage.setItem(LAST_HANDLED_KEY, id)
  } catch {
    // storage failure: fall through and handle the tap
  }
  return handleNotificationUrl(r.notification.request.content.data?.url)
}
