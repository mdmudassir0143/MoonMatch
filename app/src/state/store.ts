import AsyncStorage from '@react-native-async-storage/async-storage'
import { DEFAULT_DEALBREAKERS, type Dealbreakers, type DeckId, type Me, type Network } from '@moonmatch/shared'
import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

const JWT_KEY = 'moonmatch.jwt'

export interface StoreState {
  jwt: string | null
  wallet: string | null
  network: Network
  dealbreakers: Dealbreakers
  activeDeck: DeckId
  presetUsd: number
  /** User has seen the one-time "Real mode spends real SOL" warning. */
  realAcknowledged: boolean
  /** The 3-card tutorial was shown (or skipped) on this install; never reset by logout. */
  tutorialSeen: boolean
  me: Me | null
  /** True once persisted state has loaded (or failed to); not persisted. */
  hydrated: boolean
  setNetwork: (n: Network) => void
  setDealbreakers: (d: Dealbreakers) => void
  setDeck: (d: DeckId) => void
  setPresetUsd: (n: number) => void
  acknowledgeReal: () => void
  markTutorialSeen: () => void
  setMe: (me: Me | null) => void
  setSession: (jwt: string, wallet: string) => void
  logout: () => void
}

/** JWT lives in the Keychain/Keystore; everything else in AsyncStorage. */
const split: StateStorage = {
  async getItem(name) {
    try {
      const rest = await AsyncStorage.getItem(name)
      const jwt = await SecureStore.getItemAsync(JWT_KEY)
      if (!rest && !jwt) return null
      const parsed = rest ? JSON.parse(rest) : { state: {}, version: 0 }
      parsed.state = { ...parsed.state, jwt: jwt ?? null }
      return JSON.stringify(parsed)
    } catch {
      // Keystore invalidated or corrupt blob: drop the credential and start from defaults.
      await SecureStore.deleteItemAsync(JWT_KEY).catch(() => {})
      return null
    }
  },
  async setItem(name, value) {
    const parsed = JSON.parse(value)
    const { jwt, ...state } = parsed.state ?? {}
    if (jwt) await SecureStore.setItemAsync(JWT_KEY, jwt)
    else await SecureStore.deleteItemAsync(JWT_KEY)
    await AsyncStorage.setItem(name, JSON.stringify({ ...parsed, state }))
  },
  async removeItem(name) {
    await SecureStore.deleteItemAsync(JWT_KEY)
    await AsyncStorage.removeItem(name)
  },
}

export const useStore = create<StoreState>()(
  persist(
    (set) => ({
      jwt: null,
      wallet: null,
      network: 'devnet',
      dealbreakers: DEFAULT_DEALBREAKERS,
      activeDeck: 'fresh',
      presetUsd: 1,
      realAcknowledged: false,
      tutorialSeen: false,
      me: null,
      hydrated: false,
      setNetwork: (network) => set({ network }),
      setDealbreakers: (dealbreakers) => set({ dealbreakers }),
      setDeck: (activeDeck) => set({ activeDeck }),
      setPresetUsd: (presetUsd) => set({ presetUsd }),
      acknowledgeReal: () => set({ realAcknowledged: true }),
      markTutorialSeen: () => set({ tutorialSeen: true }),
      setMe: (me) => set({ me }),
      setSession: (jwt, wallet) => set({ jwt, wallet }),
      logout: () => set({ jwt: null, wallet: null, me: null }),
    }),
    {
      name: 'moonmatch.store',
      onRehydrateStorage: () => () => {
        // Runs on success and on error alike, so the layout never waits forever.
        queueMicrotask(() => useStore.setState({ hydrated: true }))
      },
      storage: createJSONStorage(() => split),
      partialize: (s) => ({
        jwt: s.jwt,
        wallet: s.wallet,
        network: s.network,
        dealbreakers: s.dealbreakers,
        activeDeck: s.activeDeck,
        presetUsd: s.presetUsd,
        realAcknowledged: s.realAcknowledged,
        tutorialSeen: s.tutorialSeen,
      }),
    },
  ),
)
