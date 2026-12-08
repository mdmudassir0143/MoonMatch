/** Local `wrangler dev` default; only ever used in development builds. */
export const DEV_API_URL = 'http://localhost:8787'
/** Literal placeholder in eas.json's preview/production profiles; means "not configured yet". */
export const API_URL_PLACEHOLDER = 'REPLACE_WITH_WORKER_URL'

export type ApiUrl = { ok: true; url: string } | { ok: false }

/**
 * Resolves the backend URL. A release build without a real EXPO_PUBLIC_API_URL is reported as unconfigured
 * (the app shows a blocking screen) instead of silently talking to localhost on the device.
 */
export function resolveApiUrl(raw: string | undefined, isDev: boolean): ApiUrl {
  const v = raw?.trim()
  if (v && v !== API_URL_PLACEHOLDER) return { ok: true, url: v }
  return isDev ? { ok: true, url: DEV_API_URL } : { ok: false }
}
