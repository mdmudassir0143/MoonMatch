export class WalletRejectedError extends Error {
  constructor(message = 'Wallet request rejected') {
    super(message)
    this.name = 'WalletRejectedError'
  }
}
export class WalletUnavailableError extends Error {
  constructor(message = 'Wallet unavailable') {
    super(message)
    this.name = 'WalletUnavailableError'
  }
}
/** The wallet can't do Sign In With Solana in one step; the caller falls back to connect + signMessages. */
export class SignInUnsupportedError extends Error {
  constructor(message = 'Wallet does not support Sign In With Solana') {
    super(message)
    this.name = 'SignInUnsupportedError'
  }
}

/** Toast copy when no Mobile Wallet Adapter wallet is installed on the phone. */
export const NO_WALLET_MESSAGE = 'No Solana wallet found. Install Phantom, Solflare or another Solana wallet.'

/** The wallet chosen for signing holds a different account than the one signed in. */
export const SWITCH_BACK_MESSAGE = 'Switch back to the wallet you signed in with.'

/** Any wallet failure we have no better words for; the raw error only goes to the log. */
export const WALLET_UNREACHABLE_MESSAGE = "Couldn't reach your wallet. Try again."
