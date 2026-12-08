import { useStore } from '../state/store'
import { ApiError, createApi } from './client'

export * from './client'

/**
 * Wraps every api method so a 401 (expired/invalid JWT) logs the user out; the root layout then routes
 * back to onboarding. The original error is always rethrown so callers can still show their own state.
 */
export function withLogoutOn401<T extends Record<string, (...args: never[]) => unknown>>(raw: T): T {
  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) useStore.getState().logout()
  }
  const wrapped: Record<string, unknown> = {}
  for (const [name, fn] of Object.entries(raw)) {
    wrapped[name] = (...args: never[]) => {
      let out: unknown
      try {
        out = fn(...args)
      } catch (e) {
        onError(e)
        throw e
      }
      if (out && typeof (out as AsyncGenerator).next === 'function' && Symbol.asyncIterator in (out as object)) {
        return (async function* () {
          try {
            yield* out as AsyncGenerator
          } catch (e) {
            onError(e)
            throw e
          }
        })()
      }
      if (out instanceof Promise) {
        return out.catch((e) => {
          onError(e)
          throw e
        })
      }
      return out
    }
  }
  return wrapped as T
}

export const api = withLogoutOn401(
  createApi(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787', () => useStore.getState().jwt),
)
