/**
 * JS-thread single source of truth for "this card's swipe is already being handled".
 * UI-thread and JS-thread commits can race on the shared-value fast path; this closes that gap.
 */
export function createCommitGuard() {
  const handled = new Set<string>()
  return {
    tryBegin(mint: string): boolean {
      if (handled.has(mint)) return false
      handled.add(mint)
      return true
    },
    release(mint: string) {
      handled.delete(mint)
    },
  }
}
export type CommitGuard = ReturnType<typeof createCommitGuard>
