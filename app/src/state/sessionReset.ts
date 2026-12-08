import { resetChatted } from '../matches/chattedStore'
import { resetMatches } from '../matches/matchesStore'
import { useStore } from './store'

/**
 * Clears per-wallet caches (matches, chatted mints) whenever the signed-in wallet changes,
 * including logout / disconnect and a 401-forced logout. Returns the unsubscribe.
 */
export function installSessionReset(): () => void {
  return useStore.subscribe((s, prev) => {
    if (s.wallet !== prev.wallet || (prev.jwt !== null && s.jwt === null)) {
      resetMatches()
      resetChatted()
    }
  })
}
