import { describe, expect, it } from 'vitest'
import { API_URL_PLACEHOLDER, DEV_API_URL, resolveApiUrl } from '../src/api/baseUrl'

describe('resolveApiUrl', () => {
  it('uses EXPO_PUBLIC_API_URL when set, in dev and release', () => {
    expect(resolveApiUrl('https://w.example.dev', true)).toEqual({ ok: true, url: 'https://w.example.dev' })
    expect(resolveApiUrl('https://w.example.dev', false)).toEqual({ ok: true, url: 'https://w.example.dev' })
  })

  it('falls back to localhost only in dev', () => {
    expect(resolveApiUrl(undefined, true)).toEqual({ ok: true, url: DEV_API_URL })
    expect(resolveApiUrl('', true)).toEqual({ ok: true, url: DEV_API_URL })
  })

  it('is not configured in a release build without a URL', () => {
    expect(resolveApiUrl(undefined, false)).toEqual({ ok: false })
    expect(resolveApiUrl('   ', false)).toEqual({ ok: false })
  })

  it('treats the eas.json placeholder as unset', () => {
    expect(resolveApiUrl(API_URL_PLACEHOLDER, false)).toEqual({ ok: false })
    expect(resolveApiUrl(API_URL_PLACEHOLDER, true)).toEqual({ ok: true, url: DEV_API_URL })
  })
})
