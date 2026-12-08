/** The splash never waits on fonts longer than this. */
export const FONT_TIMEOUT_MS = 4000

/** Fonts are done waiting for: loaded, failed (system face fallback) or timed out. */
export const fontsSettled = (loaded: boolean, error: Error | null, timedOut: boolean) =>
  loaded || error !== null || timedOut
