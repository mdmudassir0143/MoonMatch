import type { Network } from '@moonmatch/shared'
import { useStore } from '../state/store'
import { confirm } from './Dialog'

export const REAL_MODE_WARNING =
  'Commit uses your real SOL. Every right swipe buys the token with SOL from your wallet. You confirm each buy before it happens.'

export const REAL_MODE_DIALOG = {
  title: 'Switch to Commit?',
  message: REAL_MODE_WARNING,
  confirmLabel: 'Use real SOL',
  cancelLabel: 'Cancel',
  tone: 'default',
  icon: 'wallet',
} as const

/**
 * Switches network; every switch from Flirt to Commit asks for confirmation in the Moonmatch dialog. Back to
 * Flirt is immediate. Resolves once the choice is made (true when the network changed).
 */
export async function requestNetwork(next: Network): Promise<boolean> {
  if (next === useStore.getState().network) return false
  if (next === 'mainnet' && !(await confirm(REAL_MODE_DIALOG))) return false
  useStore.getState().setNetwork(next)
  return true
}
