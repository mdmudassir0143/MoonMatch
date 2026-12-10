import type { AuthorizationResult } from '@solana-mobile/mobile-wallet-adapter-protocol'
import { transact as kitTransact, type KitMobileWallet } from '@solana-mobile/mobile-wallet-adapter-protocol-kit'
import {
  getBase58Decoder,
  getBase58Encoder,
  getBase64Decoder,
  getTransactionDecoder,
  getTransactionEncoder,
  type Base64EncodedWireTransaction,
} from '@solana/kit'
import { connectionFor } from '../solana/rpc'
import { Base64 } from 'js-base64'
import type {
  WalletAuthorization,
  WalletBackend,
  WalletConfig,
  WalletSession,
  WalletSignInPayload,
  WalletSignInResult,
} from './backend'
import {
  NO_WALLET_MESSAGE,
  SignInUnsupportedError,
  SWITCH_BACK_MESSAGE,
  WALLET_UNREACHABLE_MESSAGE,
  WalletRejectedError,
  WalletUnavailableError,
} from './errors'

/**
 * Standard Mobile Wallet Adapter backend for phones that are not a Seeker. `transact()` fires the MWA association
 * intent, so Android shows its wallet chooser (or opens the only installed MWA wallet). Each call is one session:
 * authorize (or reauthorize with the cached auth_token for that chain), then the request.
 */

/** What we persist per chain. The auth_token stays in SecureStore and never goes to logs or errors. */
export interface StoredMwaAuth {
  authToken: string
  /** Base58 addresses. */
  accounts: { address: string; label?: string }[]
  chain: string
  /** Identifies the wallet app that issued the token. */
  walletUriBase?: string
}

export interface MwaTokenStore {
  get(chain: string): Promise<StoredMwaAuth | null>
  set(chain: string, auth: StoredMwaAuth): Promise<void>
  clear(chain: string): Promise<void>
}

export type MwaTransact = <T>(
  callback: (wallet: KitMobileWallet) => Promise<T>,
  config?: { baseUri?: string },
) => Promise<T>

// MWA protocol error codes (SolanaMobileWalletAdapterProtocolErrorCode).
const ERROR_AUTHORIZATION_FAILED = -1
const ERROR_NOT_SIGNED = -3
const ERROR_NOT_SUBMITTED = -4
const ERROR_WALLET_NOT_FOUND = 'ERROR_WALLET_NOT_FOUND'
const ERROR_ASSOCIATION_CANCELLED = 'ERROR_ASSOCIATION_CANCELLED'

/** Chains the app signs on (Practice likes on devnet, Real swaps on mainnet). */
const KNOWN_CHAINS = ['solana:devnet', 'solana:mainnet']

type MaybeMwaError = { name?: unknown; code?: unknown; message?: unknown } | null | undefined

function message(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

/** A JSON-RPC error the wallet sent back (code is a number). */
function protocolCode(err: unknown): number | null {
  const e = err as MaybeMwaError
  return e && typeof e.code === 'number' ? e.code : null
}

/** Raw wallet text goes to the log only; users get friendly copy. Never pass auth tokens here. */
function logRaw(err: unknown) {
  console.warn('[wallet] MWA error:', message(err))
}

/**
 * MWA errors to the app's two wallet errors. Declined / cancelled (wallet said no, or the user backed out of the
 * chooser) is a rejection; no wallet installed gets the install hint; anything else (association or session
 * failure, unknown errors) is unavailable with "Couldn't reach your wallet. Try again."
 */
export function mapMwaError(err: unknown): Error {
  if (
    err instanceof WalletRejectedError ||
    err instanceof WalletUnavailableError ||
    err instanceof SignInUnsupportedError
  ) {
    return err
  }
  const code = protocolCode(err)
  if (code !== null) {
    if (code === ERROR_AUTHORIZATION_FAILED || code === ERROR_NOT_SIGNED) return new WalletRejectedError(message(err))
    logRaw(err)
    return new WalletUnavailableError(withReason(WALLET_UNREACHABLE_MESSAGE, err, code))
  }
  const textCode = (err as MaybeMwaError)?.code
  if (typeof textCode === 'string') {
    if (textCode === ERROR_WALLET_NOT_FOUND) return new WalletUnavailableError(NO_WALLET_MESSAGE)
    // The native module rejects a dismissed chooser / wallet with "... cancelled by user" as the code.
    if (textCode === ERROR_ASSOCIATION_CANCELLED || /cancel/i.test(textCode)) {
      return new WalletRejectedError(message(err))
    }
  }
  logRaw(err)
  return new WalletUnavailableError(withReason(WALLET_UNREACHABLE_MESSAGE, err, textCode))
}

/** Appends the wallet's own short reason, so a failure on a phone can be diagnosed from a screenshot. */
function withReason(text: string, err: unknown, code: unknown): string {
  const raw = message(err).replace(/\s+/g, ' ').trim().slice(0, 120)
  const tag = code === null || code === undefined ? '' : `${String(code)}: `
  return raw ? `${text} (${tag}${raw})` : text
}

const b58 = { encode: getBase58Encoder(), decode: getBase58Decoder() }
const base64ToBase58 = (b64: string) => b58.decode.decode(Base64.toUint8Array(b64))
const base58ToBase64 = (address: string) => Base64.fromUint8Array(new Uint8Array(b58.encode.encode(address)))

function storeKey(chain: string) {
  // SecureStore keys allow only [A-Za-z0-9._-].
  return `moonmatch.mwa.${chain.replace(/[^A-Za-z0-9._-]/g, '_')}`
}

// Loaded on first use so importing the wallet layer never pulls the native module in (tests, web).
const secureStore = () => import('expo-secure-store')

export const secureTokenStore: MwaTokenStore = {
  async get(chain) {
    try {
      const raw = await (await secureStore()).getItemAsync(storeKey(chain))
      return raw ? (JSON.parse(raw) as StoredMwaAuth) : null
    } catch {
      return null
    }
  },
  async set(chain, auth) {
    await (await secureStore()).setItemAsync(storeKey(chain), JSON.stringify(auth))
  },
  async clear(chain) {
    await (await secureStore()).deleteItemAsync(storeKey(chain))
  },
}

function toStored(result: AuthorizationResult, chain: string): StoredMwaAuth {
  return {
    authToken: result.auth_token,
    accounts: result.accounts.map((a) => ({
      address: base64ToBase58((a as { address: string }).address),
      label: (a as { label?: string }).label,
    })),
    chain,
    walletUriBase: result.wallet_uri_base,
  }
}

function toAuthorization(auth: StoredMwaAuth): WalletAuthorization {
  return { accounts: auth.accounts, chain: auth.chain }
}

/** MWA wants a `namespace:reference` chain id; the app only ever passes `solana:devnet` / `solana:mainnet`. */
const chainId = (cfg: WalletConfig) => cfg.chain as `${string}:${string}`

/** Only a wallet's https base URI is safe to target directly; anything else goes through the chooser. */
function httpsUri(uri: string | undefined) {
  return uri && /^https:\/\//i.test(uri) ? uri : undefined
}

/** Host of the identity URI: the SIWS domain default, like Seeker Connect. */
function hostOf(uri: string) {
  return uri.replace(/^[a-z]+:\/\//i, '').split('/')[0]
}

/**
 * Pause after an authorize the user had to approve, before the next request in the same session. Phantom on Android
 * loses its approval sheet when a sign request lands while its Connect sheet is still closing (seen on device: the
 * request arrives, the sheet never draws). A silent reauthorize (cached token) needs no pause.
 */
export const AFTER_PROMPT_PAUSE_MS = 1200

/** The chain the app signs in on (AppConfig.networks[0]); every MWA session authorizes here. */
export const SIGN_IN_CHAIN = 'solana:mainnet'

/**
 * Sends a wallet-signed transaction to the chain ourselves and returns its fee-payer signature. Used instead of the
 * wallet's sign_and_send: Phantom on Android received sign_and_send_transactions but never drew its approval sheet,
 * while sign_transactions (what most dapps call) works.
 */
export type SubmitSigned = (chain: string, signed: Uint8Array) => Promise<Uint8Array>

export const defaultSubmit: SubmitSigned = async (chain, signed) => {
  const network = chain === 'solana:mainnet' ? 'mainnet' : 'devnet'
  const wire = getBase64Decoder().decode(signed) as Base64EncodedWireTransaction
  await connectionFor(network)
    .sendTransaction(wire, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3n })
    .send()
  return feePayerSignature(signed)
}

/** The first signature in a wire transaction (the fee payer's): after the shortvec count, 64 bytes. */
export function feePayerSignature(wire: Uint8Array): Uint8Array {
  let i = 0
  while (wire[i] & 0x80) i++
  return wire.slice(i + 1, i + 65)
}

export function createMwaBackend({
  transact,
  store,
  pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  submit = defaultSubmit,
}: {
  transact: MwaTransact
  store: MwaTokenStore
  pause?: (ms: number) => Promise<void>
  submit?: SubmitSigned
}): WalletBackend {
  /** The signing wallet: the chain's cached authorization, else any other chain's (the wallet signed in with). */
  async function pinned(cfg: WalletConfig): Promise<{ baseUri?: string; expected?: string }> {
    for (const chain of [cfg.chain, ...KNOWN_CHAINS]) {
      const cached = await store.get(chain)
      if (cached) {
        // The stored authorization is the latest sign-in: a caller still holding a previous wallet's address (a
        // screen that had not caught up after a wallet switch) signs with the current one, not "switch back".
        const current = cached.accounts.some((a) => a.address === cfg.expectedAddress)
        return {
          baseUri: httpsUri(cached.walletUriBase),
          expected: current ? cfg.expectedAddress : cached.accounts[0]?.address,
        }
      }
    }
    return { expected: cfg.expectedAddress }
  }

  /**
   * Runs `callback` in one wallet session, targeting the pinned wallet's base URI when known (no chooser on every
   * like). A pinned wallet that is gone falls back to the chooser. If the callback finished but closing the session
   * failed, its result still counts: the request (maybe a sent transaction) already happened, and a retry could
   * buy twice.
   */
  async function run<T>(callback: (wallet: KitMobileWallet) => Promise<T>, baseUri?: string): Promise<T> {
    let done = false
    let value: T
    const wrapped = async (wallet: KitMobileWallet) => {
      value = await callback(wallet)
      done = true
      return value
    }
    try {
      try {
        return await transact(wrapped, baseUri ? { baseUri } : undefined)
      } catch (err) {
        if (!baseUri || done || (err as MaybeMwaError)?.code !== ERROR_WALLET_NOT_FOUND) throw err
        return await transact(wrapped)
      }
    } catch (err) {
      if (done) return value!
      throw err
    }
  }

  /**
   * Reauthorizes with the cached token (no prompt). A token the wallet refuses with a protocol error (stale, foreign,
   * or not understood) is dropped and a fresh authorize follows in the same session; on any other failure the token
   * is dropped before rethrowing, so a bad token never wedges later sessions. With `expected`, an account other than
   * the signed-in one is refused and not stored.
   */
  async function authorize(wallet: KitMobileWallet, cfg: WalletConfig, expected?: string): Promise<StoredMwaAuth> {
    const cached = await store.get(cfg.chain)
    if (cached) {
      try {
        const result = await wallet.authorize({
          identity: cfg.identity,
          chain: chainId(cfg),
          auth_token: cached.authToken,
        })
        return await keep(result, cfg, expected)
      } catch (err) {
        await store.clear(cfg.chain)
        if (err instanceof WalletUnavailableError) throw err
        const code = protocolCode(err)
        if (code === null || code === ERROR_NOT_SIGNED || code === ERROR_NOT_SUBMITTED) throw err
      }
    }
    const result = await wallet.authorize({ identity: cfg.identity, chain: chainId(cfg) })
    // No pause here: React Native timers are suspended while the wallet app is in front, so a wait would only
    // end after the user came back, by which time the wallet has closed the session ("Wallet unavailable").
    return keep(result, cfg, expected)
  }

  async function keep(result: AuthorizationResult, cfg: WalletConfig, expected?: string) {
    const next = toStored(result, cfg.chain)
    if (expected && !next.accounts.some((a) => a.address === expected)) {
      throw new WalletUnavailableError(SWITCH_BACK_MESSAGE)
    }
    await store.set(cfg.chain, next)
    return next
  }

  function sessionFor(wallet: KitMobileWallet, cfg: WalletConfig): WalletSession {
    return {
      async signAndSendTransactions(payloads) {
        // Decoded only to satisfy the kit API; the wire bytes (fee payer, blockhash) are unchanged.
        const transactions = payloads.map((bytes) => getTransactionDecoder().decode(bytes))
        // The wallet only signs; we broadcast (see SubmitSigned).
        const signed = await wallet.signTransactions({ transactions })
        const out: Uint8Array[] = []
        for (const tx of signed) out.push(await submit(cfg.chain, new Uint8Array(getTransactionEncoder().encode(tx))))
        return out
      },
      async signMessages(addresses, payloads) {
        return wallet.signMessages({ addresses: addresses.map(base58ToBase64), payloads })
      },
    }
  }

  async function session<T>(cfg: WalletConfig, fn: (session: WalletSession) => Promise<T>): Promise<T> {
    // Every session authorizes on the sign-in chain and reuses its token, so the wallet keeps the signed-in account.
    // A signature does not depend on the cluster; the transaction is broadcast to cfg.chain's network ourselves.
    // (The Fake Wallet creates a new keypair on every fresh authorize, so a separate devnet authorization signed
    // with a different account than the one the user signed in with.)
    const authCfg = { ...cfg, chain: SIGN_IN_CHAIN }
    try {
      const { baseUri, expected } = await pinned(authCfg)
      return await run(async (wallet) => {
        await authorize(wallet, authCfg, expected)
        return fn(sessionFor(wallet, cfg))
      }, baseUri)
    } catch (err) {
      throw mapMwaError(err)
    }
  }

  return {
    kind: 'mwa',
    async restore(cfg) {
      const cached = await store.get(cfg.chain)
      return cached ? toAuthorization(cached) : null
    },
    async connect(cfg) {
      try {
        const { baseUri } = await pinned(cfg)
        return toAuthorization(await run((wallet) => authorize(wallet, cfg), baseUri))
      } catch (err) {
        throw mapMwaError(err)
      }
    },
    async signIn(cfg, payload: WalletSignInPayload = {}): Promise<WalletSignInResult> {
      const signInPayload = { domain: hostOf(cfg.identity.uri), ...payload }
      try {
        return await run(async (wallet) => {
          const result = await wallet.authorize({
            identity: cfg.identity,
            chain: chainId(cfg),
            sign_in_payload: signInPayload,
          })
          await store.set(cfg.chain, toStored(result, cfg.chain))
          const signIn = result.sign_in_result
          if (!signIn) throw new SignInUnsupportedError()
          const publicKey = Base64.toUint8Array(signIn.address)
          const signature = Base64.toUint8Array(signIn.signature)
          return {
            address: b58.decode.decode(publicKey),
            publicKey,
            // js-base64 also reads the base64url text the MWA library uses when it signs the SIWS message itself.
            signedMessage: Base64.toUint8Array(signIn.signed_message),
            signature: signature.length === 64 ? signature : signature.slice(signature.length - 64),
          }
        })
      } catch (err) {
        const code = protocolCode(err)
        // A wallet that chokes on sign_in_payload (invalid params, unknown method) gets the signMessages fallback.
        if (
          code !== null &&
          code !== ERROR_AUTHORIZATION_FAILED &&
          code !== ERROR_NOT_SIGNED &&
          code !== ERROR_NOT_SUBMITTED
        ) {
          throw new SignInUnsupportedError(message(err))
        }
        throw mapMwaError(err)
      }
    },
    async signMessages(cfg, address, msg) {
      const [signed] = await session(cfg, (s) => s.signMessages([address], [msg]))
      return signed
    },
    async signAndSendTransactions(cfg, payloads) {
      return session(cfg, (s) => s.signAndSendTransactions(payloads))
    },
    async disconnect(cfg) {
      // Logout stays local: forget every chain's token (Practice and Real) without launching the wallet, so the
      // next connect authorizes afresh.
      for (const chain of new Set([cfg.chain, ...KNOWN_CHAINS])) await store.clear(chain)
    },
    session,
  }
}

export const mwaBackend = createMwaBackend({
  transact: <T>(callback: (wallet: KitMobileWallet) => Promise<T>, config?: { baseUri?: string }) =>
    kitTransact(callback, config) as Promise<T>,
  store: secureTokenStore,
})
