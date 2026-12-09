import { resetBankroll } from '../dates/bankrollStore'
import { useDateSheet } from '../dates/dateSheetStore'
import { useConfirm } from '../swap/confirmStore'
import { chattedStore, resetChatted, useChatted } from '../matches/chattedStore'
import { resetMatches } from '../matches/matchesStore'
import { useStore } from './store'

/**
 * Keeps per-wallet caches in step with the signed-in wallet. Whenever the wallet changes (sign-in,
 * switch, logout / disconnect, a 401-forced logout, or hydration at startup) matches, the Practice bankroll and
 * chatted mints are cleared, along with the react-query cache (P&L, Hall of Flames, picks) when `queryClient` is given;
 * when a wallet is signed in, its persisted chatted mints are loaded.
 * Returns the unsubscribe.
 */
export function installSessionReset(queryClient?: { clear: () => void }): () => void {
  const initial = useStore.getState().wallet
  // Already-signed-in wallet (store hydrated before install): load its set unless it is already in memory.
  if (initial && useChatted.getState().wallet !== initial) void chattedStore.load(initial)
  return useStore.subscribe((s, prev) => {
    if (s.wallet !== prev.wallet || (prev.jwt !== null && s.jwt === null)) {
      resetMatches()
      resetBankroll()
      useDateSheet.getState().request?.resolve(null)
      useConfirm.getState().request?.resolve(false)
      resetChatted()
      queryClient?.clear()
      if (s.wallet && s.wallet !== prev.wallet) void chattedStore.load(s.wallet)
    }
  })
}
