import { act, renderHook } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setColorScheme } from 'vitest-native/helpers'
import { useThemePref } from '../src/state/themePref'
import { palettes, themes, type Theme } from '../src/theme'
import { resolveMode, themedStyles, useTheme } from '../src/useTheme'

describe('theme', () => {
  beforeEach(() => useThemePref.setState({ pref: 'system' }))
  afterEach(() => setColorScheme('light'))

  it('resolves System through the phone, and Dark / Light override it', () => {
    expect(resolveMode('system', 'light')).toBe('light')
    expect(resolveMode('system', 'dark')).toBe('dark')
    expect(resolveMode('system', null)).toBe('dark')
    expect(resolveMode('dark', 'light')).toBe('dark')
    expect(resolveMode('light', 'dark')).toBe('light')
  })

  it('follows the setting and the phone live', async () => {
    const { result } = await renderHook(() => useTheme())
    expect(result.current.mode).toBe('light')
    await act(async () => setColorScheme('dark'))
    expect(result.current.mode).toBe('dark')
    expect(result.current.colors).toBe(palettes.dark)
    expect(result.current.barStyle).toBe('light')
    await act(async () => useThemePref.getState().setPref('light'))
    expect(result.current.mode).toBe('light')
    expect(result.current.barStyle).toBe('dark')
    await act(async () => useThemePref.getState().setPref('system'))
    expect(result.current.mode).toBe('dark')
  })

  it('builds each themed stylesheet once per mode', () => {
    let built = 0
    const make = ({ colors }: Theme) => {
      built++
      return { root: { backgroundColor: colors.ink } }
    }
    expect(themedStyles(make, themes.dark).root.backgroundColor).toBe(palettes.dark.ink)
    expect(themedStyles(make, themes.dark)).toBe(themedStyles(make, themes.dark))
    expect(themedStyles(make, themes.light).root.backgroundColor).toBe(palettes.light.ink)
    expect(built).toBe(2)
  })

  it('both palettes define every token', () => {
    expect(Object.keys(palettes.light).sort()).toEqual(Object.keys(palettes.dark).sort())
    for (const p of Object.values(palettes)) for (const v of Object.values(p)) expect(v).toMatch(/^(#|rgba\()/)
  })
})
