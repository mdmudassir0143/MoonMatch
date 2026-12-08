import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { useStore } from '../state/store'

/** AsyncStorage key of a wallet's chatted mints. */
export const chattedKey = (wallet: string) => `moonmatch.chatted.${wallet}`

interface ChattedState {
  /** Wallet the set belongs to; null until loaded. */
  wallet: string | null
  mints: Record<string, true>
}

/**
 * Mints the user has sent at least one chat message to, per wallet (local only).
 * The Matches tab splits "New matches" (never chatted) from "Messages" with it.
 */
export const useChatted = create<ChattedState>(() => ({ wallet: null, mints: {} }))

let seq = 0

async function read(wallet: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(chattedKey(wallet))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((m): m is string => typeof m === 'string') : []
  } catch {
    return []
  }
}

const toSet = (mints: string[]) => Object.fromEntries(mints.map((m) => [m, true as const]))

export const chattedStore = {
  has: (mint: string) => mint in useChatted.getState().mints,
  /** Loads `wallet`'s set (replacing whatever was in memory). */
  load: async (wallet: string) => {
    const mine = ++seq
    const mints = await read(wallet)
    if (mine === seq) useChatted.setState({ wallet, mints: toSet(mints) })
  },
  /** Records a chat with `mint` for the signed-in wallet; no-op when signed out. */
  mark: async (mint: string) => {
    const wallet = useStore.getState().wallet
    if (!wallet) return
    const s = useChatted.getState()
    if (s.wallet === wallet && mint in s.mints) return
    const stored = await read(wallet)
    const merged = toSet([...stored, ...(s.wallet === wallet ? Object.keys(s.mints) : []), mint])
    seq++
    useChatted.setState({ wallet, mints: merged })
    await AsyncStorage.setItem(chattedKey(wallet), JSON.stringify(Object.keys(merged))).catch(() => {})
  },
}

/** Forget the in-memory set (sign-out / wallet switch). Persisted sets stay per wallet. */
export function resetChatted() {
  seq++
  useChatted.setState({ wallet: null, mints: {} })
}
