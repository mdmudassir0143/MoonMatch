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
