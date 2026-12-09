import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it } from 'vitest'
import { THEME_PREF_KEY, useThemePref } from '../src/state/themePref'

describe('theme preference', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    useThemePref.setState({ pref: 'system' })
  })

  it('defaults to System', () => {
    expect(useThemePref.getInitialState().pref).toBe('system')
  })

  it('persists the choice to storage', async () => {
    useThemePref.getState().setPref('light')
    expect(useThemePref.getState().pref).toBe('light')
    await new Promise((r) => setTimeout(r, 0))
    const raw = await AsyncStorage.getItem(THEME_PREF_KEY)
    expect(JSON.parse(raw ?? '{}').state).toEqual({ pref: 'light' })
  })

  it('restores a stored choice and ignores junk', async () => {
    await AsyncStorage.setItem(THEME_PREF_KEY, JSON.stringify({ state: { pref: 'dark' }, version: 0 }))
    await useThemePref.persist.rehydrate()
    expect(useThemePref.getState().pref).toBe('dark')
    await AsyncStorage.setItem(THEME_PREF_KEY, JSON.stringify({ state: { pref: 'neon' }, version: 0 }))
    await useThemePref.persist.rehydrate()
    expect(useThemePref.getState().pref).toBe('system')
  })
})
