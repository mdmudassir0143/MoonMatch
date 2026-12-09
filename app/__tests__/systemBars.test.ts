import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-status-bar', () => ({ StatusBar: () => null }))
vi.mock('expo-system-ui', () => ({ setBackgroundColorAsync: async () => {} }))

import { makeNavigationBarStyler } from '../src/components/SystemBars'

describe('navigation bar style', () => {
  it('sets the style through the native module when the build has it, loading it once', () => {
    const setStyle = vi.fn()
    const load = vi.fn(() => ({ setStyle }))
    const style = makeNavigationBarStyler(load)
    style('dark')
    style('light')
    expect(setStyle.mock.calls).toEqual([['dark'], ['light']])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('a build without the native module (OTA on an older APK) skips the style without throwing', () => {
    const load = vi.fn(() => {
      throw new Error("Cannot find native module 'ExpoNavigationBar'")
    })
    const style = makeNavigationBarStyler(load)
    expect(() => style('dark')).not.toThrow()
    expect(() => style('light')).not.toThrow()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('a setStyle that throws is swallowed', () => {
    const style = makeNavigationBarStyler(() => ({
      setStyle: () => {
        throw new Error('not on this build')
      },
    }))
    expect(() => style('dark')).not.toThrow()
  })

  it('the app config turns off the enforced contrast scrim, so setStyle takes effect after a rebuild', () => {
    const config = JSON.parse(readFileSync(join(__dirname, '..', 'app.json'), 'utf8')) as {
      expo: { plugins: (string | [string, Record<string, unknown>])[] }
    }
    const entry = config.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-navigation-bar')
    expect(entry).toEqual(['expo-navigation-bar', { enforceContrast: false }])
  })
})
