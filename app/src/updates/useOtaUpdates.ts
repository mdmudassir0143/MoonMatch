import * as Updates from 'expo-updates'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { useSwipeProgress } from '../deck/swipeProgress'
import { useMatchOverlay } from '../deck/matchOverlayStore'
import { confirm } from '../components/Dialog'

export const CHECK_INTERVAL_MS = 10 * 60 * 1000
export const RETRY_INTERVAL_MS = 30 * 1000

/** A swipe is being committed or the Match screen is open: do not interrupt. */
function busy(): boolean {
  return useSwipeProgress.getState().mint !== null || useMatchOverlay.getState().match !== null
}

/**
 * expo-updates downloads in the background on launch but only applies on the next cold start. This checks on mount
 * and on foreground (at most every 10 minutes), fetches, and offers a restart once the user is not mid-swipe.
 * Every failure is swallowed: it never blocks startup or crashes.
 */
export function useOtaUpdates() {
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return
    let disposed = false
    let lastCheck = 0
    let checking = false
    let ready = false
    let prompting = false
    let retry: ReturnType<typeof setTimeout> | null = null

    const schedule = () => {
      if (retry || disposed) return
      retry = setTimeout(() => {
        retry = null
        void offer()
      }, RETRY_INTERVAL_MS)
    }

    async function offer() {
      if (disposed || !ready || prompting) return
      if (busy()) return schedule()
      prompting = true
      try {
        const ok = await confirm({
          title: 'Update ready',
          message: 'A new version of Moonmatch is ready. Restart now to get it.',
          confirmLabel: 'Restart',
          cancelLabel: 'Later',
          icon: 'arrow-clockwise',
        })
        if (ok) await Updates.reloadAsync()
      } catch (e) {
        console.warn('OTA restart prompt failed', e)
      } finally {
        prompting = false
      }
    }

    async function check() {
      if (disposed || checking) return
      if (ready) return offer()
      const now = Date.now()
      if (lastCheck && now - lastCheck < CHECK_INTERVAL_MS) return
      lastCheck = now
      checking = true
      try {
        const res = await Updates.checkForUpdateAsync()
        if (!res.isAvailable) return
        const fetched = await Updates.fetchUpdateAsync()
        if (!fetched.isNew) return
        ready = true
      } catch (e) {
        console.warn('OTA update check failed', e)
        return
      } finally {
        checking = false
      }
      await offer()
    }

    void check()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check()
    })
    return () => {
      disposed = true
      if (retry) clearTimeout(retry)
      sub.remove()
    }
  }, [])
}
