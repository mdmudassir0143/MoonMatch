import { api } from '../api'
import { confirm } from '../components/Dialog'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { useMatches } from '../matches/matchesStore'
import { useBankroll } from './bankrollStore'

/**
 * "Reset date fund to $1,000": asks first in the branded dialog, then resets the Flirt bankroll and reloads the
 * Flirt matches. Resolves true once the reset went through (callers refresh what else depends on the run).
 */
export async function resetDateFund(): Promise<boolean> {
  const ok = await confirm({
    title: copy.bankroll.resetTitle,
    message: copy.bankroll.resetBody,
    confirmLabel: copy.bankroll.resetConfirm,
    cancelLabel: copy.cancel,
    tone: 'danger',
    icon: 'arrow-counter-clockwise',
    confirmTestID: 'confirm-reset',
  })
  if (!ok) return false
  try {
    useBankroll.getState().set(await api.resetBankroll())
    toast(copy.bankroll.resetDone, 'success')
    void useMatches.getState().load('devnet')
    return true
  } catch {
    toast(copy.bankroll.resetFailed, 'error')
    return false
  }
}
