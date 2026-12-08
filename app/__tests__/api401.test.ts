import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { ApiError } from '../src/api/client'
import { withLogoutOn401 } from '../src/api/index'
import { useStore } from '../src/state/store'

describe('withLogoutOn401', () => {
  beforeEach(() => {
    useStore.setState(useStore.getInitialState(), true)
    useStore.getState().setSession('jwt', 'W')
  })

  it('logs out and rethrows on a 401', async () => {
    const wrapped = withLogoutOn401({
      me: async () => {
        throw new ApiError(401, 'unauthorized')
      },
    })
    await expect(wrapped.me()).rejects.toMatchObject({ status: 401 })
    expect(useStore.getState().jwt).toBeNull()
  })

  it('leaves the session alone on other errors and passes results through', async () => {
    const wrapped = withLogoutOn401({
      bad: async () => {
        throw new ApiError(500, 'boom')
      },
      ok: async (n: number) => n + 1,
    })
    await expect(wrapped.bad()).rejects.toMatchObject({ status: 500 })
    expect(await wrapped.ok(1)).toBe(2)
    expect(useStore.getState().jwt).toBe('jwt')
  })

  it('keeps async generators (chat) working and logs out on 401 mid-stream', async () => {
    const wrapped = withLogoutOn401({
      chat: async function* () {
        yield 'a'
        throw new ApiError(401, 'unauthorized')
      },
    })
    const got: string[] = []
    await expect(
      (async () => {
        for await (const t of wrapped.chat()) got.push(t)
      })(),
    ).rejects.toBeInstanceOf(ApiError)
    expect(got).toEqual(['a'])
    expect(useStore.getState().jwt).toBeNull()
  })
})
