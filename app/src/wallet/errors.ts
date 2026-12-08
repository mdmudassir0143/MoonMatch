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
