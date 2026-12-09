import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import { Base64 } from 'js-base64'
import type { Api } from '../api/client'
import type { SeekerWalletContextValue } from '../../components/seeker-wallet-provider'
import type { WalletSignInPayload, WalletSignInResult } from './backend'
import { mapMwaError } from './mwa'
import { SignInUnsupportedError, WalletRejectedError, WalletUnavailableError } from './errors'

// Must equal the Worker's SIWS_DOMAIN / SIWS_STATEMENT (worker/src/auth/siws.ts).
export const SIWS_DOMAIN = 'moonmatch-worker.sid31791.workers.dev'
export const SIWS_STATEMENT = 'Sign in to Moonmatch'

export type WalletApi = Pick<SeekerWalletContextValue, 'connect' | 'signIn' | 'signMessages' | 'account'>

const FALLBACK_CODES = new Set(['wallet-error', 'invalid-argument'])
const REJECT_CODES = new Set(['authorization-declined', 'request-declined', 'cancelled'])

export function mapWalletError(err: unknown): Error {
  if (err instanceof WalletRejectedError || err instanceof WalletUnavailableError) return err
  if (err instanceof SeekerConnectError) {
    return REJECT_CODES.has(err.code) ? new WalletRejectedError(err.message) : new WalletUnavailableError(err.message)
  }
  // Mobile Wallet Adapter errors (non-Seeker phones); anything unknown becomes WalletUnavailableError.
  return mapMwaError(err)
}

/** SIWS text, byte-identical to the ABNF the Worker's parseSignInMessage expects. */
export function buildSiwsMessage(
  p: Required<Pick<WalletSignInPayload, 'domain' | 'address' | 'statement' | 'nonce' | 'issuedAt' | 'uri' | 'version'>>,
): string {
  return [
    `${p.domain} wants you to sign in with your Solana account:`,
    p.address,
    '',
    p.statement,
    '',
    `URI: ${p.uri}`,
    `Version: ${p.version}`,
    `Nonce: ${p.nonce}`,
    `Issued At: ${p.issuedAt}`,
  ].join('\n')
}

const utf8 = (s: string) => new TextEncoder().encode(s)

export async function signIn(
  wallet: WalletApi,
  api: Pick<Api, 'nonce' | 'verify'>,
): Promise<{ jwt: string; wallet: string }> {
  const { nonce } = await api.nonce()
  const issuedAt = new Date().toISOString()
  const payload: WalletSignInPayload = {
    domain: SIWS_DOMAIN,
    statement: SIWS_STATEMENT,
    nonce,
    issuedAt,
    uri: `https://${SIWS_DOMAIN}`,
    version: '1',
  }

  let result: WalletSignInResult | undefined
  try {
    // Both backends authorize with sign_in_payload and persist the auth_token (Seeker Connect itself, MWA in
    // SecureStore); the provider mirrors it (restore) so withWallet can reauthorize without a prompt.
    result = await wallet.signIn(payload)
  } catch (err) {
    // Only "wallet can't do sign_in_payload" falls back; transport/user errors surface as-is.
    const unsupported =
      err instanceof SignInUnsupportedError || (err instanceof SeekerConnectError && FALLBACK_CODES.has(err.code))
    if (!unsupported) throw mapWalletError(err)
  }

  let address: string
  let signedMessage: Uint8Array
  let signature: Uint8Array
  if (result?.signature && result.signedMessage) {
    ;({ address, signedMessage, signature } = result)
  } else {
    try {
      // Sign for the address connect() returned: `wallet.account` is a stale render closure on first launch.
      address = (wallet.account ?? (await wallet.connect())).address
      const text = buildSiwsMessage({ ...payload, address } as Parameters<typeof buildSiwsMessage>[0])
      signedMessage = utf8(text)
      const signed = await wallet.signMessages(signedMessage, address)
      // MWA may return message||signature (message length + 64) or the bare 64-byte signature.
      signature = signed.length === 64 ? signed : signed.slice(signed.length - 64)
    } catch (err) {
      throw mapWalletError(err)
    }
  }

  const res = await api.verify({
    address,
    signedMessage: Base64.fromUint8Array(signedMessage),
    signature: Base64.fromUint8Array(signature),
  })
  return { jwt: res.token, wallet: res.wallet }
}
