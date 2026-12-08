import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { chattedKey, chattedStore, resetChatted, useChatted } from '../src/matches/chattedStore'
import { useStore } from '../src/state/store'

describe('chattedStore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    resetChatted()
    useStore.setState({ ...useStore.getInitialState(), wallet: 'W1', jwt: 'j' }, true)
  })

  it('mark records the mint for the signed-in wallet and persists it', async () => {
    expect(chattedStore.has('M1')).toBe(false)
    await chattedStore.mark('M1')
    expect(chattedStore.has('M1')).toBe(true)
    expect(JSON.parse((await AsyncStorage.getItem(chattedKey('W1'))) ?? '[]')).toEqual(['M1'])
  })

  it('load restores the wallet’s set; another wallet starts empty', async () => {
    await AsyncStorage.setItem(chattedKey('W1'), JSON.stringify(['A', 'B']))
    await chattedStore.load('W1')
    expect(chattedStore.has('A')).toBe(true)
    await chattedStore.load('W2')
    expect(chattedStore.has('A')).toBe(false)
  })

  it('mark keeps earlier persisted mints even before an explicit load', async () => {
    await AsyncStorage.setItem(chattedKey('W1'), JSON.stringify(['A']))
    await chattedStore.mark('B')
    expect(JSON.parse((await AsyncStorage.getItem(chattedKey('W1'))) ?? '[]').sort()).toEqual(['A', 'B'])
    expect(useChatted.getState().mints).toEqual({ A: true, B: true })
  })

  it('without a wallet mark is a no-op', async () => {
    useStore.setState({ wallet: null })
    await chattedStore.mark('M1')
    expect(chattedStore.has('M1')).toBe(false)
  })

  it('resetChatted forgets the in-memory set', async () => {
    await chattedStore.mark('M1')
    resetChatted()
    expect(chattedStore.has('M1')).toBe(false)
    expect(useChatted.getState().wallet).toBeNull()
  })
})
